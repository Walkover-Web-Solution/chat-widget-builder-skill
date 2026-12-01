#!/usr/bin/env node
// Regenerates the generated reference files of the skill from a checkout of the widget source.
//   node tools/sync/generate.mjs --source <chat-widget checkout>          write the files
//   node tools/sync/generate.mjs --source <chat-widget checkout> --check  exit 1 if a file is out of date
// CHAT_WIDGET_SOURCE can be used instead of --source.
// Only files in references/generated/ are ever written. Hand-written skill files are never touched.

import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { extractContract, readSources } from './extract.mjs';
import { GENERATED_DIR, GENERATED_FILES, REPO_ROOT, SOURCE_BRANCH, SOURCE_REPOSITORY, resolveSourceRoot } from './paths.mjs';
import { renderApiContract, renderComponentInventory, renderContractJson, renderEmbedAndEvents } from './render.mjs';

export function buildGeneratedFiles(sourceRoot) {
    const contract = extractContract(readSources(sourceRoot));
    const files = {
        'contract.json': renderContractJson(contract),
        'api-contract.md': renderApiContract(contract),
        'embed-and-events.md': renderEmbedAndEvents(contract),
        'component-inventory.md': renderComponentInventory(contract),
    };
    if (Object.keys(files).sort().join() !== [...GENERATED_FILES].sort().join()) {
        throw new Error('generate.mjs and GENERATED_FILES in paths.mjs disagree');
    }
    return { contract, files };
}

export function staleFiles(sourceRoot, skillRoot = REPO_ROOT) {
    const { files } = buildGeneratedFiles(sourceRoot);
    return Object.entries(files)
        .filter(([name, content]) => {
            const target = path.join(skillRoot, GENERATED_DIR, name);
            return !existsSync(target) || readFileSync(target, 'utf8') !== content;
        })
        .map(([name]) => `${GENERATED_DIR}/${name}`);
}

export function writeGeneratedFiles(sourceRoot, skillRoot = REPO_ROOT) {
    const { contract, files } = buildGeneratedFiles(sourceRoot);
    mkdirSync(path.join(skillRoot, GENERATED_DIR), { recursive: true });
    Object.entries(files).forEach(([name, content]) => writeFileSync(path.join(skillRoot, GENERATED_DIR, name), content));
    return { contract, written: Object.keys(files).map((name) => `${GENERATED_DIR}/${name}`) };
}

function main() {
    try {
        const sourceRoot = resolveSourceRoot();
        if (!sourceRoot) {
            throw new Error(`no source checkout given. Pass --source <dir> (a checkout of ${SOURCE_REPOSITORY}, branch ${SOURCE_BRANCH}) or set CHAT_WIDGET_SOURCE`);
        }
        if (process.argv.includes('--check')) {
            const stale = staleFiles(sourceRoot);
            if (stale.length) {
                console.error('Generated skill references are out of date with the source:');
                stale.forEach((file) => console.error(`  - ${file}`));
                console.error('Run "npm run skill:sync -- --source <dir>" and commit the result.');
                process.exit(1);
            }
            console.log('Generated skill references are up to date.');
            return;
        }
        const { contract, written } = writeGeneratedFiles(sourceRoot);
        written.forEach((file) => console.log(`wrote ${file}`));
        console.log(`sourceHash ${contract.source.sourceHash}`);
    } catch (error) {
        console.error(`Skill sync failed: ${error.message}`);
        process.exit(1);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
    main();
}
