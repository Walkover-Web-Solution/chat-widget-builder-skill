#!/usr/bin/env node
// Validates the Chat Widget Builder skill:
//   1. structure and frontmatter, the plugin stub, version.json
//   2. the copies pulled from the widget source (version.json, CHANGELOG.md, contract.json,
//      scripts/check-version.mjs) and the markdown rendered from the contract are current (only
//      when a source checkout is given: --source <dir> or CHAT_WIDGET_SOURCE)
//   3. every relative link and referenced skill path resolves
//   4. nothing invented: every endpoint, host, embed method, message type and option key that the
//      hand-written files and templates mention exists in contract.json
//   5. the headless client template stays in step with the contract
//   6. the skill is backend-only: it ships no UI files
// Exits 1 and lists every problem when something is wrong.

import { existsSync, readFileSync, readdirSync, statSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { staleFiles } from './sync/pull.mjs';
import {
    CHECK_SCRIPT_URL, GENERATED_DIR, GENERATED_FILES, INSTRUCTIONS_URL, PLUGIN_DIR, PLUGIN_STUB, PUBLISHED_CONTRACT_URL, RELEASE_NOTES_URL,
    REPO_ROOT, SKILL_NAME, SKILL_URL, VERSION_URL, WIDGET, resolveSourceRoot,
} from './sync/paths.mjs';

// Hosts that may appear in hand-written files although they are not in the widget source.
// Each one must be explained where it is used (see references/environments.md).
const DOCUMENTED_HOSTS = new Set([
    'raw.githubusercontent.com', // where step 0 fetches the contract
    'github.com',
    'blacksea.msg91.com', // production widget origin: embed script and the published skill/ files
]);

const REQUIRED_FILES = [
    'SKILL.md',
    'references/api-usage-rules.md',
    'references/integration-paths.md',
    'references/architecture.md',
    'references/environments.md',
    'references/testing-and-delivery.md',
    'references/client-contract.md',
    'templates/hello-chat-client.js',
    'scripts/check-version.mjs',
    'scripts/check-version.sh',
    'scripts/write-marker.mjs',
    'README.md',
    'CHANGELOG.md',
    'version.json',
    'LICENSE',
    ...GENERATED_FILES.map((name) => `references/generated/${name}`),
];

// What a user's assistant reads or runs. tools/ and .github/ are for maintainers.
const SKILL_CONTENT = ['SKILL.md', 'README.md', 'references', 'templates', 'scripts'];
const IGNORED_DIRS = new Set(['.git', 'node_modules']);

function listFiles(dir, out = []) {
    if (!statSync(dir).isDirectory()) {
        out.push(dir);
        return out;
    }
    readdirSync(dir).sort().filter((name) => !IGNORED_DIRS.has(name)).forEach((name) => {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) {
            listFiles(full, out);
        } else {
            out.push(full);
        }
    });
    return out;
}

export function validateSkill(repoRoot = REPO_ROOT, { sourceRoot = null } = {}) {
    const problems = [];
    const skillRoot = repoRoot;
    const read = (relative) => readFileSync(path.join(skillRoot, relative), 'utf8');

    // 1. structure
    REQUIRED_FILES.forEach((file) => {
        if (!existsSync(path.join(skillRoot, file))) {
            problems.push(`missing skill file: ${file}`);
        }
    });
    if (problems.length) {
        return problems;
    }
    const skill = read('SKILL.md');
    const frontmatter = skill.match(/^---\n([\s\S]*?)\n---\n/);
    if (!frontmatter) {
        problems.push('SKILL.md: frontmatter block missing');
    } else {
        const name = frontmatter[1].match(/^name:\s*(.+)$/m)?.[1].trim();
        const description = frontmatter[1].match(/^description:\s*(.+)$/m)?.[1].trim();
        if (name !== SKILL_NAME) {
            problems.push(`SKILL.md: name "${name}" must be "${SKILL_NAME}"`);
        }
        if (!description || description.length > 1024) {
            problems.push('SKILL.md: description missing or longer than 1024 characters');
        }
    }
    if (skill.split('\n').length > 500) {
        problems.push('SKILL.md: longer than 500 lines; move detail into references/');
    }
    // The old plugin path stays as a stub that sends people to the root SKILL.md.
    try {
        const plugin = JSON.parse(readFileSync(path.join(repoRoot, PLUGIN_DIR, '.claude-plugin/plugin.json'), 'utf8'));
        const marketplace = JSON.parse(readFileSync(path.join(repoRoot, '.claude-plugin/marketplace.json'), 'utf8'));
        if (plugin.name !== SKILL_NAME) {
            problems.push(`plugin.json: name must be "${SKILL_NAME}"`);
        }
        // No "version": with a pinned version Claude Code does not deliver later commits to people who already have it.
        if ('version' in plugin) {
            problems.push('plugin.json: must not set "version"');
        }
        if (!marketplace.plugins?.some((entry) => entry.name === plugin.name && entry.source === `./${PLUGIN_DIR}`)) {
            problems.push(`marketplace.json: must list the plugin with source "./${PLUGIN_DIR}"`);
        }
        const stub = readFileSync(path.join(repoRoot, PLUGIN_STUB), 'utf8');
        if (!new RegExp(`^---\\nname: ${SKILL_NAME}\\n`).test(stub) || !stub.includes(INSTRUCTIONS_URL)) {
            problems.push(`${PLUGIN_STUB}: must be a stub with name "${SKILL_NAME}" that points to ${INSTRUCTIONS_URL}`);
        }
        const strays = listFiles(path.join(repoRoot, PLUGIN_DIR)).map((full) => path.relative(repoRoot, full).split(path.sep).join('/'))
            .filter((file) => file !== PLUGIN_STUB && file !== `${PLUGIN_DIR}/.claude-plugin/plugin.json`);
        strays.forEach((file) => problems.push(`${file}: the skill lives at the repository root; only the stub belongs under ${PLUGIN_DIR}`));
    } catch (error) {
        problems.push(`plugin stub: ${error.message}`);
    }

    // version.json is a copy of what the widget source publishes; its shape is validated there.
    try {
        const version = JSON.parse(read('version.json'));
        if (!/^\d+\.\d+\.\d+$/.test(version.version || '') || !Array.isArray(version.releases) || version.releases[0]?.version !== version.version) {
            problems.push('version.json: not a valid copy of the published version file');
        }
        if (!read('CHANGELOG.md').includes(`## ${version.version} - `)) {
            problems.push(`CHANGELOG.md: no entry for ${version.version}`);
        }
        const expected = { skill: SKILL_NAME, widget: WIDGET, skill_url: SKILL_URL, instructions_url: INSTRUCTIONS_URL, release_notes_url: RELEASE_NOTES_URL };
        Object.entries(expected).forEach(([key, value]) => {
            if (version[key] !== value) {
                problems.push(`version.json: "${key}" must be ${JSON.stringify(value)}`);
            }
        });
    } catch (error) {
        problems.push(`version.json: ${error.message}`);
    }

    // 2. generated files fresh
    if (sourceRoot) {
        try {
            staleFiles(sourceRoot, repoRoot).forEach((file) => problems.push(`${file} differs from what the widget source publishes (run "npm run skill:sync -- --source <dir>"; never edit it here)`));
        } catch (error) {
            problems.push(`pull failed: ${error.message}`);
            return problems;
        }
    }
    const generatedOnDisk = readdirSync(path.join(repoRoot, GENERATED_DIR)).sort();
    generatedOnDisk.filter((name) => !GENERATED_FILES.includes(name)).forEach((name) => {
        problems.push(`unexpected file in ${GENERATED_DIR}: ${name} (only generated files belong there)`);
    });
    GENERATED_FILES.filter((name) => name.endsWith('.md')).forEach((name) => {
        if (!read(`references/generated/${name}`).startsWith('<!-- GENERATED FILE. Do not edit by hand.')) {
            problems.push(`${GENERATED_DIR}/${name}: generated banner missing`);
        }
    });

    const contract = JSON.parse(read('references/generated/contract.json'));
    const handWritten = SKILL_CONTENT.flatMap((entry) => listFiles(path.join(skillRoot, entry)))
        .map((full) => path.relative(skillRoot, full).split(path.sep).join('/'))
        .filter((relative) => !relative.startsWith('references/generated/'));

    // 3. links and referenced paths
    handWritten.filter((file) => file.endsWith('.md')).forEach((file) => {
        const text = read(file);
        const dir = path.dirname(file);
        const targets = [
            ...[...text.matchAll(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g)].map((m) => m[1].split('#')[0]),
            ...[...text.matchAll(/`((?:\.\.\/)?(?:references|templates|generated|scripts)\/[\w./-]+\.(?:md|json|js|mjs|sh))`/g)].map((m) => m[1]),
        ];
        targets.forEach((target) => {
            const candidates = [path.join(skillRoot, dir, target), path.join(skillRoot, target)];
            if (!candidates.some((candidate) => existsSync(candidate))) {
                problems.push(`${file}: referenced path does not exist: ${target}`);
            }
        });
    });

    // Published URLs in SKILL.md and the scripts must be the ones in paths.mjs.
    [PUBLISHED_CONTRACT_URL, VERSION_URL, RELEASE_NOTES_URL, CHECK_SCRIPT_URL].forEach((url) => {
        if (!skill.includes(url)) {
            problems.push(`SKILL.md: must name ${url}`);
        }
    });
    const rawUrls = [...skill.matchAll(/https:\/\/raw\.githubusercontent\.com\/[^\s`)'"]+/g)].map((m) => m[0]);
    rawUrls.filter((url) => url !== INSTRUCTIONS_URL).forEach((url) => problems.push(`SKILL.md: unexpected raw URL ${url}`));
    ['scripts/check-version.mjs', 'scripts/check-version.sh', 'scripts/write-marker.mjs'].forEach((file) => {
        if (!read(file).includes(VERSION_URL)) {
            problems.push(`${file}: must use ${VERSION_URL}`);
        }
    });
    if (!/check-version/.test(skill) || !/write-marker/.test(skill)) {
        problems.push('SKILL.md: must tell the assistant to run scripts/check-version and scripts/write-marker');
    }

    // 4. nothing invented
    const calls = contract.http.flatMap((group) => group.calls);
    const knownPaths = new Set(calls.map((call) => call.path));
    const knownHosts = new Set([
        ...DOCUMENTED_HOSTS,
        ...calls.map((call) => call.base).filter((base) => base.startsWith('http')).map((base) => new URL(base).host),
        ...contract.http.flatMap((group) => Object.values(group.baseVars)).map((v) => v.stageOverride).filter(Boolean).map((u) => new URL(u).host),
        ...contract.sockets.map((socket) => socket.stageOverride).filter(Boolean).map((u) => new URL(u).host),
    ]);
    const hello = contract.embedScripts.find((script) => script.file === 'public/chat-widget.js');
    const knownMethods = new Set(contract.embedScripts.flatMap((script) => [
        ...(script.methods || []).map((method) => method.split('(')[0]),
        ...script.globals,
    ]));
    const knownTypes = new Set([
        ...contract.embedScripts.flatMap((script) => [...script.messagesHandledFromIframe, ...script.messagesSentToIframe]),
        ...contract.bridge.handledByIframe.map((entry) => entry.type),
        ...contract.bridge.emittedToParent.map((entry) => entry.type),
        ...contract.envVars.map((env) => env.name),
        'IMPLEMENTED_CALLS', 'NOT_IMPLEMENTED_CALLS', // exports of templates/hello-chat-client.js
        ...Object.keys(contract.http.reduce((all, group) => ({ ...all, ...group.baseVars }), {})),
    ]);
    const knownOptions = new Set([
        ...hello.optionsRead,
        ...contract.bridge.helloInitKeysRead,
        ...contract.bridge.helloRuntimeKeysRead,
    ]);
    const knownSdkKeys = new Set(contract.bridge.sdkConfigKeys);

    handWritten.filter((file) => /\.(md|js|mjs|sh)$/.test(file)).forEach((file) => {
        const text = read(file);
        [...text.matchAll(/https?:\/\/([a-zA-Z0-9.-]+)/g)].forEach((m) => {
            if (!knownHosts.has(m[1])) {
                problems.push(`${file}: host "${m[1]}" is not in the contract or the documented-host list`);
            }
        });
        [...text.matchAll(/\b(?:GET|POST|PUT|PATCH|DELETE)\s+(?:\{\w+\})?(\/[\w/{}.-]*)/g)].forEach((m) => {
            if (!knownPaths.has(m[1])) {
                problems.push(`${file}: endpoint "${m[0]}" is not in contract.json`);
            }
        });
        [...text.matchAll(/window\.chatWidget\.(\w+)\(|window\.(\w+)\(/g)].forEach((m) => {
            const method = m[1] || m[2];
            if (!knownMethods.has(method) && !['addEventListener', 'postMessage'].includes(method)) {
                problems.push(`${file}: embed method "${method}" is not defined by the embed scripts`);
            }
        });
        [...text.matchAll(/`([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)`/g)].forEach((m) => {
            if (!knownTypes.has(m[1])) {
                problems.push(`${file}: "${m[1]}" is not a message type or env var in contract.json`);
            }
        });
        [...text.matchAll(/initChatWidget\(\s*\{([\s\S]*?)\}\s*,\s*\d+\s*\)/g)].forEach((m) => {
            const body = m[1].replace(/\/\/[^\n]*/g, '');
            const sdk = body.match(/sdkConfig:\s*\{([^}]*)\}/);
            (sdk ? sdk[1] : '').split(',').map((part) => part.trim().split(':')[0].trim()).filter(Boolean).forEach((key) => {
                if (!knownSdkKeys.has(key)) {
                    problems.push(`${file}: sdkConfig key "${key}" is not read by production`);
                }
            });
            body.replace(/sdkConfig:\s*\{[^}]*\}/, 'sdkConfig: 0').split(',')
                .map((part) => part.trim().match(/^([A-Za-z_]\w*)\s*:/)?.[1]).filter(Boolean).forEach((key) => {
                    if (!knownOptions.has(key)) {
                        problems.push(`${file}: initChatWidget option "${key}" is not read by production`);
                    }
                });
        });
    });

    // 5. the client template against the contract
    const client = read('templates/hello-chat-client.js');
    const listed = (name) => {
        const block = client.match(new RegExp(`export const ${name} = [\\[{]([\\s\\S]*?)[\\]}];`));
        return block ? [...block[1].matchAll(/^\s*'?(\w+)'?\s*[,:]/gm)].map((m) => m[1]) : null;
    };
    const implemented = listed('IMPLEMENTED_CALLS');
    const notImplemented = listed('NOT_IMPLEMENTED_CALLS');
    if (!implemented || !notImplemented) {
        problems.push('templates/hello-chat-client.js: IMPLEMENTED_CALLS / NOT_IMPLEMENTED_CALLS not found');
    } else {
        const functions = [...new Set(calls.map((call) => call.function))];
        functions.filter((name) => !implemented.includes(name) && !notImplemented.includes(name)).forEach((name) => {
            problems.push(`templates/hello-chat-client.js: the widget now calls ${name}(); implement it or list it in NOT_IMPLEMENTED_CALLS with the reason`);
        });
        [...implemented, ...notImplemented].filter((name) => !functions.includes(name)).forEach((name) => {
            problems.push(`templates/hello-chat-client.js: lists ${name}(), which the widget no longer has`);
        });
        implemented.forEach((name) => {
            const used = calls.filter((call) => call.function === name);
            if (used.length && !used.some((call) => client.includes(`'${name}'`) && client.includes(call.path.replace(/\{\w+\}.*$/, '')))) {
                problems.push(`templates/hello-chat-client.js: claims ${name}() but does not request ${used[0].path}`);
            }
        });
    }
    const pathPatterns = calls.map((call) => new RegExp(`^${call.path.replace(/\{\w+\}/g, '[^/]+')}$`));
    [...client.matchAll(/['`](\/[a-z0-9][\w/${}().-]*)['`]/g)].forEach((m) => {
        const requested = m[1].replace(/\$\{[^}]*\}/g, 'x');
        if (!pathPatterns.some((pattern) => pattern.test(requested))) {
            problems.push(`templates/hello-chat-client.js: path "${m[1]}" is not in contract.json`);
        }
    });
    const flow = contract.helloFlow;
    const chatSocket = contract.sockets[0];
    const allowedEmits = new Set([...chatSocket.emits, ...flow.socket.typing.events]);
    const allowedListens = new Set([...chatSocket.listens, ...contract.socketMessages.events]);
    [...client.matchAll(/socket\.emit\(\s*'([\w-]+)'/g)].forEach((m) => {
        if (!allowedEmits.has(m[1])) {
            problems.push(`templates/hello-chat-client.js: socket emit "${m[1]}" is not in contract.json`);
        }
    });
    [...client.matchAll(/socket(?:\.io)?\.on\(\s*'([\w-]+)'/g)].forEach((m) => {
        if (!allowedListens.has(m[1])) {
            problems.push(`templates/hello-chat-client.js: socket listener "${m[1]}" is not in contract.json`);
        }
    });
    const squash = (text) => text.replace(/[\s,]/g, '');
    const expectations = {
        'history page size': `PAGE_SIZE = ${flow.pageSize};`,
        'pre-subscribe timeout': `PRE_SUBSCRIBE_TIMEOUT_MS = ${flow.send.preSubscribeTimeoutMs};`,
        'user channel format': 'ch-comp-${companyId}-${id}',
        'proposed channel format': "ch-comp-${state.widgetInfo?.company_id || ''}.",
    };
    Object.entries(expectations).forEach(([label, needle]) => {
        if (!client.includes(needle)) {
            problems.push(`templates/hello-chat-client.js: ${label} differs from the source (expected ${needle})`);
        }
    });
    if (!flow.socket.userChannelTemplate.includes('ch-comp-${company_id}-${') || !flow.send.newChannelIdTemplate.includes('ch-comp-${companyId}.${')) {
        problems.push('the channel id formats changed in the source; update templates/hello-chat-client.js and this check');
    }
    const wantOptions = squash(chatSocket.connectOptions.replace(/auth:\s*\{[^}]*\}/, '').replace(/^\{|\}$/g, ''));
    const haveOptions = client.match(/const SOCKET_OPTIONS = \{([^}]*)\};/);
    if (!haveOptions || squash(haveOptions[1]) !== wantOptions) {
        problems.push(`templates/hello-chat-client.js: socket connect options differ from the source (${chatSocket.connectOptions})`);
    }
    const detail = client.match(/const channelDetail = !chatId\s*\?\s*\{([\s\S]*?)\n\s*\}\s*:/);
    const detailKeys = detail ? [...detail[1].matchAll(/^\s*(\w+):/gm)].map((m) => m[1]) : [];
    if (detailKeys.join() !== flow.send.channelDetailKeys.join()) {
        problems.push(`templates/hello-chat-client.js: channelDetail keys differ from the source (${flow.send.channelDetailKeys.join(', ')})`);
    }
    flow.send.messageTypes.filter((type) => type !== 'voice_call').forEach((type) => {
        if (!client.includes(`'${type}'`)) {
            problems.push(`templates/hello-chat-client.js: message_type "${type}" is not handled`);
        }
    });
    contract.socketMessages.messageTypes.filter((type) => !flow.socket.typing.events.includes(type)).forEach((type) => {
        if (!client.includes(`case '${type}':`)) {
            problems.push(`templates/hello-chat-client.js: NewPublish type "${type}" is not handled; the widget handles it`);
        }
    });

    // The client's voice-call status lists are the widget's.
    const newPublish = contract.helloFlow?.socket?.newPublish || {};
    [['VOICE_STATUSES_SHOWN', newPublish.voiceStatusesShown], ['VOICE_STATUSES_ENDED', newPublish.voiceStatusesEnded]].forEach(([name, expected]) => {
        const found = client.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`));
        const listed = found ? [...found[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1]) : null;
        if (expected && (!listed || [...listed].sort().join() !== [...expected].sort().join())) {
            problems.push(`templates/hello-chat-client.js: ${name} must be the widget's list (${expected.join(', ')})`);
        }
    });

    // 6. backend only
    listFiles(repoRoot).map((full) => path.relative(repoRoot, full).split(path.sep).join('/'))
        .filter((file) => /\.(html?|css|scss|jsx|tsx|vue|svelte)$/.test(file)).forEach((file) => {
        problems.push(`${file}: UI files do not belong in this skill (backend only)`);
    });
    if (!/Backend only/.test(skill)) {
        problems.push('SKILL.md: the "Backend only" rule is missing');
    }
    return problems;
}

function main() {
    const sourceRoot = resolveSourceRoot();
    if (!sourceRoot) {
        console.log('No source checkout given (--source or CHAT_WIDGET_SOURCE): the copies pulled from the widget source were not checked against it.');
    }
    const problems = validateSkill(REPO_ROOT, { sourceRoot });
    if (problems.length) {
        console.error(`Skill validation failed (${problems.length} problem${problems.length === 1 ? '' : 's'}):`);
        problems.forEach((problem) => console.error(`  - ${problem}`));
        process.exit(1);
    }
    console.log('Skill validation passed.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
    main();
}
