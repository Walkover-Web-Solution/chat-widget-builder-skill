// Reads the chat widget source (branch test) and extracts what the code really does:
// HTTP calls, socket usage, the embed scripts' public API, the parent <-> iframe messages,
// components, hooks, store actions and env vars. No dependencies.
//
// Every extractor throws when the source no longer has the shape it expects, so a refactor makes
// the sync fail loudly instead of writing a partial contract.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

export class ExtractError extends Error {}

function fail(message) {
    throw new ExtractError(message);
}

function must(value, message) {
    if (value == null || value === false || (Array.isArray(value) && value.length === 0)) {
        fail(message);
    }
    return value;
}

const uniq = (list) => [...new Set(list)];

export const API_FILES = ['config/helloApi.ts'];
export const REGION_FILE = 'config/regionConfig.ts';
export const EMBED_SCRIPTS = ['public/chat-widget.js'];
export const SOCKET_FILES = ['hooks/socketManager.js', 'hooks/notifications/notificationSocketManager.ts'];
export const SOURCE_DIRS = ['app', 'components', 'config', 'hoc', 'hooks', 'store', 'types', 'utils'];
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);

// Which axios instance a config file imports, and the auth that instance adds by itself.
const HTTP_CLIENTS = {
    '@/utils/helloInterceptor': { name: 'helloInterceptor', auth: 'none added by the client; each call sets its own `authorization` header' },
};

function walk(root, dir, out = []) {
    const absolute = path.join(root, dir);
    if (!existsSync(absolute)) {
        fail(`source directory missing: ${dir} (update SOURCE_DIRS in extract.mjs if it moved)`);
    }
    readdirSync(absolute).sort().forEach((name) => {
        const relative = `${dir}/${name}`;
        if (statSync(path.join(root, relative)).isDirectory()) {
            walk(root, relative, out);
        } else if (CODE_EXTENSIONS.has(path.extname(name))) {
            out.push(relative);
        }
    });
    return out;
}

// Commented-out code must not be read as code. Removes block comments and whole-line "//" comments.
export function stripComments(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n')
        .filter((line) => !/^\s*\/\//.test(line))
        .join('\n');
}

export function readSources(repoRoot) {
    const files = {};
    const read = (relative) => {
        try {
            files[relative] = stripComments(readFileSync(path.join(repoRoot, relative), 'utf8'));
        } catch {
            fail(`source file missing: ${relative}`);
        }
    };
    SOURCE_DIRS.forEach((dir) => walk(repoRoot, dir).forEach(read));
    EMBED_SCRIPTS.forEach(read);
    read('package.json');
    [...API_FILES, REGION_FILE, ...SOCKET_FILES].forEach((file) => must(files[file], `source file missing: ${file}`));
    return files;
}

// ---- small parsing helpers ----

// Text of the balanced bracket group that opens at `start` (which must point at the opener).
function balanced(source, start) {
    const open = source[start];
    const close = { '(': ')', '{': '}', '[': ']' }[open];
    let depth = 0;
    let quote = null;
    for (let i = start; i < source.length; i += 1) {
        const char = source[i];
        if (quote) {
            if (char === '\\') {
                i += 1;
            } else if (char === quote) {
                quote = null;
            }
            continue;
        }
        if (char === '"' || char === "'" || char === '`') {
            quote = char;
        } else if (char === open) {
            depth += 1;
        } else if (char === close) {
            depth -= 1;
            if (depth === 0) {
                return source.slice(start, i + 1);
            }
        }
    }
    return null;
}

// Split on commas that are not nested in brackets or strings.
function splitTopLevel(text) {
    const parts = [];
    let depth = 0;
    let quote = null;
    let current = '';
    for (let i = 0; i < text.length; i += 1) {
        const char = text[i];
        if (quote) {
            current += char;
            if (char === '\\') {
                current += text[i + 1] ?? '';
                i += 1;
            } else if (char === quote) {
                quote = null;
            }
            continue;
        }
        if (char === '"' || char === "'" || char === '`') {
            quote = char;
        } else if ('([{'.includes(char)) {
            depth += 1;
        } else if (')]}'.includes(char)) {
            depth -= 1;
        }
        if (char === ',' && depth === 0) {
            parts.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    parts.push(current);
    return parts.map((part) => part.replace(/(^|\s)\/\/[^\n]*/g, '$1').trim()).filter(Boolean);
}

// Top-level keys of an object literal ("{ ... }"). A conditional spread "...(cond ? { a } : {})"
// yields "a?" (sent only sometimes); any other spread is kept as "...expression".
function objectKeys(literal) {
    const keys = [];
    splitTopLevel(literal.slice(1, -1)).forEach((part) => {
        if (part.startsWith('...')) {
            const conditional = part.match(/\?\s*\{/);
            if (conditional) {
                const inner = balanced(part, part.indexOf('{', conditional.index));
                if (inner) {
                    objectKeys(inner).forEach((key) => keys.push(key.startsWith('...') || key.endsWith('?') ? key : `${key}?`));
                    return;
                }
            }
            keys.push(part.replace(/\s+/g, ' ').slice(0, 80));
            return;
        }
        const key = part.match(/^["']?([A-Za-z_$][\w$-]*)["']?\s*(?::|$)/);
        if (key) {
            keys.push(key[1]);
        }
    });
    return uniq(keys);
}

function normalizeUrl(raw, baseVars) {
    let text = raw.trim().replace(/^[`"']|[`"']$/g, '');
    let base = null;
    const baseMatch = text.match(/^\$\{(\w+)(?:\(\))?\}/);
    if (baseMatch && baseVars[baseMatch[1]]) {
        base = baseMatch[1];
        text = text.slice(baseMatch[0].length);
    } else if (/^https?:\/\//.test(text)) {
        const url = text.match(/^(https?:\/\/[^/]+)(.*)$/);
        base = url[1];
        text = url[2];
    }
    // Split path and query at the first "?" that is not inside a ${...} expression.
    let depth = 0;
    let cut = text.length;
    for (let i = 0; i < text.length; i += 1) {
        if (text[i] === '$' && text[i + 1] === '{') {
            depth += 1;
        } else if (text[i] === '}' && depth > 0) {
            depth -= 1;
        } else if (text[i] === '?' && depth === 0) {
            cut = i;
            break;
        }
    }
    const rawQuery = text.slice(cut + 1);
    // "${a?.b || c}" style expressions become a placeholder named after the first identifier.
    const pathname = text.slice(0, cut).replace(/\$\{([^}]*)\}/g, (_, expression) => {
        const name = expression.match(/[A-Za-z_]\w*(?:\??\.[A-Za-z_]\w*)*/);
        return `{${name ? name[0].replace(/\?/g, '').split('.').pop() : 'value'}}`;
    });
    const queryKeys = uniq([...rawQuery.matchAll(/(?:^|[&`])([A-Za-z_]\w*)=/g)].map((m) => m[1]));
    return { base, path: pathname, query: queryKeys };
}

// ---- HTTP calls ----

// Hosts that are resolved per call through config/regionConfig.ts: the routing-region response
// can replace the env default for the rest of the session.
function extractRegion(source) {
    const one = (constName, getter, label) => {
        const def = must(
            source.match(new RegExp(`const ${constName} = [^;]*?process\\.env\\.(\\w+)[^;]*?['"](https?://[^'"]+)['"]`)),
            `${REGION_FILE}: ${constName} not found`
        );
        must(source.match(new RegExp(`export const ${getter} = `)), `${REGION_FILE}: ${getter}() not found`);
        return { getter, env: def[1], stageOverride: def[2], label };
    };
    const setter = must(source.match(/export const setRegionUrls = \(([^)]*)\)/), `${REGION_FILE}: setRegionUrls() not found`);
    return {
        file: REGION_FILE,
        helloHost: one('DEFAULT_HELLO_HOST_URL', 'getHelloHostUrl', 'Hello REST base URL'),
        socket: one('DEFAULT_SOCKET_URL', 'getSocketUrl', 'chat socket URL'),
        setRegionUrls: setter[1].replace(/\s+/g, ' ').trim(),
        stageSwitch: /urlParams\.get\('env'\)/.test(source) && /env !== 'stage'/.test(source) ? '?env=stage on the iframe URL' : null,
    };
}

function extractBaseVars(source, region) {
    const vars = {};
    [...source.matchAll(/^const (\w+) = \(\) => (\w+)\(\);?$/gm)].forEach((m) => {
        const target = [region.helloHost, region.socket].find((entry) => entry.getter === m[2]);
        if (!target) {
            fail(`config/helloApi.ts: ${m[1]} resolves through unknown getter ${m[2]}()`);
        }
        vars[m[1]] = { env: target.env, stageOverride: target.stageOverride, resolvedPerCall: `${m[2]}() in ${REGION_FILE}; replaced by the routing-region response` };
    });
    [...source.matchAll(/^const (\w+) = ([^\n;]*process\.env\.(\w+)[^\n;]*);?$/gm)].forEach((m) => {
        const literal = m[2].match(/['"](https?:\/\/[^'"]+)['"]/);
        vars[m[1]] = { env: m[3], ...(literal ? { stageOverride: literal[1] } : {}) };
    });
    return vars;
}

function splitExports(source) {
    const starts = [...source.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)];
    return starts.map((match, index) => ({
        name: match[1],
        body: source.slice(match.index, index + 1 < starts.length ? starts[index + 1].index : source.length),
    }));
}

function extractHttpCalls(file, source, region) {
    const clientImport = source.match(/import axios from ["']([^"']+)["']/);
    const client = clientImport ? HTTP_CLIENTS[clientImport[1]] : null;
    if (clientImport && !client) {
        fail(`${file}: unknown axios client "${clientImport[1]}" (add it to HTTP_CLIENTS in extract.mjs)`);
    }
    const baseVars = extractBaseVars(source, region);
    const calls = [];
    splitExports(source).forEach(({ name, body }) => {
        const pattern = /\b(axios|axiosInstance|fetch)(?:\.(get|post|put|delete|patch))?\s*\(/g;
        let match;
        while ((match = pattern.exec(body))) {
            const args = balanced(body, match.index + match[0].length - 1);
            if (!args) {
                fail(`${file}: unbalanced call in ${name}()`);
            }
            const parts = splitTopLevel(args.slice(1, -1));
            if (!parts.length || !/^[`"']/.test(parts[0])) {
                continue; // not a URL literal (e.g. a helper call)
            }
            const isFetch = match[1] === 'fetch';
            const method = (match[2] || 'get').toUpperCase();
            const url = normalizeUrl(parts[0], baseVars);
            if (!url.base) {
                fail(`${file}: cannot resolve the base URL of the call in ${name}()`);
            }
            const hasBody = !isFetch && ['POST', 'PUT', 'PATCH'].includes(method);
            const bodyArg = hasBody ? parts[1] : null;
            const optionsArg = isFetch ? parts[1] : hasBody ? parts[2] : parts[1];
            const headers = {};
            const headerBlock = optionsArg?.match(/headers:\s*\{/);
            if (headerBlock) {
                const literal = balanced(optionsArg, optionsArg.indexOf('{', headerBlock.index));
                splitTopLevel(literal.slice(1, -1)).forEach((part) => {
                    const pair = part.match(/^["']?([\w-]+)["']?\s*:\s*([\s\S]+)$/);
                    if (pair) {
                        headers[pair[1].toLowerCase()] = pair[2].replace(/\s+/g, ' ').trim();
                    } else if (/^\w+$/.test(part)) {
                        headers[part.toLowerCase()] = part;
                    }
                });
            }
            const paramsBlock = optionsArg?.match(/params:\s*\{/);
            const queryFromParams = paramsBlock
                ? objectKeys(balanced(optionsArg, optionsArg.indexOf('{', paramsBlock.index)))
                : [];
            const viaRawAxios = match[1] === 'axiosInstance' || isFetch;
            calls.push({
                function: name,
                file,
                method,
                base: url.base,
                path: url.path,
                query: uniq([...url.query, ...queryFromParams]),
                client: isFetch ? 'fetch' : viaRawAxios ? 'axios (no interceptor)' : client?.name ?? 'axios (no interceptor)',
                headers,
                body: bodyArg
                    ? bodyArg.startsWith('{') ? objectKeys(bodyArg) : [`(variable) ${bodyArg.slice(0, 40)}`]
                    : [],
                responseFieldsRead: uniq(
                    [...body.matchAll(/\b(?:\w*[Rr]esponse|res)\??\.data((?:\??\.[A-Za-z_]\w*)+)/g)]
                        .map((m) => m[1].replace(/\?/g, '').replace(/^\./, '').replace(/\.(replace|reverse|length)$/, ''))
                ).sort(),
                onError: /\bcatch\b/.test(body)
                    ? `${/errorToast\(/.test(body.slice(body.indexOf('catch'))) ? 'shows a toast, ' : ''}${
                        /catch[\s\S]*throw /.test(body) ? 'rethrows' : `returns ${(body.slice(body.lastIndexOf('catch')).match(/return ([^;\n]+);/) || [, 'undefined'])[1]}`
                    }`
                    : 'not caught (the caller receives the rejection)',
            });
        }
    });
    must(calls, `${file}: no HTTP calls found`);
    return { baseVars, calls };
}

// ---- sockets ----

function extractSocket(file, source, region) {
    const viaRegion = /const socketUrl = getSocketUrl\(\)/.test(source);
    const url = viaRegion
        ? [null, `'${region.socket.stageOverride}'`, region.socket.env]
        : must(
            source.match(/const socketUrl = ([^\n;]*process\.env\.(\w+)[^\n;]*)/),
            `${file}: socketUrl definition not found`
        );
    const stage = url[1].match(/['"](https?:\/\/[^'"]+)['"]/);
    const ioCall = must(source.match(/io\(socketUrl,\s*\{/), `${file}: io(socketUrl, {...}) not found`);
    const options = balanced(source, source.indexOf('{', ioCall.index));
    return {
        file,
        library: 'socket.io-client',
        urlEnv: url[2],
        regionRouted: viaRegion,
        ...(stage ? { stageOverride: stage[1] } : {}),
        connectOptions: options.replace(/\s+/g, ' '),
        emits: uniq([...source.matchAll(/socket\.emit\(\s*["']([\w:-]+)["']/g)].map((m) => m[1])),
        listens: uniq([...source.matchAll(/socket(?:\.io)?\.on\(\s*["']([\w:-]+)["']/g)].map((m) => m[1])),
    };
}

// ---- embed scripts ----

function extractEmbedScript(file, source) {
    // Only switches that dispatch on the type of a received postMessage (event.data), not other switches.
    const cases = [];
    [...source.matchAll(/switch \(type\) \{/g)].forEach((m) => {
        if (!/event\.data/.test(source.slice(Math.max(0, m.index - 700), m.index))) {
            return;
        }
        const block = balanced(source, m.index + m[0].length - 1);
        cases.push(...[...block.matchAll(/case\s+['"]([A-Za-z_][\w-]*)['"]\s*:/g)].map((c) => c[1]));
    });
    const sent = uniq([
        ...[...source.matchAll(/sendMessageToChatbot\(\{\s*type:\s*['"]([\w-]+)['"]/g)].map((m) => m[1]),
        ...[...source.matchAll(/contentWindow\??\.postMessage\??\.?\(\s*\{\s*type:\s*['"]([\w-]+)['"]/g)].map((m) => m[1]),
    ]);
    const globals = uniq([...source.matchAll(/^\s*window\.([A-Za-z_]\w*)\s*=(?!=)/gm)].map((m) => m[1]));
    const result = { file, globals, messagesHandledFromIframe: uniq(cases), messagesSentToIframe: sent };
    const methods = source.match(/const windowMethods = \{/);
    if (methods) {
        const literal = balanced(source, source.indexOf('{', methods.index));
        result.methods = splitTopLevel(literal.slice(1, -1)).map((part) => {
            const arrow = part.match(/^(\w+):\s*\(([^)]*)\)\s*=>/);
            const shorthand = part.match(/^(\w+)\(([^)]*)\)\s*\{/);
            const found = arrow || shorthand;
            return found ? `${found[1]}(${found[2].replace(/\s+/g, ' ')})` : null;
        }).filter(Boolean);
        must(result.methods, `${file}: windowMethods has no parsable methods`);
    }
    const config = source.match(/this\.config = \{/);
    if (config) {
        result.defaultConfig = balanced(source, source.indexOf('{', config.index)).replace(/\s+/g, ' ');
    }
    result.optionsRead = uniq([
        ...[...source.matchAll(/helloProps\??\.([A-Za-z_]\w*)/g)].map((m) => m[1]),
        ...[...source.matchAll(/['"]([A-Za-z_]\w*)['"] in (?:data|dataToSend|this\.helloProps)/g)].map((m) => m[1]),
        ...[...source.matchAll(/\bdata\.(starter_question_text|iconColor|askAi|previewLinks|config)\b/g)].map((m) => m[1]),
    ]).sort();
    must(globals.length || cases.length ? [1] : null, `${file}: no globals or message cases found`);
    return result;
}

// ---- iframe side of the bridge ----

function extractBridge(files) {
    const handled = {};
    const emitted = {};
    Object.entries(files).forEach(([file, source]) => {
        if (file.startsWith('public/') || file === 'package.json') {
            return;
        }
        [...source.matchAll(/addEventHandler\(\s*['"]([\w-]+)['"]/g)].forEach((m) => {
            (handled[m[1]] ??= new Set()).add(file);
        });
        [
            ...source.matchAll(/emitEventToParent\(\s*['"]([\w-]+)['"]/g),
            ...source.matchAll(/parent\??\.postMessage\??\.?\(\s*\{\s*type:\s*['"]([\w-]+)['"]/g),
        ].forEach((m) => {
            (emitted[m[1]] ??= new Set()).add(file);
        });
    });
    const toList = (map) => Object.keys(map).sort().map((type) => ({ type, files: [...map[type]].sort() }));
    must(Object.keys(handled), 'no addEventHandler(...) registrations found; the iframe event registry changed');
    must(Object.keys(emitted), 'no events emitted to the parent window found');

    const helloHandler = Object.keys(files).find((f) => /hooks\/HELLO\/.*embeddingScriptEventHandler\.ts$/.test(f));
    const destructured = helloHandler
        ? files[helloHandler].match(/const \{([^}]*)\} = event\.data\.data;/)
        : null;
    const runtimeStart = helloHandler ? files[helloHandler].indexOf('function handleHelloRuntimeData') : -1;
    if (runtimeStart < 0) {
        fail('HELLO embeddingScriptEventHandler: handleHelloRuntimeData() was not found');
    }
    const runtimeBody = balanced(files[helloHandler], files[helloHandler].indexOf('{', files[helloHandler].indexOf(')', runtimeStart)));
    const sdkConfigKeys = [];
    Object.entries(files).forEach(([file, source]) => {
        if (!file.startsWith('public/')) {
            [...source.matchAll(/sdkConfig\??\.([A-Za-z_]\w*)/g)].forEach((m) => sdkConfigKeys.push(m[1]));
        }
    });
    return {
        helloRuntimeKeysRead: must(
            uniq([
                ...[...runtimeBody.matchAll(/\bdata\.([A-Za-z_]\w*)/g)].map((m) => m[1]),
                ...[...runtimeBody.matchAll(/['"]([A-Za-z_]\w*)['"] in data/g)].map((m) => m[1]),
            ]).sort(),
            'handleHelloRuntimeData(): no runtime keys found'
        ),
        sdkConfigKeys: uniq(sdkConfigKeys).sort(),
        handledByIframe: toList(handled),
        emittedToParent: toList(emitted),
        helloInitKeysRead: must(
            destructured && uniq(destructured[1].split(',').map((key) => key.trim().split(/[:=\s]/)[0]).filter((key) => key && !key.startsWith('...'))).sort(),
            'HELLO embeddingScriptEventHandler: the helloData destructuring was not found'
        ),
    };
}

// Fields of the POST /widget-info/ response that the code reads (the widget's dashboard settings).
const NOT_FIELDS = new Set(['find', 'length', 'map', 'filter', 'forEach', 'some', 'includes']);
function extractWidgetInfoFields(files) {
    const readIn = {};
    Object.entries(files).forEach(([file, source]) => {
        if (file.startsWith('public/') || file === 'package.json') {
            return;
        }
        const roots = file.endsWith('useHelloEffects.ts') ? 'widgetInfo|widgetData' : 'widgetInfo';
        [...source.matchAll(new RegExp(`\\b(?:${roots})((?:\\??\\.(?:\\[\\d+\\]\\??\\.)?[A-Za-z_]\\w*)+)`, 'g'))].forEach((m) => {
            const segments = m[1].replace(/\?/g, '').replace(/\[\d+\]\./g, '').split('.').filter(Boolean);
            while (segments.length && NOT_FIELDS.has(segments[segments.length - 1])) {
                segments.pop();
            }
            if (segments.length) {
                (readIn[segments.join('.')] ??= new Set()).add(file);
            }
        });
    });
    const paths = Object.keys(readIn);
    const leaves = paths.filter((p) => !paths.some((other) => other.startsWith(`${p}.`)));
    must(leaves.length >= 5 ? leaves : null, 'fewer than 5 widget-info fields found; the widgetInfo variable was probably renamed');
    return leaves.sort().map((field) => ({ path: field, readIn: [...readIn[field]].sort() }));
}

function extractSocketMessageTypes(files) {
    const file = 'hooks/socketEventHandler.ts';
    const source = must(files[file], `source file missing: ${file}`);
    return {
        file,
        events: uniq([...source.matchAll(/socketManager\.on\(\s*["'](\w+)["']/g)].map((m) => m[1])),
        messageTypes: must(
            uniq([...source.matchAll(/case\s+['"]([\w-]+)['"]\s*:/g)].map((m) => m[1])),
            `${file}: no message type cases found`
        ),
    };
}

// ---- the Hello flow details a headless client needs ----

// Keys of a TypeScript interface body (top level only).
function interfaceKeys(source, name, file) {
    const start = must(source.match(new RegExp(`export interface ${name} \\{`)), `${file}: interface ${name} not found`);
    const body = balanced(source, start.index + start[0].length - 1);
    return uniq([...body.slice(1, -1).matchAll(/^\s*([A-Za-z_]\w*)\??:/gm)].map((m) => m[1]));
}

function functionBody(source, name, file) {
    const start = source.search(new RegExp(`(?:export )?(?:async )?(?:function ${name}\\b|const ${name} = )`));
    if (start < 0) {
        fail(`${file}: ${name} not found`);
    }
    const next = source.slice(start + 1).search(/\nexport (?:async )?(?:function|const) /);
    return source.slice(start, next < 0 ? source.length : start + 1 + next);
}

function extractHelloFlow(files) {
    const need = (file) => must(files[file], `source file missing: ${file}`);
    const api = need('config/helloApi.ts');
    const integration = 'components/Chatbot/hooks/useHelloIntegration.ts';
    const send = functionBody(need(integration), 'useOnSendHello', integration);
    const channelDetail = must(send.match(/const channelDetail = [^{]*\{/), `${integration}: channelDetail literal not found`);
    const handlerFile = 'hooks/socketEventHandler.ts';
    const handler = need(handlerFile);
    const emitter = need('hooks/socketEventEmitter.ts');
    const typingPayload = must(emitter.match(/const payload = \{/), 'hooks/socketEventEmitter.ts: typing payload not found');
    const template = (file, pattern, label) => must(need(file).match(pattern), `${file}: ${label} not found`)[1];
    const types = need('types/hello/HelloReduxType.ts');
    const routing = functionBody(api, 'getRoutingRegion', 'config/helloApi.ts');
    return {
        storageKeys: uniq([...api.matchAll(/[gs]etLocalStorage\(\s*["'](\w+)["']/g)].map((m) => m[1])).sort(),
        authorization: {
            widgetOnly: 'authorization: <WidgetId>',
            withClient: must(api.match(/return (`\$\{widgetId\}:\$\{clientId\}`);/), 'config/helloApi.ts: getAuthorization() format not found')[1],
            clientId: 'k_clientId, else a_clientId',
        },
        userDataExcludes: uniq([...functionBody(api, 'getUserData', 'config/helloApi.ts').matchAll(/key !== '(\w+)'/g)].map((m) => m[1])),
        routingRegionFieldsRead: must(uniq([...routing.matchAll(/routingData\??\.(\w+)/g)].map((m) => m[1])), 'getRoutingRegion(): no fields read'),
        pageSize: Number(must(need('utils/enums.ts').match(/hello:\s*(\d+)/), 'utils/enums.ts: PAGE_SIZE.hello not found')[1]),
        send: {
            messageTypes: uniq([...functionBody(api, 'sendMessageToHelloApi', 'config/helloApi.ts').matchAll(/messageType = [^;]*?'([\w-]+)'(?:\s*:\s*'([\w-]+)')?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean)),
            channelDetailKeys: objectKeys(balanced(send, send.indexOf('{', channelDetail.index + 'const channelDetail ='.length))),
            responseFieldsRead: must(uniq([...send.matchAll(/data\?\.\['(\w+)'\]/g)].map((m) => m[1])).sort(), `${integration}: no send response fields read`),
            preSubscribeTimeoutMs: Number(must(need(integration).match(/PRE_SUBSCRIBE_TIMEOUT_MS = (\d+)/), `${integration}: PRE_SUBSCRIBE_TIMEOUT_MS not found`)[1]),
            newChannelIdTemplate: template('utils/utilities.js', /return (`ch-comp-[^`]+`);/, 'generateChannelId template'),
        },
        channelList: {
            fields: interfaceKeys(types, 'ChannelListData', 'types/hello/HelloReduxType.ts'),
            channelFields: interfaceKeys(types, 'Channel', 'types/hello/HelloReduxType.ts'),
        },
        socket: {
            userChannelTemplate: template('hooks/socket.js', /channels\.push\((`ch-comp-[^`]+`)\)/, 'user channel template'),
            notificationChannelTemplate: template('hooks/notifications/notificationSocket.ts', /const socketChannel = (`ch-comp-[^`]+`)/, 'notification channel template'),
            subscribeAlso: ['channels[].channel of the channel list', 'widget-info event_channels[]'],
            typing: {
                events: uniq([...emitter.matchAll(/'(typing|not-typing)'/g)].map((m) => m[1])),
                payloadKeys: objectKeys(balanced(emitter, emitter.indexOf('{', typingPayload.index))),
                dataKeys: ['action', 'channel'].filter((key) => new RegExp(`\\b${key}:`).test(emitter)),
                channel: 'the widget-info event_channels[] entry that contains "typing"',
            },
            newPublish: {
                envelopeFieldsRead: uniq([
                    ...[...handler.matchAll(/\bresponse\??\.(\w+)\b/g)].map((m) => m[1]),
                    ...[...handler.matchAll(/const \{([^}]*)\} = response \|\| \{\};/g)]
                        .flatMap((m) => m[1].split(',').map((part) => part.trim().split(/[\s:=]/)[0])),
                ].filter(Boolean)).sort(),
                voiceStatusesShown: uniq([...handler.matchAll(/status === "([\w-]+)"/g)].map((m) => m[1])),
                messageFieldsRead: must(
                    uniq([
                        ...[...handler.matchAll(/\bmessage\??\.(\w+)/g)].map((m) => m[1]),
                        ...[...handler.matchAll(/const \{([^;]*?)\} = message \|\| \{\};/g)]
                            .flatMap((m) => m[1].split(',').map((part) => part.trim().split(/[\s:=]/)[0])),
                    ].filter((name) => name && name !== 'content')).concat(['content']).sort(),
                    `${handlerFile}: no message fields read`
                ),
                ownMessageRule: /!!message\?\.chat_id && \(!message\?\.client_sender_id \|\| message\?\.client_sender_id === clientId\)/.test(handler)
                    ? 'chat_id present and (client_sender_id missing or equal to this client id)'
                    : fail(`${handlerFile}: the own-message rule changed; update extract.mjs and the client template`),
            },
            typingInbound: { fieldsRead: ['channel', 'type', 'action'].filter((key) => new RegExp(`\\b${key}\\b`).test(functionBody(handler, 'handleTyping', handlerFile))) },
        },
    };
}

// ---- inventory ----

function exportedNames(source) {
    const names = [
        ...[...source.matchAll(/^export (?:default )?(?:async )?(?:function|class) (\w+)/gm)].map((m) => m[1]),
        ...[...source.matchAll(/^export const (\w+)/gm)].map((m) => m[1]),
        ...[...source.matchAll(/^export default (\w+);?\s*$/gm)].map((m) => m[1]),
    ];
    const actions = source.match(/export const \{([^}]*)\}\s*=\s*\w+\.actions/);
    if (actions) {
        names.push(...actions[1].split(',').map((name) => name.trim()).filter(Boolean));
    }
    return uniq(names).sort();
}

function extractInventory(files) {
    const group = (test) => Object.keys(files).filter(test).sort().map((file) => ({ file, exports: exportedNames(files[file]) }));
    const isHook = (file) => /(^hooks\/|\/hooks\/)/.test(file);
    const inventory = {
        routes: Object.keys(files).filter((f) => /^app\/.*page\.tsx$/.test(f)).sort()
            .map((file) => ({ route: `/${file.replace(/^app\//, '').replace(/\/?page\.tsx$/, '')}`, file })),
        components: group((f) => f.startsWith('components/') && !isHook(f) && /\.(tsx|jsx)$/.test(f)),
        hooks: group((f) => isHook(f)),
        store: group((f) => f.startsWith('store/')),
        utils: group((f) => f.startsWith('utils/') || f.startsWith('hoc/')),
    };
    must(inventory.routes, 'no app routes found');
    must(inventory.components, 'no components found');
    return inventory;
}

function extractEnvVars(files) {
    const found = {};
    Object.entries(files).forEach(([file, source]) => {
        if (file.startsWith('public/') || file === 'package.json') {
            return;
        }
        [...source.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)].forEach((m) => {
            (found[m[1]] ??= new Set()).add(file);
        });
    });
    return Object.keys(found).sort().map((name) => ({ name, files: [...found[name]].sort() }));
}

export function extractContract(files) {
    const http = {};
    const region = extractRegion(files[REGION_FILE]);
    API_FILES.forEach((file) => {
        http[file] = extractHttpCalls(file, files[file], region);
    });
    const pkg = JSON.parse(files['package.json']);
    const body = {
        stack: { scripts: pkg.scripts, dependencies: pkg.dependencies },
        envVars: extractEnvVars(files),
        httpClients: Object.values(HTTP_CLIENTS),
        http: API_FILES.map((file) => ({ file, baseVars: http[file].baseVars, calls: http[file].calls })),
        region,
        sockets: SOCKET_FILES.map((file) => extractSocket(file, files[file], region)),
        socketMessages: extractSocketMessageTypes(files),
        embedScripts: EMBED_SCRIPTS.map((file) => extractEmbedScript(file, files[file])),
        widgetInfoFields: extractWidgetInfoFields(files),
        helloFlow: extractHelloFlow(files),
        bridge: extractBridge(files),
        inventory: extractInventory(files),
    };
    // The hash covers what was extracted, not the raw files: a source edit that changes nothing the
    // skill describes (styling, internal logic) leaves the generated files untouched.
    const sourceHash = createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 16);

    return {
        schemaVersion: 1,
        generatedBy: 'scripts/chat-widget-skill/generate.mjs',
        source: {
            repository: 'Walkover-Web-Solution/chat-widget',
            branch: 'test',
            sourceHash,
        },
        ...body,
    };
}
