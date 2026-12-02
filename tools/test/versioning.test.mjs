// Tests for the parts of versioning this repository owns: the copies pulled from the widget
// source, the marker written into a user's project, and the bundled check script used with it.
// Release cutting and change detection are tested in the widget source (chat-widget).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import {
    CHECK_SCRIPT_URL, GENERATED_DIR, GENERATED_FILES, PUBLISHED_CONTRACT_URL, PULLED_FILES, RELEASE_NOTES_URL, REPO_ROOT, SOURCE_BRANCH,
    SOURCE_PUBLISHED_DIR, SOURCE_REPOSITORY, VERSION_URL, resolveSourceRoot,
} from '../sync/paths.mjs';
import { expectedFiles, pull, staleFiles } from '../sync/pull.mjs';
import { validateSkill } from '../validate.mjs';

const temps = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const tmp = (prefix) => {
    const dir = mkdtempSync(path.join(tmpdir(), prefix));
    temps.push(dir);
    return dir;
};
const read = (file) => readFileSync(path.join(REPO_ROOT, file), 'utf8');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const run = (script, args, cwd) => spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts', script), ...args], { cwd, encoding: 'utf8' });

const SOURCE_ROOT = resolveSourceRoot();
const needsSource = { skip: SOURCE_ROOT ? false : `needs a checkout of ${SOURCE_REPOSITORY}@${SOURCE_BRANCH} (CHAT_WIDGET_SOURCE)` };

// A stand-in for the widget source's public/skill/, built from this repository's own copies.
function fakeSource() {
    const dir = tmp('chat-source-');
    mkdirSync(path.join(dir, 'config'));
    mkdirSync(path.join(dir, SOURCE_PUBLISHED_DIR), { recursive: true });
    Object.entries(PULLED_FILES).forEach(([name, copy]) => writeFileSync(path.join(dir, SOURCE_PUBLISHED_DIR, name), read(copy)));
    return dir;
}
function copySkill() {
    const dir = tmp('chat-skill-');
    ['SKILL.md', 'README.md', 'CHANGELOG.md', 'LICENSE', 'version.json', 'references', 'templates', 'scripts', 'plugins', '.claude-plugin']
        .forEach((part) => cpSync(path.join(REPO_ROOT, part), path.join(dir, part), { recursive: true }));
    return dir;
}

// ---------- the published URLs ----------

test('canonical URLs are the ones the widget deployment serves', () => {
    assert.equal(VERSION_URL, 'https://blacksea.msg91.com/skill/version.json');
    assert.equal(RELEASE_NOTES_URL, 'https://blacksea.msg91.com/skill/CHANGELOG.md');
    assert.equal(CHECK_SCRIPT_URL, 'https://blacksea.msg91.com/skill/check-version.mjs');
    assert.equal(PUBLISHED_CONTRACT_URL, 'https://blacksea.msg91.com/skill/contract.json');
    const version = readJson(path.join(REPO_ROOT, 'version.json'));
    assert.equal(version.release_notes_url, RELEASE_NOTES_URL);
    assert.equal(version.skill, 'chat-widget-builder');
    assert.equal(version.widget, 'chat');
    const skill = read('SKILL.md');
    [VERSION_URL, RELEASE_NOTES_URL, CHECK_SCRIPT_URL, PUBLISHED_CONTRACT_URL].forEach((url) => assert.ok(skill.includes(url), `SKILL.md names ${url}`));
});

// ---------- copies pulled from the widget source ----------

test('pull copies the published files byte for byte and renders the markdown; nothing else is written', () => {
    const source = fakeSource();
    const skill = copySkill();
    assert.deepEqual(staleFiles(source, skill), []);
    assert.deepEqual(pull(source, skill), [], 'already in step: nothing written');

    const sourceVersion = path.join(source, SOURCE_PUBLISHED_DIR, 'version.json');
    const doc = readJson(sourceVersion);
    const next = { ...doc.releases[0], version: '2.1.0', released: '2027-01-10', summary: 'New call.' };
    writeFileSync(sourceVersion, `${JSON.stringify({ ...doc, version: '2.1.0', released: '2027-01-10', summary: 'New call.', releases: [next, ...doc.releases] }, null, 2)}\n`);
    const sourceContract = path.join(source, SOURCE_PUBLISHED_DIR, 'contract.json');
    const contract = readJson(sourceContract);
    contract.http[0].calls.push({ ...contract.http[0].calls[0], function: 'pinMessage', path: '/v2/pin/' });
    writeFileSync(sourceContract, `${JSON.stringify(contract, null, 2)}\n`);

    assert.deepEqual(staleFiles(source, skill).sort(), [`${GENERATED_DIR}/api-contract.md`, `${GENERATED_DIR}/contract.json`, 'version.json'].sort());
    const written = pull(source, skill);
    assert.deepEqual(written.sort(), [`${GENERATED_DIR}/api-contract.md`, `${GENERATED_DIR}/contract.json`, 'version.json'].sort());
    assert.equal(readFileSync(path.join(skill, 'version.json'), 'utf8'), readFileSync(sourceVersion, 'utf8'));
    assert.ok(readFileSync(path.join(skill, GENERATED_DIR, 'api-contract.md'), 'utf8').includes('/v2/pin/'));
    assert.equal(readFileSync(path.join(skill, 'SKILL.md'), 'utf8'), read('SKILL.md'), 'hand-written files untouched');
    assert.equal(readFileSync(path.join(skill, 'templates/hello-chat-client.js'), 'utf8'), read('templates/hello-chat-client.js'));
    assert.deepEqual(staleFiles(source, skill), []);

    // The integration file does not implement the new call yet: validation says so.
    assert.ok(validateSkill(skill, { sourceRoot: source }).some((problem) => problem.includes('pinMessage')));
});

test('a copy edited by hand in this repository is reported', () => {
    const source = fakeSource();
    const skill = copySkill();
    writeFileSync(path.join(skill, 'version.json'), read('version.json').replace('"2.0.0"', '"2.0.1"'));
    assert.deepEqual(staleFiles(source, skill), ['version.json']);
    assert.ok(validateSkill(skill, { sourceRoot: source }).some((problem) => problem.includes('version.json differs from what the widget source publishes')));
});

test('pull fails loudly when the source does not publish a file', () => {
    const source = fakeSource();
    rmSync(path.join(source, SOURCE_PUBLISHED_DIR, 'contract.json'));
    assert.throws(() => expectedFiles(source), /does not publish public\/skill\/contract\.json/);
});

test('the generated folder holds exactly the copies and rendered files, and the skill validates', () => {
    assert.deepEqual(GENERATED_FILES, ['contract.json', 'api-contract.md', 'embed-and-events.md']);
    assert.deepEqual(validateSkill(REPO_ROOT), []);
});

test('this repository is in step with the real widget source', needsSource, () => {
    assert.deepEqual(staleFiles(SOURCE_ROOT, REPO_ROOT), []);
    assert.deepEqual(validateSkill(REPO_ROOT, { sourceRoot: SOURCE_ROOT }), []);
    assert.equal(read('scripts/check-version.mjs'), readFileSync(path.join(SOURCE_ROOT, SOURCE_PUBLISHED_DIR, 'check-version.mjs'), 'utf8'));
});

// ---------- the marker and the check, as a user's project sees them ----------

function project() {
    const dir = tmp('chat-project-');
    mkdirSync(path.join(dir, 'src/lib'), { recursive: true });
    cpSync(path.join(REPO_ROOT, 'templates/hello-chat-client.js'), path.join(dir, 'src/lib/hello-chat-client.js'));
    writeFileSync(path.join(dir, '.env'), 'WIDGET_TOKEN=secret-widget-token\n');
    return dir;
}
function published(dir, releases) {
    const doc = { ...readJson(path.join(REPO_ROOT, 'version.json')), version: releases[0].version, released: releases[0].released, summary: releases[0].summary, releases };
    const file = path.join(dir, 'published.json');
    writeFileSync(file, JSON.stringify(doc));
    return file;
}
const release = (number, flags = {}) => ({
    version: number, released: '2027-01-10', summary: `Release ${number}`, changes: [`Change in ${number}`],
    affects_existing: false, update_required: false, update_steps: [], ...flags,
});

test('write-marker records widget type, skill version and the canonical URLs, and nothing sensitive', () => {
    const dir = project();
    const result = run('write-marker.mjs', ['--project', dir, '--integration', 'src/lib/hello-chat-client.js']);
    assert.equal(result.status, 0, result.stderr);
    const marker = readJson(path.join(dir, '.msg91/chat-widget.json'));
    const version = readJson(path.join(REPO_ROOT, 'version.json'));
    assert.deepEqual(Object.keys(marker), ['skill', 'widget', 'version', 'generated', 'contractHash', 'versionUrl', 'releaseNotesUrl', 'integration']);
    assert.equal(marker.skill, 'chat-widget-builder');
    assert.equal(marker.widget, 'chat');
    assert.equal(marker.version, version.version);
    assert.equal(marker.versionUrl, VERSION_URL);
    assert.equal(marker.releaseNotesUrl, RELEASE_NOTES_URL);
    assert.equal(marker.integration[0].path, 'src/lib/hello-chat-client.js');
    assert.match(marker.integration[0].sha256, /^[0-9a-f]{64}$/);
    assert.doesNotMatch(JSON.stringify(marker), /secret-widget-token|widgetToken|authorization/i);

    assert.equal(run('write-marker.mjs', ['--project', dir, '--integration', 'src/lib/hello-chat-client.js', '--version-url', 'https://test.example/skill/version.json']).status, 0);
    assert.equal(readJson(path.join(dir, '.msg91/chat-widget.json')).versionUrl, 'https://test.example/skill/version.json');
    assert.notEqual(run('write-marker.mjs', ['--project', dir, '--integration', 'src/lib/hello-chat-client.js', '--version-url', 'https://x.example/v.json?token=abc']).status, 0, 'no query string in the version URL');
    assert.notEqual(run('write-marker.mjs', ['--project', dir]).status, 0);
    assert.notEqual(run('write-marker.mjs', ['--project', dir, '--integration', 'missing.js']).status, 0);
});

test('a project generated earlier detects a newer version, sees the migration steps, and a hand-edited integration file is protected', () => {
    const dir = project();
    assert.equal(run('write-marker.mjs', ['--project', dir, '--integration', 'src/lib/hello-chat-client.js']).status, 0);
    const current = readJson(path.join(REPO_ROOT, 'version.json')).version;

    const same = run('check-version.mjs', ['--url', published(dir, [release(current)])], dir);
    assert.equal(same.status, 0);
    assert.match(same.stdout, /Up to date/);

    const newer = published(dir, [
        release('3.0.0', { affects_existing: true, update_required: true, update_steps: ['Install the latest skill.', 'Replace the integration file.'] }),
        release(current),
    ]);
    const behind = run('check-version.mjs', ['--url', newer], dir);
    assert.equal(behind.status, 20);
    assert.match(behind.stdout, /A newer version is available: 3\.0\.0/);
    assert.match(behind.stdout, /\[UPDATE REQUIRED\]/);
    assert.match(behind.stdout, /step 2: Replace the integration file\./);
    assert.ok(behind.stdout.includes(`Release notes: ${RELEASE_NOTES_URL}`));
    assert.doesNotMatch(behind.stdout, /was changed by hand/);

    writeFileSync(path.join(dir, 'src/lib/hello-chat-client.js'), '\n// my retry tweak\n', { flag: 'a' });
    const edited = run('check-version.mjs', ['--url', newer], dir);
    assert.match(edited.stdout, /src\/lib\/hello-chat-client\.js was changed by hand after it was generated\. Do not overwrite it/);

    const offline = run('check-version.mjs', ['--url', path.join(dir, 'nope.json')], dir);
    assert.equal(offline.status, 2);
    assert.doesNotMatch(offline.stdout, /Up to date/);
});
