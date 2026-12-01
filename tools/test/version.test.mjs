// Tests for versioning: version.json and CHANGELOG.md, tools/release.mjs, scripts/check-version
// and scripts/write-marker. They run from this repository alone (no widget source, no network,
// except one check that a refused connection is reported as "could not check").

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { applyRelease, bumpVersion, compareVersions, diffContracts, draftEntryFromDiff, validateVersionFile } from '../release.mjs';
import { GENERATED_DIR, INSTRUCTIONS_URL, RELEASE_NOTES_URL, REPO_ROOT, SKILL_NAME, SKILL_URL, VERSION_URL, WIDGET } from '../sync/paths.mjs';

const temporary = [];
after(() => temporary.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const tempDir = (prefix) => {
    const dir = mkdtempSync(path.join(tmpdir(), prefix));
    temporary.push(dir);
    return dir;
};
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const clone = (value) => JSON.parse(JSON.stringify(value));

const version = readJson(path.join(REPO_ROOT, 'version.json'));
const changelog = readFileSync(path.join(REPO_ROOT, 'CHANGELOG.md'), 'utf8');
const contract = readJson(path.join(REPO_ROOT, GENERATED_DIR, 'contract.json'));

function skillCopy() {
    const dir = tempDir('chat-skill-release-');
    ['tools', 'scripts', 'version.json', 'CHANGELOG.md', 'references', 'package.json'].forEach((part) => cpSync(path.join(REPO_ROOT, part), path.join(dir, part), { recursive: true }));
    return dir;
}

function run(script, args, options = {}) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', ...options });
    return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

const checkScript = path.join(REPO_ROOT, 'scripts/check-version.mjs');
const markerScript = path.join(REPO_ROOT, 'scripts/write-marker.mjs');

// A published version.json three releases ahead of 2.0.0, for the check script.
function publishedFile() {
    const dir = tempDir('chat-skill-published-');
    const releases = [
        { version: '3.0.0', released: '2027-03-01', summary: 'Send request changed.', changes: ['Request changed: sendMessageToHelloApi()'], affects_existing: true, update_required: true, update_steps: ['Replace the integration file.'] },
        { version: '2.1.0', released: '2027-02-01', summary: 'New call.', changes: ['New API call: pinMessageApi()'], affects_existing: false, update_required: false, update_steps: [] },
        { version: '2.0.1', released: '2027-01-01', summary: 'Docs.', changes: ['Clearer wording.'], affects_existing: false, update_required: false, update_steps: [] },
        ...version.releases,
    ];
    const file = path.join(dir, 'version.json');
    writeFileSync(file, JSON.stringify({ ...version, version: '3.0.0', released: '2027-03-01', summary: 'Send request changed.', releases }));
    return file;
}

function project(markerVersion = version.version) {
    const dir = tempDir('chat-skill-project-');
    mkdirSync(path.join(dir, 'src/chat'), { recursive: true });
    cpSync(path.join(REPO_ROOT, 'templates/hello-chat-client.js'), path.join(dir, 'src/chat/hello-chat-client.js'));
    const made = run(markerScript, ['--project', dir, '--integration', 'src/chat/hello-chat-client.js']);
    assert.equal(made.code, 0, made.out);
    const markerPath = path.join(dir, '.msg91/chat-widget.json');
    if (markerVersion !== version.version) {
        writeFileSync(markerPath, JSON.stringify({ ...readJson(markerPath), version: markerVersion }));
    }
    return { dir, markerPath };
}

// ---------- version.json and CHANGELOG.md ----------

test('version.json has the shape the MSG91 panel reads and agrees with CHANGELOG.md', () => {
    assert.deepEqual(validateVersionFile(version, changelog), []);
    assert.deepEqual(Object.keys(version), ['skill', 'widget', 'version', 'released', 'summary', 'skill_url', 'instructions_url', 'release_notes_url', 'releases']);
    assert.deepEqual(
        [version.skill, version.widget, version.skill_url, version.instructions_url, version.release_notes_url],
        [SKILL_NAME, WIDGET, SKILL_URL, INSTRUCTIONS_URL, RELEASE_NOTES_URL]
    );
    version.releases.forEach((release) => {
        assert.deepEqual(Object.keys(release), ['version', 'released', 'summary', 'changes', 'affects_existing', 'update_required', 'update_steps']);
        release.changes.forEach((change) => assert.ok(changelog.includes(`- ${change}`), `CHANGELOG.md lacks: ${change}`));
    });
    assert.ok(readFileSync(checkScript, 'utf8').includes(VERSION_URL));
});

test('validateVersionFile reports each kind of inconsistency', () => {
    const problemsOf = (mutate, log = changelog) => {
        const copy = clone(version);
        mutate(copy);
        return validateVersionFile(copy, log).join('\n');
    };
    assert.match(problemsOf((v) => { v.version = '9.9.9'; }), /top-level "version" must equal releases\[0\]\.version/);
    assert.match(problemsOf((v) => { v.releases.reverse(); }), /newest first/);
    assert.match(problemsOf((v) => { delete v.releases[0].affects_existing; }), /releases\[0\]\."affects_existing" is missing/);
    assert.match(problemsOf((v) => { v.releases[0].update_required = true; v.releases[0].update_steps = []; }), /update_steps must say what to do/);
    assert.match(problemsOf((v) => { v.releases[0].update_required = true; v.releases[0].affects_existing = false; }), /affects_existing must be true/);
    assert.match(problemsOf((v) => { v.released = '1 Dec 2026'; }), /"released" is missing or has the wrong type/);
    assert.match(problemsOf(() => {}, changelog.replace(/^## 2\.0\.0 - .*$/m, '## 2.0.0')), /CHANGELOG\.md: its .* headings/);
});

test('version comparison and bumping', () => {
    assert.equal(compareVersions('2.0.10', '2.0.9'), 1);
    assert.equal(compareVersions('2.1.0', '10.0.0'), -1);
    assert.equal(compareVersions('2.0.0', '2.0.0'), 0);
    assert.throws(() => compareVersions('2.0', '2.0.0'), /not a version/);
    assert.deepEqual(['patch', 'minor', 'major'].map((bump) => bumpVersion('2.3.4', bump)), ['2.3.5', '2.4.0', '3.0.0']);
});

// ---------- relevant-change detection ----------

const draft = (after) => draftEntryFromDiff(diffContracts(contract, after), { currentVersion: '2.0.0', date: '2027-01-01', sourceHash: 'abc' });
const callIn = (c, name) => c.http.flatMap((group) => group.calls).find((call) => call.function === name);

test('no version when the contract is unchanged or only reference material changed', () => {
    assert.equal(draft(clone(contract)), null);
    const after = clone(contract);
    after.inventory.components.push({ file: 'components/New.tsx', exports: ['New'] });
    after.embedScripts[0].methods.push('newEmbedMethod()');
    after.envVars.push({ name: 'NEXT_PUBLIC_NEW', files: [] });
    assert.equal(draft(after), null, 'component inventory, embed script and env list do not affect a generated integration');
});

test('a change in response fields read is a patch that does not affect existing widgets', () => {
    const after = clone(contract);
    callIn(after, 'getAllChannels').responseFieldsRead.push('data.new_field');
    const entry = draft(after);
    assert.equal(entry.version, '2.0.1');
    assert.equal(entry.affects_existing, false);
    assert.equal(entry.update_required, false);
    assert.match(entry.changes[0], /Response fields read by getAllChannels\(\) changed; added: data\.new_field/);
});

test('a new call, socket event or setting is a minor release, optional for existing widgets', () => {
    const after = clone(contract);
    after.http[0].calls.push({ ...clone(callIn(contract, 'submitFeedback')), function: 'pinMessageApi', path: '/v2/pin-message/{channelId}' });
    after.sockets[0].listens.push('Presence');
    after.widgetInfoFields.push({ path: 'new_setting', readIn: [] });
    const entry = draft(after);
    assert.equal(entry.version, '2.1.0');
    assert.equal(entry.update_required, false);
    assert.ok(entry.changes.some((change) => change.startsWith('New API call: pinMessageApi()')));
    assert.ok(entry.changes.some((change) => change.includes('New socket event (listens): Presence')));
    assert.ok(entry.changes.some((change) => change.includes('New widget-info setting read by the widget: new_setting')));
    assert.match(entry.summary, /^DRAFT/);
});

test('a removed or changed request is a major release that existing widgets must apply', () => {
    const changed = clone(contract);
    callIn(changed, 'sendMessageToHelloApi').body.push('priority');
    const entry = draft(changed);
    assert.equal(entry.version, '3.0.0');
    assert.equal(entry.affects_existing, true);
    assert.equal(entry.update_required, true);
    assert.ok(entry.update_steps.length > 0);
    assert.match(entry.changes[0], /Request changed: sendMessageToHelloApi\(\)/);

    const removed = clone(contract);
    removed.http[0].calls = removed.http[0].calls.filter((call) => call.function !== 'getAgentTeamApi');
    removed.sockets[0].emits = removed.sockets[0].emits.filter((event) => event !== 'subscribe');
    removed.helloFlow.pageSize += 10;
    const second = draft(removed);
    assert.equal(second.update_required, true);
    assert.ok(second.changes.some((change) => change.startsWith('API call removed: getAgentTeamApi()')));
    assert.ok(second.changes.some((change) => change.includes('Socket event no longer used (emits): subscribe')));
    assert.ok(second.changes.some((change) => change.includes('Flow rule changed: helloFlow.pageSize')));
});

// ---------- writing a release ----------

test('applyRelease prepends the entry to version.json and CHANGELOG.md and keeps them consistent', () => {
    const dir = skillCopy();
    const entry = { version: '2.0.1', released: '2027-01-05', summary: 'Clearer errors.', changes: ['Send failures now carry the HTTP status.'], affects_existing: true, update_required: false, update_steps: ['Optional: replace the integration file.'] };
    const next = applyRelease(dir, entry);
    assert.equal(next.version, '2.0.1');
    const written = readJson(path.join(dir, 'version.json'));
    const log = readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8');
    assert.deepEqual(validateVersionFile(written, log), []);
    assert.deepEqual(written.releases.slice(1), version.releases, 'older releases are untouched');
    assert.ok(log.indexOf('## 2.0.1 - 2027-01-05') < log.indexOf('## 2.0.0 - '));
    assert.match(log, /Affects widgets generated earlier: yes\. Update required for them to keep working: no\./);
    assert.throws(() => applyRelease(dir, { ...entry, version: '2.0.0' }), /not higher than the current/);
});

test('release CLI: --from-sync writes nothing when nothing relevant changed, and a draft when it did', () => {
    const dir = skillCopy();
    const cli = path.join(dir, 'tools/release.mjs');
    const previous = path.join(dir, 'previous.json');
    const current = path.join(dir, GENERATED_DIR, 'contract.json');
    const before = readFileSync(path.join(dir, 'version.json'), 'utf8');

    const inventoryOnly = clone(contract);
    inventoryOnly.inventory.components = inventoryOnly.inventory.components.slice(1);
    writeFileSync(previous, JSON.stringify(inventoryOnly));
    const none = run(cli, ['--from-sync', '--previous', previous]);
    assert.equal(none.code, 0);
    assert.match(none.out, /^No release/);
    assert.equal(readFileSync(path.join(dir, 'version.json'), 'utf8'), before);

    const added = clone(contract);
    added.http[0].calls.push({ ...clone(callIn(contract, 'submitFeedback')), function: 'pinMessageApi', path: '/v2/pin-message/{channelId}' });
    writeFileSync(previous, JSON.stringify(contract));
    writeFileSync(current, JSON.stringify(added));
    const made = run(cli, ['--from-sync', '--previous', previous, '--date', '2027-02-02']);
    assert.equal(made.code, 0, made.out);
    assert.match(made.out, /Release 2\.1\.0 written .* as a DRAFT/);
    const written = readJson(path.join(dir, 'version.json'));
    assert.equal(written.version, '2.1.0');
    assert.equal(written.released, '2027-02-02');
    assert.deepEqual(validateVersionFile(written, readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8')), []);
});

test('release CLI: a manual release, and a refusal when arguments are missing', () => {
    const dir = skillCopy();
    const cli = path.join(dir, 'tools/release.mjs');
    const bad = run(cli, ['--bump', 'patch']);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /Release failed: use --from-sync, or --bump/);
    const ok = run(cli, ['--bump', 'minor', '--summary', 'Typing events.', '--change', 'Typing start and stop are exposed.', '--change', 'Docs updated.', '--update-required', '--step', 'Replace the integration file.', '--date', '2027-03-03']);
    assert.equal(ok.code, 0, ok.out);
    const release = readJson(path.join(dir, 'version.json')).releases[0];
    assert.deepEqual(release, { version: '2.1.0', released: '2027-03-03', summary: 'Typing events.', changes: ['Typing start and stop are exposed.', 'Docs updated.'], affects_existing: true, update_required: true, update_steps: ['Replace the integration file.'] });
});

// ---------- the marker and the check script ----------

test('write-marker records skill, version, date, contract hash and the integration file', () => {
    const { dir, markerPath } = project();
    const marker = readJson(markerPath);
    assert.deepEqual(Object.keys(marker), ['skill', 'widget', 'version', 'generated', 'contractHash', 'integration']);
    assert.deepEqual([marker.skill, marker.widget, marker.version, marker.contractHash], [SKILL_NAME, WIDGET, version.version, contract.source.sourceHash]);
    assert.match(marker.generated, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(marker.integration[0].path, 'src/chat/hello-chat-client.js');
    assert.match(marker.integration[0].sha256, /^[0-9a-f]{64}$/);
    const missing = run(markerScript, ['--project', dir, '--integration', 'src/nope.js']);
    assert.equal(missing.code, 1);
    assert.match(missing.out, /integration file not found/);
    assert.equal(run(markerScript, ['--project', dir]).code, 1);
});

test('check-version: up to date', () => {
    const { markerPath } = project();
    const result = run(checkScript, ['--marker', markerPath, '--url', path.join(REPO_ROOT, 'version.json')]);
    assert.equal(result.code, 0);
    assert.match(result.out, /^Up to date: generated with 2\.0\.0/);
});

test('check-version: an older marker lists the releases in between and says which matter', () => {
    const published = publishedFile();
    const { markerPath } = project();
    const result = run(checkScript, ['--marker', markerPath, '--url', published]);
    assert.equal(result.code, 20, 'a required release in between');
    assert.match(result.out, /A newer version is available: 3\.0\.0 \(this project was generated with 2\.0\.0\)/);
    assert.match(result.out, /3 releases since then; 1 affects widgets generated earlier; 1 must be applied/);
    assert.ok(result.out.indexOf('3.0.0 (2027-03-01) [UPDATE REQUIRED]') < result.out.indexOf('2.1.0 (2027-02-01) [no action needed]'), 'newest first');
    assert.match(result.out, /step 1: Replace the integration file\./);
    assert.ok(!result.out.includes('1.1.0 ('), 'older releases are not listed');
    assert.ok(!result.out.includes('changed by hand'));

    const optional = run(checkScript, ['--from', '2.1.0', '--url', published.replace('version.json', 'optional.json')]);
    assert.equal(optional.code, 2, 'a missing file is a failed check');
    const data = readJson(published);
    data.releases[0].update_required = false;
    writeFileSync(published.replace('version.json', 'optional.json'), JSON.stringify(data));
    assert.equal(run(checkScript, ['--from', '2.0.0', '--url', published.replace('version.json', 'optional.json')]).code, 10, 'newer, nothing required');
});

test('check-version: an integration file edited by hand is flagged so it is not overwritten', () => {
    const { dir, markerPath } = project();
    writeFileSync(path.join(dir, 'src/chat/hello-chat-client.js'), `${readFileSync(path.join(dir, 'src/chat/hello-chat-client.js'), 'utf8')}\n// my change\n`);
    const result = run(checkScript, ['--marker', markerPath, '--url', publishedFile()]);
    assert.match(result.out, /src\/chat\/hello-chat-client\.js was changed by hand after it was generated\. Do not overwrite it/);
    const asJson = JSON.parse(run(checkScript, ['--marker', markerPath, '--url', publishedFile(), '--json']).out);
    assert.deepEqual(asJson.integration, [{ path: 'src/chat/hello-chat-client.js', state: 'modified' }]);
    assert.deepEqual([asJson.project_version, asJson.latest_version, asJson.required, asJson.newer_releases.length], ['2.0.0', '3.0.0', 1, 3]);
});

test('check-version: a failed fetch, a missing marker and a broken file are "could not check", never "up to date"', () => {
    const { dir } = project();
    const refused = run(checkScript, ['--from', '2.0.0', '--url', 'http://127.0.0.1:9/version.json']);
    assert.equal(refused.code, 2);
    assert.match(refused.out, /Could not check for a newer version/);
    assert.match(refused.out, /This does not mean the integration is up to date/);
    assert.equal(run(checkScript, ['--marker', path.join(dir, 'nope.json')]).code, 2);
    const broken = path.join(dir, 'broken.json');
    writeFileSync(broken, '{"version": "x"}');
    assert.equal(run(checkScript, ['--from', '2.0.0', '--url', broken]).code, 2);
    assert.equal(run(checkScript, ['--from', 'two', '--url', path.join(REPO_ROOT, 'version.json')]).code, 2);
});

test('check-version.sh hands over to the Node script', () => {
    const result = spawnSync('sh', [path.join(REPO_ROOT, 'scripts/check-version.sh'), '--from', '1.1.0', '--url', path.join(REPO_ROOT, 'version.json')], { encoding: 'utf8' });
    assert.equal(result.status, 10);
    assert.match(result.stdout, /A newer version is available: 2\.0\.0/);
});

// ---------- the copy the widget deployment publishes ----------

test('publish-version: the copy in the widget source is written from version.json and drift is detected', async () => {
    const { compareDeployedCopy, writeDeployedCopy } = await import('../publish-version.mjs');
    const { SOURCE_VERSION_FILE } = await import('../sync/paths.mjs');
    const fs = await import('node:fs');
    const source = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'chat-source-'));
    try {
        fs.mkdirSync(path.join(source, 'config'));
        assert.equal(VERSION_URL, 'https://blacksea.msg91.com/skill/version.json', 'published by the widget deployment');
        assert.equal(compareDeployedCopy(REPO_ROOT, source), 'missing');
        const target = writeDeployedCopy(REPO_ROOT, source);
        assert.equal(path.relative(source, target).split(path.sep).join('/'), SOURCE_VERSION_FILE);
        const authored = fs.readFileSync(path.join(REPO_ROOT, 'version.json'), 'utf8');
        assert.equal(fs.readFileSync(target, 'utf8'), authored, 'byte-identical copy');
        assert.equal(compareDeployedCopy(REPO_ROOT, source), 'same');
        fs.writeFileSync(target, authored.replace('"2.0.0"', '"2.0.1"'));
        assert.equal(compareDeployedCopy(REPO_ROOT, source), 'different');
        const cli = (args) => spawnSync(process.execPath, [path.join(REPO_ROOT, 'tools/publish-version.mjs'), '--source', source, ...args], { encoding: 'utf8' });
        assert.equal(cli(['--check']).status, 1);
        assert.equal(cli([]).status, 0);
        assert.equal(cli(['--check']).status, 0);
    } finally {
        fs.rmSync(source, { recursive: true, force: true });
    }
});
