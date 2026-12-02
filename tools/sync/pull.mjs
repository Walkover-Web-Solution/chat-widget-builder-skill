#!/usr/bin/env node
// Brings this repository in step with what the widget source publishes.
//   node tools/sync/pull.mjs --source <chat-widget checkout>          copy and render
//   node tools/sync/pull.mjs --source <chat-widget checkout> --check  exit 1 if anything differs
// CHAT_WIDGET_SOURCE can be used instead of --source.
//
// version.json, CHANGELOG.md, references/generated/contract.json and scripts/check-version.mjs
// are copied byte for byte from the source's public/skill/ folder, where they are authored and
// from where the widget deployment serves them. The markdown in references/generated/ is
// rendered from the contract. Nothing else in this repository is written.

import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GENERATED_DIR, PULLED_FILES, REPO_ROOT, SOURCE_BRANCH, SOURCE_PUBLISHED_DIR, SOURCE_REPOSITORY, resolveSourceRoot } from './paths.mjs';
import { renderApiContract, renderEmbedAndEvents } from './render.mjs';

// path in this repository -> content it must have
export function expectedFiles(sourceRoot) {
    const files = {};
    Object.entries(PULLED_FILES).forEach(([name, target]) => {
        const source = path.join(sourceRoot, SOURCE_PUBLISHED_DIR, name);
        if (!existsSync(source)) {
            throw new Error(`the widget source does not publish ${SOURCE_PUBLISHED_DIR}/${name}`);
        }
        files[target] = readFileSync(source, 'utf8');
    });
    const contract = JSON.parse(files[`${GENERATED_DIR}/contract.json`]);
    files[`${GENERATED_DIR}/api-contract.md`] = renderApiContract(contract);
    files[`${GENERATED_DIR}/embed-and-events.md`] = renderEmbedAndEvents(contract);
    return files;
}

export function staleFiles(sourceRoot, skillRoot = REPO_ROOT) {
    return Object.entries(expectedFiles(sourceRoot))
        .filter(([target, content]) => {
            const file = path.join(skillRoot, target);
            return !existsSync(file) || readFileSync(file, 'utf8') !== content;
        })
        .map(([target]) => target);
}

export function pull(sourceRoot, skillRoot = REPO_ROOT) {
    const written = [];
    Object.entries(expectedFiles(sourceRoot)).forEach(([target, content]) => {
        const file = path.join(skillRoot, target);
        if (!existsSync(file) || readFileSync(file, 'utf8') !== content) {
            mkdirSync(path.dirname(file), { recursive: true });
            writeFileSync(file, content);
            written.push(target);
        }
    });
    return written;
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
                console.error('These files differ from what the widget source publishes:');
                stale.forEach((file) => console.error(`  - ${file}`));
                console.error('Run "npm run skill:sync -- --source <dir>" and commit the result. Do not edit them here.');
                process.exit(1);
            }
            console.log('In step with the widget source.');
            return;
        }
        const written = pull(sourceRoot);
        written.forEach((file) => console.log(`wrote ${file}`));
        console.log(written.length ? `${written.length} file${written.length === 1 ? '' : 's'} updated.` : 'Already in step with the widget source.');
    } catch (error) {
        console.error(`Sync failed: ${error.message}`);
        process.exit(1);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
    main();
}
