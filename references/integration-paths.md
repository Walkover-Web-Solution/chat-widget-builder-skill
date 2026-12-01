# How the integration is delivered

The user owns the UI. The skill delivers a headless integration layer and nothing visual.

## The integration layer (what you build)

Start from `../templates/hello-chat-client.js`. It is the widget's backend flow with the UI removed: region routing, widget settings, visitor identity, the channel list, history, sending, attachments, the socket and its events. It has no dependencies of its own; the host project passes in `io` from `socket.io-client`, and the hosts of its environment (`environments.md`).

1. Copy the file into the project unchanged. Do not rewrite its requests.
2. If the project needs another form (TypeScript, a React hook, a Vue composable, an Angular service, a store), wrap the client: the wrapper holds the client, mirrors its state into the framework's state, and forwards its methods. Keep every request and socket call inside the copied file.
3. If a line-by-line port is unavoidable, keep the same requests and run the scenarios in `testing-and-delivery.md` against the port.
4. Hand the user the description in `client-contract.md` (methods, state, events), adjusted to the wrapper's names. That is the interface their UI builds on.

Wrappers are logic only. A hook or service that returns state and functions is in scope; a component that renders something is not.

`IMPLEMENTED_CALLS` and `NOT_IMPLEMENTED_CALLS` at the top of the template say which API functions of the widget it covers and which it leaves out, with the reason. If the user needs one that is left out (voice calling, push registration, page tracking, truncated-message expansion), say that the template does not include it, read how the widget does it (`architecture.md`, `generated/api-contract.md`), and add it with the same request. If the flow cannot be read from the code, report that instead of guessing.

## What exists besides this (for reference only)

- **The widget's own embed script** (`generated/embed-and-events.md`): a host page can load it and get the complete widget, UI included, in an iframe. That is the product itself, not something this skill builds on or styles. Mention it when the user would be better served by the ready-made widget; do not build UI around it.
- **The widget's own source** (`generated/component-inventory.md`): its components and hooks are the widget's UI. Changing them is UI work on the product and is out of scope for this skill.

## What never to do

- Build or modify UI, or choose a UI structure for the user.
- Write a second HTTP or socket layer next to the template.
- Put a widget setting, a region URL, a channel name or a token in code.
- Add a fallback host, a cached answer or mock data to production code.
