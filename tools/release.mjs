#!/usr/bin/env node
// Cuts a version of the skill: one new entry at the top of version.json and CHANGELOG.md.
//
//   After a sync changed references/generated/ (used by .github/workflows/sync.yml):
//     node tools/release.mjs --from-sync [--previous <old contract.json>] [--date YYYY-MM-DD]
//   It compares the old and new contract. If nothing that affects a generated integration changed,
//   it writes nothing and says so. Otherwise it picks the bump and writes a DRAFT entry that a
//   person reviews in the pull request.
//
//   For a hand-written change (instructions, client template, scripts):
//     node tools/release.mjs --bump <patch|minor|major> --summary "..." --change "..." [--change "..."]
//         [--affects-existing] [--update-required] [--step "..."] [--date YYYY-MM-DD]
//
// No dependencies.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GENERATED_DIR, REPO_ROOT } from './sync/paths.mjs';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function compareVersions(a, b) {
    const pa = a.match(SEMVER);
    const pb = b.match(SEMVER);
    if (!pa || !pb) {
        throw new Error(`not a version: ${!pa ? a : b}`);
    }
    for (let i = 1; i <= 3; i += 1) {
        if (Number(pa[i]) !== Number(pb[i])) {
            return Number(pa[i]) > Number(pb[i]) ? 1 : -1;
        }
    }
    return 0;
}

export function bumpVersion(version, bump) {
    const [, major, minor, patch] = version.match(SEMVER).map(Number);
    if (bump === 'major') return `${major + 1}.0.0`;
    if (bump === 'minor') return `${major}.${minor + 1}.0`;
    if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
    throw new Error(`unknown bump "${bump}" (use patch, minor or major)`);
}

// The shape the MSG91 panel reads. Returns a list of problems (empty when valid).
export function validateVersionFile(version, changelog) {
    const problems = [];
    const need = (object, key, check, label) => {
        if (!check(object?.[key])) {
            problems.push(`version.json: ${label}"${key}" is missing or has the wrong type`);
        }
    };
    const isString = (value) => typeof value === 'string' && value.length > 0;
    const isStrings = (value) => Array.isArray(value) && value.every(isString);
    ['skill', 'widget', 'summary', 'skill_url', 'instructions_url', 'release_notes_url'].forEach((key) => need(version, key, isString, ''));
    need(version, 'version', (value) => SEMVER.test(value || ''), '');
    need(version, 'released', (value) => DATE.test(value || ''), '');
    if (!Array.isArray(version?.releases) || !version.releases.length) {
        problems.push('version.json: "releases" must be a non-empty array');
        return problems;
    }
    version.releases.forEach((release, index) => {
        const label = `releases[${index}].`;
        need(release, 'version', (value) => SEMVER.test(value || ''), label);
        need(release, 'released', (value) => DATE.test(value || ''), label);
        need(release, 'summary', isString, label);
        need(release, 'changes', (value) => isStrings(value) && value.length > 0, label);
        need(release, 'affects_existing', (value) => typeof value === 'boolean', label);
        need(release, 'update_required', (value) => typeof value === 'boolean', label);
        need(release, 'update_steps', isStrings, label);
        if (release.update_required && !release.affects_existing) {
            problems.push(`version.json: ${label}update_required is true, so affects_existing must be true`);
        }
        if (release.update_required && !release.update_steps?.length) {
            problems.push(`version.json: ${label}update_required is true, so update_steps must say what to do`);
        }
    });
    if (problems.length) {
        return problems;
    }
    for (let i = 1; i < version.releases.length; i += 1) {
        if (compareVersions(version.releases[i - 1].version, version.releases[i].version) <= 0) {
            problems.push('version.json: releases must be newest first, each version higher than the next');
        }
    }
    const latest = version.releases[0];
    ['version', 'released', 'summary'].forEach((key) => {
        if (version[key] !== latest[key]) {
            problems.push(`version.json: top-level "${key}" must equal releases[0].${key}`);
        }
    });
    if (typeof changelog === 'string') {
        const headings = [...changelog.matchAll(/^## (\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})/gm)].map((m) => `${m[1]} ${m[2]}`);
        const expected = version.releases.map((release) => `${release.version} ${release.released}`);
        if (headings.join('|') !== expected.join('|')) {
            problems.push(`CHANGELOG.md: its "## <version> - <date>" headings (${headings.join(', ') || 'none'}) must match version.json releases in the same order (${expected.join(', ')})`);
        }
    }
    return problems;
}

// ---- What changed between two generated contracts ----

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const allCalls = (contract) => contract.http.flatMap((group) => group.calls);
const requestOf = (call) => ({ method: call.method, base: call.base, path: call.path, query: call.query, headers: call.headers, body: call.body });

function listDiff(before = [], after = []) {
    return { added: after.filter((item) => !before.includes(item)), removed: before.filter((item) => !after.includes(item)) };
}

// Returns three groups:
//   breaking   a request, socket event or flow rule the integration uses was removed or changed
//   additions  something new the integration can use (existing integrations keep working)
//   responses  only what is read from responses or settings changed
// Everything else in the contract (component inventory, embed script, env list) does not affect
// a generated integration and produces no release.
export function diffContracts(before, after) {
    const breaking = [];
    const additions = [];
    const responses = [];
    const oldCalls = new Map(allCalls(before).map((call) => [call.function, call]));
    const newCalls = new Map(allCalls(after).map((call) => [call.function, call]));
    oldCalls.forEach((call, name) => {
        const now = newCalls.get(name);
        if (!now) {
            breaking.push(`API call removed: ${name}() (${call.method} ${call.path})`);
        } else if (!sameJson(requestOf(call), requestOf(now))) {
            breaking.push(`Request changed: ${name}() (was ${call.method} ${call.path}, now ${now.method} ${now.path}; compare query, headers and body in api-contract.md)`);
        } else if (!sameJson(call.responseFieldsRead, now.responseFieldsRead)) {
            const d = listDiff(call.responseFieldsRead, now.responseFieldsRead);
            responses.push(`Response fields read by ${name}() changed${d.added.length ? `; added: ${d.added.join(', ')}` : ''}${d.removed.length ? `; no longer read: ${d.removed.join(', ')}` : ''}`);
        }
    });
    newCalls.forEach((call, name) => {
        if (!oldCalls.has(name)) {
            additions.push(`New API call: ${name}() (${call.method} ${call.path})`);
        }
    });

    before.sockets.forEach((socket, index) => {
        const now = after.sockets[index];
        if (!now || socket.file !== now.file) {
            breaking.push(`Socket changed or removed: ${socket.file}`);
            return;
        }
        if (socket.connectOptions !== now.connectOptions || socket.urlEnv !== now.urlEnv || socket.regionRouted !== now.regionRouted) {
            breaking.push(`Socket connection changed: ${socket.file}`);
        }
        ['emits', 'listens'].forEach((key) => {
            const d = listDiff(socket[key], now[key]);
            d.removed.forEach((event) => breaking.push(`Socket event no longer used (${key}): ${event}`));
            d.added.forEach((event) => additions.push(`New socket event (${key}): ${event}`));
        });
    });
    after.sockets.slice(before.sockets.length).forEach((socket) => additions.push(`New socket: ${socket.file}`));

    ['events', 'messageTypes'].forEach((key) => {
        const d = listDiff(before.socketMessages[key], after.socketMessages[key]);
        d.removed.forEach((item) => breaking.push(`Incoming socket ${key === 'events' ? 'event' : 'message type'} no longer handled: ${item}`));
        d.added.forEach((item) => additions.push(`New incoming socket ${key === 'events' ? 'event' : 'message type'}: ${item}`));
    });

    if (!sameJson(before.helloFlow, after.helloFlow)) {
        Object.keys({ ...before.helloFlow, ...after.helloFlow }).forEach((key) => {
            if (!sameJson(before.helloFlow[key], after.helloFlow[key])) {
                breaking.push(`Flow rule changed: helloFlow.${key} (see "Hello flow details" in api-contract.md)`);
            }
        });
    }
    if (!sameJson(before.region, after.region)) {
        breaking.push('Region routing changed (see "Region routing" in api-contract.md)');
    }

    const fields = listDiff(before.widgetInfoFields.map((field) => field.path), after.widgetInfoFields.map((field) => field.path));
    fields.added.forEach((field) => additions.push(`New widget-info setting read by the widget: ${field}`));
    fields.removed.forEach((field) => responses.push(`widget-info setting no longer read by the widget: ${field}`));

    return { breaking, additions, responses };
}

export function draftEntryFromDiff(diff, { currentVersion, date, sourceHash }) {
    const { breaking, additions, responses } = diff;
    if (!breaking.length && !additions.length && !responses.length) {
        return null;
    }
    const bump = breaking.length ? 'major' : additions.length ? 'minor' : 'patch';
    const summary = breaking.length
        ? 'DRAFT: the widget changed or removed something the integration layer uses'
        : additions.length
            ? 'DRAFT: the widget gained API calls, events or settings'
            : 'DRAFT: response fields or settings read by the widget changed';
    const steps = [];
    if (breaking.length) {
        steps.push('Update the skill, then ask your assistant to run the version check and replace the integration file (templates/hello-chat-client.js) in your project with the new one. Your own UI and wrapper code are not touched.');
        steps.push('If you edited the integration file yourself, the assistant shows the differences first and asks before changing it.');
    } else if (additions.length) {
        steps.push('Optional: update the integration file to use the new calls, events or settings. Existing integrations keep working without it.');
    }
    return {
        version: bumpVersion(currentVersion, bump),
        released: date,
        summary,
        changes: [...breaking, ...additions, ...responses, `Generated from the widget source, contract ${sourceHash}.`],
        affects_existing: breaking.length > 0,
        update_required: breaking.length > 0,
        update_steps: steps,
    };
}

// ---- Writing ----

function changelogSection(entry) {
    const lines = [`## ${entry.version} - ${entry.released}`, '', entry.summary, ''];
    entry.changes.forEach((change) => lines.push(`- ${change}`));
    lines.push(
        '',
        `Affects widgets generated earlier: ${entry.affects_existing ? 'yes' : 'no'}. Update required for them to keep working: ${entry.update_required ? 'yes' : 'no'}.`
    );
    if (entry.update_steps.length) {
        lines.push('', 'To update:', '');
        entry.update_steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
    }
    return `${lines.join('\n')}\n`;
}

export function applyRelease(skillRoot, entry) {
    const versionPath = path.join(skillRoot, 'version.json');
    const changelogPath = path.join(skillRoot, 'CHANGELOG.md');
    const version = JSON.parse(readFileSync(versionPath, 'utf8'));
    if (compareVersions(entry.version, version.version) <= 0) {
        throw new Error(`new version ${entry.version} is not higher than the current ${version.version}`);
    }
    const next = { ...version, version: entry.version, released: entry.released, summary: entry.summary, releases: [entry, ...version.releases] };
    const changelog = readFileSync(changelogPath, 'utf8');
    const firstSection = changelog.search(/^## \d+\.\d+\.\d+ - /m);
    if (firstSection === -1) {
        throw new Error('CHANGELOG.md has no "## <version> - <date>" section to insert before');
    }
    const nextChangelog = `${changelog.slice(0, firstSection)}${changelogSection(entry)}\n${changelog.slice(firstSection)}`;
    const problems = validateVersionFile(next, nextChangelog);
    if (problems.length) {
        throw new Error(problems.join('; '));
    }
    writeFileSync(versionPath, `${JSON.stringify(next, null, 2)}\n`);
    writeFileSync(changelogPath, nextChangelog);
    return next;
}

function values(argv, flag) {
    return argv.flatMap((arg, index) => (arg === flag && argv[index + 1] !== undefined ? [argv[index + 1]] : []));
}

function main() {
    const argv = process.argv.slice(2);
    const date = values(argv, '--date')[0] || new Date().toISOString().slice(0, 10);
    try {
        const current = JSON.parse(readFileSync(path.join(REPO_ROOT, 'version.json'), 'utf8'));
        let entry;
        if (argv.includes('--from-sync')) {
            const previousFile = values(argv, '--previous')[0];
            const before = JSON.parse(previousFile
                ? readFileSync(previousFile, 'utf8')
                : execFileSync('git', ['show', `HEAD:${GENERATED_DIR}/contract.json`], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
            const after = JSON.parse(readFileSync(path.join(REPO_ROOT, GENERATED_DIR, 'contract.json'), 'utf8'));
            entry = draftEntryFromDiff(diffContracts(before, after), { currentVersion: current.version, date, sourceHash: after.source.sourceHash });
            if (!entry) {
                console.log('No release: nothing that affects a generated integration changed in the contract.');
                return;
            }
        } else {
            const bump = values(argv, '--bump')[0];
            const summary = values(argv, '--summary')[0];
            const changes = values(argv, '--change');
            if (!bump || !summary || !changes.length) {
                throw new Error('use --from-sync, or --bump <patch|minor|major> --summary "..." --change "..."');
            }
            entry = {
                version: bumpVersion(current.version, bump),
                released: date,
                summary,
                changes,
                affects_existing: argv.includes('--affects-existing') || argv.includes('--update-required'),
                update_required: argv.includes('--update-required'),
                update_steps: values(argv, '--step'),
            };
        }
        applyRelease(REPO_ROOT, entry);
        console.log(`Release ${entry.version} written to version.json and CHANGELOG.md${entry.summary.startsWith('DRAFT') ? ' as a DRAFT: edit the summary and changes before merging' : ''}.`);
    } catch (error) {
        console.error(`Release failed: ${error.message}`);
        process.exit(1);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
    main();
}
