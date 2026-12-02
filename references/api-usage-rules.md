# API usage rules

These rules exist because integrations built from older instructions called endpoints that do not exist, used fallbacks the backend never had, and looked finished over a broken integration.

## 1. Where the truth is

| Question | Answer is in |
| --- | --- |
| Which endpoint, method, headers, body keys, response fields | `generated/api-contract.md` (machine form: `generated/contract.json`) |
| Which socket, connect options, events, message types, channels | `generated/api-contract.md`, sections "Sockets" and "Hello flow details" |
| Which widget settings exist | `generated/api-contract.md`, the `widget-info` table |
| How the calls fit together | `client-contract.md` and the template |
| Anything the generated files do not answer | The widget source, `Walkover-Web-Solution/chat-widget`, branch `test`. If it is not there either, it does not exist. |

The generated files describe what the client sends and reads. They are not a backend specification: they cannot tell you what else the backend accepts. Treat "not listed" as "not available".

## 2. Before you write a call

For each API call or socket event you are about to use:

1. Find it in the generated references. Quote the heading (for example the `POST {HELLO_HOST_URL}/v2/send/` entry) in your plan.
2. Use the same method, path, headers and body keys. A key marked `key?` is sent only in some cases, and an entry like `...getMergeParams()` is a spread: open the named function in the source to see when and what, and do the same.
3. Read only response fields listed under "Response fields read". If you need a field that is not listed, stop and tell the user it is not something production relies on.
4. On failure, report it to the caller. The widget's own functions show a toast and return an empty value (the "On failure" line); an integration layer for another UI must surface the error instead. Do not add a retry against another host, a cached answer, or a default value that hides the failure.

Do not write a call by hand when `../templates/hello-chat-client.js` already makes it: use the template.

## 3. When something is missing or unclear

Stop and report. Say exactly what is missing ("there is no endpoint for editing a sent message in `generated/api-contract.md`"), what you checked, and what the user can do (ask the backend team, or drop the feature). Then wait.

Never do any of these:

- make up an endpoint, parameter, header, event or response key;
- copy a contract from another product or from general knowledge of chat APIs;
- replace a call that fails or that you do not understand with a different one;
- ship a mock, stub or sample data path that production code can reach;
- catch an error and carry on as if the call worked.

## 4. Keeping the contract and the skill current

- The chat widget's own repository is the source of truth. It extracts the API contract from its code, and a change to that contract cannot be merged there without a release entry in the version metadata it publishes next to the embed script (`version.json`, `CHANGELOG.md`, `contract.json`, `check-version.mjs` under `/skill/`). The skill repository only copies those files.
- An installed skill is a copy. It changes only when the user installs it again (`README.md`). Nothing notifies anyone: a user learns about a new version only when an assistant runs `scripts/check-version.mjs` (step 0a of `SKILL.md`), when they look at the MSG91 panel, or from a scheduled job they set up themselves.
- Step 0b of `SKILL.md` fetches the contract at the start of every run. That brings new API details to an old install, and it needs network access. Without network the bundled snapshot is used and the user is told.
- The hand-written instructions and the integration template are not fetched at run time. A change to them reaches a user only through an update of the skill, and reaches a project only when its integration file is updated (`SKILL.md`, "Updating an existing integration").
