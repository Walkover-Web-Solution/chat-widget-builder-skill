#!/usr/bin/env node
// Records, inside the user's project, which version of this skill generated its chat integration.
// scripts/check-version.mjs reads it later.
//
//   node <skill>/scripts/write-marker.mjs --project <project root> --integration <path of the integration file> [--integration <another>]
//
// Writes <project root>/.msg91/chat-widget.json. Integration paths are stored relative to the
// project root, with a sha256 so a later update can tell whether the file was edited by hand.
// No dependencies.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const values = (flag) => process.argv.flatMap((arg, index) => (arg === flag && process.argv[index + 1] ? [process.argv[index + 1]] : []));

try {
    const projectRoot = path.resolve(values('--project')[0] || process.cwd());
    const integrationFiles = values('--integration');
    if (!integrationFiles.length) {
        throw new Error('pass --integration <path of the integration file in the project>');
    }
    const version = JSON.parse(readFileSync(path.join(skillRoot, 'version.json'), 'utf8'));
    const contract = JSON.parse(readFileSync(path.join(skillRoot, 'references/generated/contract.json'), 'utf8'));
    const marker = {
        skill: version.skill,
        widget: version.widget,
        version: version.version,
        generated: new Date().toISOString().slice(0, 10),
        contractHash: contract.source.sourceHash,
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
