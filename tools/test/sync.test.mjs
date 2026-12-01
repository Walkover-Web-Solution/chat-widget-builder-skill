// Tests for the sync tooling. They need a checkout of the widget source (Walkover-Web-Solution/
// chat-widget, branch test): set CHAT_WIDGET_SOURCE. Without it they are skipped, not passed.
// They work on temporary copies, so nothing in either working tree changes.

import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test as nodeTest } from 'node:test';
import { staleFiles, writeGeneratedFiles } from '../sync/generate.mjs';
import { EMBED_SCRIPTS, ExtractError, extractContract, readSources, SOURCE_DIRS, stripComments } from '../sync/extract.mjs';
import { GENERATED_DIR, REPO_ROOT, resolveSourceRoot } from '../sync/paths.mjs';
import { validateSkill } from '../validate.mjs';

const SOURCE_ROOT = resolveSourceRoot([]);
const test = (name, fn) => nodeTest(name, { skip: SOURCE_ROOT ? false : 'needs the chat-widget source: set CHAT_WIDGET_SOURCE to a checkout of branch test' }, fn);

const temporaryRoots = [];
after(() => temporaryRoots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const SKILL_PARTS = ['SKILL.md', 'README.md', 'CHANGELOG.md', 'LICENSE', 'version.json', 'references', 'templates', 'scripts', 'plugins', '.claude-plugin'];

// A copy of the widget source and a copy of this skill, side by side.
function copyRepo() {
    const base = mkdtempSync(path.join(tmpdir(), 'chat-widget-skill-'));
    temporaryRoots.push(base);
    const source = path.join(base, 'source');
    const skill = path.join(base, 'skill');
    SOURCE_DIRS.forEach((dir) => cpSync(path.join(SOURCE_ROOT, dir), path.join(source, dir), { recursive: true }));
    [...EMBED_SCRIPTS, 'package.json'].forEach((file) => cpSync(path.join(SOURCE_ROOT, file), path.join(source, file)));
    SKILL_PARTS.forEach((part) => cpSync(path.join(REPO_ROOT, part), path.join(skill, part), { recursive: true }));
    return { source, skill };
}

const allCalls = (contract) => contract.http.flatMap((group) => group.calls);

test('extracts the real Hello contract from the source', () => {
    const contract = extractContract(readSources(SOURCE_ROOT));
    const calls = allCalls(contract);
    const widgetInfo = calls.find((call) => call.function === 'initializeHelloChat');
    assert.equal(widgetInfo.method, 'POST');
    assert.equal(widgetInfo.path, '/widget-info/');
    assert.equal(widgetInfo.base, 'HELLO_HOST_URL');
    assert.ok(widgetInfo.headers.authorization);
    const send = calls.find((call) => call.function === 'sendMessageToHelloApi');
    assert.equal(send.path, '/v2/send/');
    assert.ok(send.body.includes('message_type'));
    assert.ok(send.body.includes('replied_on?'), 'conditional spread keys are marked optional');
    assert.ok(calls.every((call) => call.method && call.path.startsWith('/')));
    assert.deepEqual(contract.sockets.map((socket) => socket.urlEnv), ['NEXT_PUBLIC_SOCKET_URL', 'NEXT_PUBLIC_NOTIFICATOIN_SOCKET_URL']);
    assert.ok(contract.sockets[0].emits.includes('subscribe'));
    const hello = contract.embedScripts.find((script) => script.file === 'public/chat-widget.js');
    assert.ok(hello.methods.some((method) => method.startsWith('initChatWidget(')));
    assert.ok(hello.messagesHandledFromIframe.includes('initializeHelloChat_failed'));
    assert.ok(contract.bridge.helloInitKeysRead.includes('widgetToken'));
    assert.ok(contract.widgetInfoFields.some((field) => field.path === 'primary_color'));
    assert.match(contract.source.sourceHash, /^[0-9a-f]{16}$/);
});

test('extraction is deterministic', () => {
    const first = JSON.stringify(extractContract(readSources(SOURCE_ROOT)));
    const second = JSON.stringify(extractContract(readSources(SOURCE_ROOT)));
    assert.equal(first, second);
});

test('commented-out code is not read as an API call', () => {
    const source = stripComments('// axios.get(`${HELLO_HOST_URL}/ghost/`)\n/* axios.post(`${HELLO_HOST_URL}/ghost2/`) */\nconst a = 1;');
    assert.ok(!source.includes('ghost'));
    const contract = extractContract(readSources(SOURCE_ROOT));
    assert.ok(!allCalls(contract).some((call) => call.query.includes('is_anon')), 'the commented jwt-token?is_anon variant is ignored');
});

test('a new endpoint and a new component show up, and the generated files become stale', () => {
    const root = copyRepo();
    assert.deepEqual(staleFiles(root.source, root.skill), [], 'the copy starts up to date');
    const before = extractContract(readSources(root.source));

    appendFileSync(path.join(root.source, 'config/helloApi.ts'), `
export async function pinMessageApi(channelId: string, messageId: string): Promise<any> {
  try {
    const response = await axios.post(
      \`\${HELLO_HOST_URL}/v2/pin-message/\${channelId}?source=widget\`,
      { message_id: messageId, user_data: getUserData() },
      { headers: { authorization: getAuthorization() } }
    );
    return response?.data?.data?.pinned;
  } catch (error: any) {
    errorToast(error?.message || "Failed to pin message");
    return null;
  }
}
`);
    writeFileSync(path.join(root.source, 'components/Hello/PinnedMessageBar.tsx'), 'export default function PinnedMessageBar() { return null; }\n');

    const contract = extractContract(readSources(root.source));
    const added = allCalls(contract).find((call) => call.function === 'pinMessageApi');
    assert.deepEqual(
        { method: added.method, base: added.base, path: added.path, query: added.query, body: added.body, read: added.responseFieldsRead },
        { method: 'POST', base: 'HELLO_HOST_URL', path: '/v2/pin-message/{channelId}', query: ['source'], body: ['message_id', 'user_data'], read: ['data.pinned'] }
    );
    assert.equal(added.onError, 'shows a toast, returns null');
    assert.ok(contract.inventory.components.some((entry) => entry.file === 'components/Hello/PinnedMessageBar.tsx' && entry.exports.includes('PinnedMessageBar')));
    assert.notEqual(contract.source.sourceHash, before.source.sourceHash);

    const stale = staleFiles(root.source, root.skill);
    assert.ok(stale.includes(`${GENERATED_DIR}/contract.json`) && stale.includes(`${GENERATED_DIR}/api-contract.md`));

    writeGeneratedFiles(root.source, root.skill);
    assert.deepEqual(staleFiles(root.source, root.skill), []);
    assert.match(readFileSync(path.join(root.skill, GENERATED_DIR, 'api-contract.md'), 'utf8'), /POST \{HELLO_HOST_URL\}\/v2\/pin-message\/\{channelId\}/);
});

test('a source edit that changes nothing the skill describes does not make the references stale', () => {
    const root = copyRepo();
    appendFileSync(path.join(root.source, 'components/Hello/callUI.tsx'), '\nconst unrelatedInternalValue = 42;\n');
    appendFileSync(path.join(root.source, 'utils/themeUtility.js'), '\n// a comment\n');
    assert.deepEqual(staleFiles(root.source, root.skill), []);
});

test('sync writes only inside references/generated', () => {
    const root = copyRepo();
    const skillFile = path.join(root.skill, 'SKILL.md');
    const original = readFileSync(skillFile, 'utf8');
    appendFileSync(path.join(root.source, 'utils/enums.ts'), '\nexport const NEW_EXPORTED_VALUE = 1;\n');
    const { written } = writeGeneratedFiles(root.source, root.skill);
    assert.ok(written.every((file) => file.startsWith(`${GENERATED_DIR}/`)));
    assert.equal(readFileSync(skillFile, 'utf8'), original);
});

test('a changed source shape fails loudly instead of producing a partial contract', () => {
    const root = copyRepo();
    const file = path.join(root.source, 'hooks/socketManager.js');
    writeFileSync(file, readFileSync(file, 'utf8').replace('const socketUrl =', 'const chatSocketAddress ='));
    assert.throws(() => extractContract(readSources(root.source)), (error) => error instanceof ExtractError && /socketUrl definition not found/.test(error.message));

    const second = copyRepo();
    rmSync(path.join(second.source, 'config/helloApi.ts'));
    assert.throws(() => extractContract(readSources(second.source)), /source file missing: config\/helloApi\.ts/);
});

test('the real skill passes validation', () => {
    assert.deepEqual(validateSkill(REPO_ROOT, { sourceRoot: SOURCE_ROOT }), []);
});

test('validation rejects invented APIs, hosts, options, methods and broken links', () => {
    const root = copyRepo();
    const reference = path.join(root.skill, 'references/integration-paths.md');
    appendFileSync(reference, [
        '',
        'Call `POST /v2/edit-message/` on https://api.example-chat.com to edit a message.',
        'Listen for `MESSAGE_EDITED` and read `references/missing-file.md`.',
        '',
    ].join('\n'));
    const template = path.join(root.skill, 'templates/hello-chat-client.js');
    writeFileSync(template, readFileSync(template, 'utf8')
        .replace("'/get-history/'", "'/v2/get-thread/'")
        .replace("socket.on('Typing', handleTyping);", "socket.on('Typing', handleTyping);\n        socket.on('Presence', () => {});\n        socket.emit('mark-seen', {});")
        .replace('const PAGE_SIZE = 30;', 'const PAGE_SIZE = 50;')
        .replace("team_id: teamId || null,", "team_id: teamId || null,\n                priority: 'high',"));
    writeFileSync(path.join(root.skill, 'templates/chat-window.html'), '<div class="chat"></div>\n');
    const problems = validateSkill(root.skill, { sourceRoot: root.source }).join('\n');
    assert.match(problems, /endpoint "POST \/v2\/edit-message\/" is not in contract\.json/);
    assert.match(problems, /host "api\.example-chat\.com"/);
    assert.match(problems, /"MESSAGE_EDITED" is not a message type/);
    assert.match(problems, /referenced path does not exist: references\/missing-file\.md/);
    assert.match(problems, /path "\/v2\/get-thread\/" is not in contract\.json/);
    assert.match(problems, /claims getHelloChatHistoryApi\(\) but does not request \/get-history\//);
    assert.match(problems, /socket listener "Presence" is not in contract\.json/);
    assert.match(problems, /socket emit "mark-seen" is not in contract\.json/);
    assert.match(problems, /history page size differs from the source/);
    assert.match(problems, /channelDetail keys differ from the source/);
    assert.match(problems, /chat-window\.html: UI files do not belong in this skill/);
});

test('a new API function in the widget fails validation until the client template handles or lists it', () => {
    const root = copyRepo();
    appendFileSync(path.join(root.source, 'config/helloApi.ts'), `
export async function pinMessageApi(channelId: string): Promise<any> {
  try {
    const response = await axios.post(\`\${HELLO_HOST_URL()}/v2/pin-message/\${channelId}\`, { user_data: getUserData() }, { headers: { authorization: getAuthorization() } });
    return response?.data;
  } catch (error: any) {
    return null;
  }
}
`);
    writeGeneratedFiles(root.source, root.skill);
    assert.deepEqual(validateSkill(root.skill, { sourceRoot: root.source }), [
        'templates/hello-chat-client.js: the widget now calls pinMessageApi(); implement it or list it in NOT_IMPLEMENTED_CALLS with the reason',
    ]);
});

test('region routing and the Hello flow details are extracted', () => {
    const contract = extractContract(readSources(SOURCE_ROOT));
    assert.equal(contract.source.branch, 'test');
    assert.equal(contract.region.helloHost.env, 'NEXT_PUBLIC_MSG91_HOST_URL');
    assert.deepEqual(contract.helloFlow.routingRegionFieldsRead, ['region_url', 'socket_url']);
    assert.ok(contract.helloFlow.send.channelDetailKeys.includes('channel_hex'));
    assert.ok(contract.helloFlow.socket.newPublish.messageFieldsRead.includes('client_sender_id'));
    assert.equal(contract.sockets[0].regionRouted, true);
    assert.ok(allCalls(contract).every((call) => call.file === 'config/helloApi.ts'), 'only Hello calls exist on this branch');
});

test('validation fails when generated files are stale or hand-edited', () => {
    const root = copyRepo();
    appendFileSync(path.join(root.skill, GENERATED_DIR, 'api-contract.md'), '\nhand edit\n');
    assert.match(validateSkill(root.skill, { sourceRoot: root.source }).join('\n'), /generated file is out of date: .*api-contract\.md/);
});
