# How the widget itself is built (reading aid)

Use this to find where the widget does something, so the integration layer can do the same. Nothing here is to be rebuilt or changed. The repository's own documents are more detailed and are authoritative: `AGENTS.md`, `docs/architecture.md`, `docs/integrations/hello-api.md`, `docs/modules/realtime.md` and the flows in `docs/flows/`. File-level lists: `generated/component-inventory.md`.

## What it is

A browser-only Next.js application for the MSG91 Hello chat. A host page loads an embed script; the script creates a launcher and an iframe that runs the application. All business logic (assignment, tickets, bot answers, storage) is in the Hello backend, which is not in this repository. The widget treats the backend's answers as the truth.

## Where the backend logic lives

| Concern | File |
| --- | --- |
| Every HTTP call | `config/helloApi.ts` |
| Region-aware hosts | `config/regionConfig.ts` |
| Init order (region, settings, identity, token, greeting, teams) | `components/Chatbot/hooks/useHelloEffects.ts` |
| Channel list, history, sending | `components/Chatbot/hooks/useHelloIntegration.ts` |
| Chat socket: connect, subscribe, reconnect | `hooks/socketManager.js`, `hooks/socket.js` |
| Incoming socket events | `hooks/socketEventHandler.ts` |
| Typing emits | `hooks/socketEventEmitter.ts` |
| Notification socket | `hooks/notifications/` |
| Storage keys and namespaces | `utils/utilities.js`, `utils/safeStorage.ts` |

`../templates/hello-chat-client.js` follows these files. When the template and the code disagree, the code is right: report it; the template is corrected in the skill repository.

## Behaviours of the widget that the integration layer does not copy

| In the widget | In the integration layer |
| --- | --- |
| API functions catch errors, show a toast and return `null` or `[]` | Every failure is thrown and reported, because a foreign UI cannot see the widget's toasts |
| A failed `widget-info` lets later steps run | `load()` stops and reports |
| Messages to the parent page use target origin `*` | Not applicable: there is no iframe bridge |

## Branch

`test` holds the current code and is what this skill is generated from.
