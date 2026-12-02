#!/usr/bin/env node
// Tells whether a project's chat integration was generated with an older version of the
// Chat Widget Builder skill, what was released since, and which of those releases matter to it.
//
// This file is published with the chat widget, next to chat-widget.js, so any project can run it:
//   curl -fsSL https://blacksea.msg91.com/skill/check-version.mjs -o check-version.mjs
//   node check-version.mjs
//
//   node check-version.mjs                     reads .msg91/chat-widget.json in the current folder
//   node check-version.mjs --marker <path>     another marker file
//   node check-version.mjs --from 2.0.0        no marker: compare from this version
//   node check-version.mjs --url <url|file>    another version.json, e.g. a test environment:
//                                              <origin of its chat-widget.js>/skill/version.json
//   node check-version.mjs --json              machine-readable output
//
// Exit code: 0 up to date, 10 newer version available, 20 an update is required,
//            2 the check could not be done (no network, bad file). It never reports "up to date"
//            when it could not check.
//
// What it sends: one GET for version.json, with no query string, no cookies and no credentials.
// It reads only the marker file and the checksums of the files the marker lists. It never reads or
// sends a widget token. It changes nothing in the project.
// No dependencies. Needs Node 18 or newer for fetch.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const VERSION_URL = 'https://blacksea.msg91.com/skill/version.json';
const DEFAULT_MARKER = '.msg91/chat-widget.json';
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

function option(flag) {
    const index = process.argv.indexOf(flag);
    return index === -1 ? undefined : process.argv[index + 1];
}

function compare(a, b) {
    const pa = String(a).match(SEMVER);
    const pb = String(b).match(SEMVER);
    if (!pa || !pb) {
        throw new Error(`"${!pa ? a : b}" is not a version like 2.0.0`);
    }
    for (let i = 1; i <= 3; i += 1) {
        if (Number(pa[i]) !== Number(pb[i])) {
            return Number(pa[i]) > Number(pb[i]) ? 1 : -1;
        }
    }
    return 0;
}

async function loadVersionFile(source) {
    let text;
    if (/^https?:\/\//.test(source)) {
        const response = await fetch(source, { headers: { Accept: 'application/json' }, credentials: 'omit' });
        if (!response.ok) {
            throw new Error(`${source} answered HTTP ${response.status}`);
        }
        text = await response.text();
    } else {
        text = readFileSync(source, 'utf8');
    }
    const data = JSON.parse(text);
    if (!SEMVER.test(data?.version || '') || !Array.isArray(data.releases)) {
        throw new Error(`${source} is not a version.json of this skill`);
    }
    return data;
}

// Was the integration file changed by hand since it was generated?
function integrationState(marker, markerPath) {
    const projectRoot = path.resolve(path.dirname(markerPath), '..');
    return (marker.integration || []).map((entry) => {
        const file = path.resolve(projectRoot, entry.path);
        if (!existsSync(file)) {
            return { path: entry.path, state: 'missing' };
        }
        const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
        return { path: entry.path, state: sha256 === entry.sha256 ? 'unchanged' : 'modified' };
    });
}

async function main() {
    const json = process.argv.includes('--json');
    const result = { ok: false };
    try {
        const markerPath = path.resolve(option('--marker') || DEFAULT_MARKER);
        let from = option('--from');
        let marker = null;
        if (!from) {
            if (!existsSync(markerPath)) {
                throw new Error(`no marker file at ${markerPath}. Pass --from <version> if you know which version the integration was generated with`);
            }
            marker = JSON.parse(readFileSync(markerPath, 'utf8'));
            from = marker.version;
        }
        // The marker may name the version file of the environment the widget was generated for.
        const recorded = /^https:\/\//.test(marker?.versionUrl || '') ? marker.versionUrl : undefined;
        const published = await loadVersionFile(option('--url') || recorded || VERSION_URL);
        const newer = published.releases.filter((release) => compare(release.version, from) > 0);
        Object.assign(result, {
            ok: true,
            skill: published.skill,
            project_version: from,
            latest_version: published.version,
            up_to_date: newer.length === 0,
            newer_releases: newer,
            affecting_existing: newer.filter((release) => release.affects_existing).length,
            required: newer.filter((release) => release.update_required).length,
            release_notes_url: published.release_notes_url,
            integration: marker ? integrationState(marker, markerPath) : [],
            ahead_of_published: compare(from, published.version) > 0,
        });
    } catch (error) {
        result.error = error.message;
    }

    if (json) {
        console.log(JSON.stringify(result, null, 2));
    } else if (!result.ok) {
        console.log(`Could not check for a newer version: ${result.error}`);
        console.log('This does not mean the integration is up to date. Try again with network access.');
    } else if (result.ahead_of_published) {
        console.log(`This project says it was generated with ${result.project_version}, which is newer than the published ${result.latest_version}. Nothing to update.`);
    } else if (result.up_to_date) {
        console.log(`Up to date: generated with ${result.project_version}, the latest version of ${result.skill}.`);
    } else {
        const n = result.newer_releases.length;
        console.log(`A newer version is available: ${result.latest_version} (this project was generated with ${result.project_version}).`);
        console.log(`${n} release${n === 1 ? '' : 's'} since then; ${result.affecting_existing} affect${result.affecting_existing === 1 ? 's' : ''} widgets generated earlier; ${result.required} must be applied for the integration to keep working.`);
        result.newer_releases.forEach((release) => {
            const tag = release.update_required ? 'UPDATE REQUIRED' : release.affects_existing ? 'affects existing widgets' : 'no action needed';
            console.log(`\n${release.version} (${release.released}) [${tag}]\n  ${release.summary}`);
            release.changes.forEach((change) => console.log(`  - ${change}`));
            release.update_steps.forEach((step, index) => console.log(`  step ${index + 1}: ${step}`));
        });
        console.log(`\nRelease notes: ${result.release_notes_url}`);
        result.integration.forEach((entry) => {
            if (entry.state === 'modified') {
                console.log(`\nNote: ${entry.path} was changed by hand after it was generated. Do not overwrite it: compare it with the new version and ask before changing it.`);
            } else if (entry.state === 'missing') {
                console.log(`\nNote: ${entry.path} is recorded in the marker but is no longer in the project.`);
            }
        });
    }
    process.exitCode = !result.ok ? 2 : result.required > 0 ? 20 : result.up_to_date || result.ahead_of_published ? 0 : 10;
}

main();
