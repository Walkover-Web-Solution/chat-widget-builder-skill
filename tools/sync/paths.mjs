import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Root of this skill repository.
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SKILL_NAME = 'chat-widget-builder';
export const WIDGET = 'chat';
export const GENERATED_DIR = 'references/generated';
export const GENERATED_FILES = ['contract.json', 'api-contract.md', 'embed-and-events.md'];

// The widget's code, in another (private) repository. It is the source of truth for everything
// versioned: it authors and publishes the version metadata, the release notes, the API contract
// and the check script (its public/skill/ folder, served next to chat-widget.js). This repository
// only keeps copies, written by tools/sync/pull.mjs and never edited by hand.
export const SOURCE_REPOSITORY = 'Walkover-Web-Solution/chat-widget';
export const SOURCE_BRANCH = 'test';
export const SOURCE_PUBLISHED_DIR = 'public/skill';
// source file -> copy in this repository
export const PULLED_FILES = {
    'version.json': 'version.json',
    'CHANGELOG.md': 'CHANGELOG.md',
    'contract.json': `${GENERATED_DIR}/contract.json`,
    'check-version.mjs': 'scripts/check-version.mjs',
};

// Canonical URLs, published by the production widget deployment.
export const PRODUCTION_ORIGIN = 'https://blacksea.msg91.com';
export const VERSION_URL = `${PRODUCTION_ORIGIN}/skill/version.json`;
export const RELEASE_NOTES_URL = `${PRODUCTION_ORIGIN}/skill/CHANGELOG.md`;
export const CHECK_SCRIPT_URL = `${PRODUCTION_ORIGIN}/skill/check-version.mjs`;
export const PUBLISHED_CONTRACT_URL = `${PRODUCTION_ORIGIN}/skill/contract.json`;

// This repository: the instructions and the integration file.
export const SKILL_REPOSITORY = 'Walkover-Web-Solution/chat-widget-builder-skill';
export const SKILL_BRANCH = 'main';
export const RAW_BASE = `https://raw.githubusercontent.com/${SKILL_REPOSITORY}/${SKILL_BRANCH}`;
export const INSTRUCTIONS_URL = `${RAW_BASE}/SKILL.md`;
export const SKILL_URL = `https://github.com/${SKILL_REPOSITORY}`;

// The old plugin layout, kept as a stub so installs made before 2.0.0 are pointed to the new place.
export const PLUGIN_DIR = 'plugins/chat-widget-builder';
export const PLUGIN_STUB = `${PLUGIN_DIR}/skills/chat-widget-builder/SKILL.md`;

// A checkout of the widget source: `--source <dir>` or the CHAT_WIDGET_SOURCE environment variable.
// There is no default, so a stale or wrong checkout is never read by accident.
export function resolveSourceRoot(argv = process.argv) {
    const index = argv.indexOf('--source');
    const candidate = index !== -1 ? argv[index + 1] : process.env.CHAT_WIDGET_SOURCE;
    if (!candidate) {
        return null;
    }
    const resolved = path.resolve(candidate);
    if (!existsSync(path.join(resolved, 'config'))) {
        throw new Error(`"${resolved}" is not a checkout of ${SOURCE_REPOSITORY} (no config/ folder)`);
    }
    return resolved;
}
