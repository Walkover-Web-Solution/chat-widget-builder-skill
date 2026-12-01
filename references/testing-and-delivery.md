# Testing and hand-over

## Honesty rules

- Report a test as passed only if you ran it in this session and saw it pass.
- Label every result **mocked** (fake backend) or **real** (the user's widget token on a real environment).
- A scenario you could not run is "not run", with the reason. Never fold it into a passed count.
- A real send creates a real conversation in the user's Hello inbox. Do it only with the user's agreement.

## Mocks

- Build mocks from `generated/contract.json` and from real responses of the user's widget. Do not add fields the contract does not list.
- A mock backend must reject any request that is not in the contract (path, method, extra or missing body key, missing `authorization`), and a mock socket must reject any event that is not. That turns every test run into a check for invented APIs.
- Mocks live in test files only.

## Scenarios

The template is tested with these in the skill repository (`tools/test/client.test.mjs`, maintainer tooling). When the template is used unchanged they are covered; when you wrap it, test the wrapper's wiring; when you port it, run all of them against the port.

| Area | Pass when |
| --- | --- |
| Init order | Region is requested first; settings, identity, token, socket follow; each call carries the right `authorization` |
| Settings are live | Change what `widget-info` returns and call `load()` again: behaviour follows with no code change |
| Region | Later calls and the socket use the region returned |
| Identity | Anonymous visitor is registered; a known user is not; first login sends the anonymous id for merging; ids are stored under the widget's keys |
| Send | New chat: channel proposed and subscribed first, `channelDetail` sent, server's channel used. Existing chat: no `channelDetail` |
| Receive | Each `NewPublish` type produces the right event; own echo is not counted as unread; `Typing` is forwarded |
| History | Page shape and `hasMore` |
| Reconnect | Channels are re-subscribed; `reconnected` is emitted |
| Failure | `widget-info` failure, network failure, missing token, API error on a later call, failed send: each is reported and nothing is shown as successful |
| Invalid configuration | Missing token, hosts or `io`; demo widget |
| Nothing invented | Every request and socket event made during the run exists in the contract |
| Nothing frozen | Search the project for literals of settings, region URLs, channel names or tokens: none may remain |
| No UI | The change contains no markup, styles or components |

## Real checks

With the user's widget token and hosts: `load()` reaches `ready`; the socket connects; then, with the user's agreement, send one message and see its echo, and have the user answer from the Hello inbox to see it arrive. Ask the user to change a dashboard setting and call `load()` again.

## Hand-over

State: what was built and where; the skill version recorded in `.msg91/chat-widget.json`; the methods, state and events the UI can use (`client-contract.md`); the contract `sourceHash` used and whether it was checked; every call and event used; what was requested but is not supported or not in the template; each test with its label and result; what was not run and why. State that no UI was written.
