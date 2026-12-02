#!/usr/bin/env node
// Records, inside the user's project, which version of this skill generated its chat integration.
// scripts/check-version.mjs reads it later.
//
//   node <skill>/scripts/write-marker.mjs --project <project root> --integration <path of the integration file> [--integration <another>]
//
// Writes <project root>/.msg91/chat-widget.json: the skill and widget type, the version, where the
// widget publishes its version metadata and release notes, and each integration file's path
// (relative to the project root) with a sha256 so a later update can tell whether it was edited
// by hand. It stores no widget token, widget id or other configuration.
//   --version-url <url>   for a widget on another environment: <origin of its chat-widget.js>/skill/version.json
// No dependencies.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION_URL = 'https://blacksea.msg91.com/skill/version.json';
const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const values = (flag) => process.argv.flatMap((arg, index) => (arg === flag && process.argv[index + 1] ? [process.argv[index + 1]] : []));

try {
    const projectRoot = path.resolve(values('--project')[0] || process.cwd());
    const integrationFiles = values('--integration');
    if (!integrationFiles.length) {
        throw new Error('pass --integration <path of the integration file in the project>');
    }
    const version = JSON.parse(readFileSync(path.join(skillRoot, 'version.json'), 'utf8'));
    const versionUrl = values('--version-url')[0] || VERSION_URL;
    if (!/^https:\/\/[^?#]+$/.test(versionUrl)) {
        throw new Error('--version-url must be an https URL without a query string');
    }
    const contract = JSON.parse(readFileSync(path.join(skillRoot, 'references/generated/contract.json'), 'utf8'));
    const marker = {
        skill: version.skill,
        widget: version.widget,
        version: version.version,
        generated: new Date().toISOString().slice(0, 10),
        contractHash: contract.source.sourceHash,
        versionUrl,
        releaseNotesUrl: version.release_notes_url,
        integration: integrationFiles.map((file) => {
            const absolute = path.resolve(projectRoot, file);
            if (!existsSync(absolute)) {
                throw new Error(`integration file not found: ${absolute}`);
            }
            return {
                path: path.relative(projectRoot, absolute).split(path.sep).join('/'),
                sha256: createHash('sha256').update(readFileSync(absolute)).digest('hex'),
            };
        }),
    };
    const target = path.join(projectRoot, '.msg91', 'chat-widget.json');
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(marker, null, 2)}\n`);
    console.log(`Wrote ${target} (skill ${marker.skill} ${marker.version}).`);
} catch (error) {
    console.error(`Could not write the marker: ${error.message}`);
    process.exit(1);
}
