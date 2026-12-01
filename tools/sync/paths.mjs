import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Root of this skill repository.
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SKILL_NAME = 'chat-widget-builder';
export const WIDGET = 'chat';
export const GENERATED_DIR = 'references/generated';
export const GENERATED_FILES = ['contract.json', 'api-contract.md', 'embed-and-events.md', 'component-inventory.md'];

// The widget's code, in another repository. The skill is generated from its `test` branch.
export const SOURCE_REPOSITORY = 'Walkover-Web-Solution/chat-widget';
export const SOURCE_BRANCH = 'test';

// Where this skill is published. The instructions and the API contract are fetched from here;
// the version file is fetched from the widget's deployment (below).
export const SKILL_REPOSITORY = 'Walkover-Web-Solution/chat-widget-builder-skill';
export const SKILL_BRANCH = 'main';
export const RAW_BASE = `https://raw.githubusercontent.com/${SKILL_REPOSITORY}/${SKILL_BRANCH}`;
export const PUBLISHED_CONTRACT_URL = `${RAW_BASE}/${GENERATED_DIR}/contract.json`;
// version.json is authored in this repository and published by the widget's own deployment: a copy
// lives in the widget source (SOURCE_VERSION_FILE, Next.js public/) and is served from the same
// origin as chat-widget.js. tools/publish-version.mjs writes that copy; nothing else may edit it.
export const SOURCE_VERSION_FILE = 'public/skill/version.json';
export const VERSION_PATH = 'skill/version.json'; // relative to the folder of chat-widget.js
export const VERSION_URL = `https://blacksea.msg91.com/${VERSION_PATH}`; // production
export const INSTRUCTIONS_URL = `${RAW_BASE}/SKILL.md`;
export const SKILL_URL = `https://github.com/${SKILL_REPOSITORY}`;
export const RELEASE_NOTES_URL = `${SKILL_URL}/blob/${SKILL_BRANCH}/CHANGELOG.md`;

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
