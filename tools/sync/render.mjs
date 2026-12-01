// Turns the extracted contract into the generated reference files of the skill.

const banner = (contract) => `<!-- GENERATED FILE. Do not edit by hand.
     Source: ${contract.source.repository}@${contract.source.branch} (sourceHash ${contract.source.sourceHash}, a hash of everything extracted from the source).
     Regenerate: npm run skill:sync -- --source <chat-widget checkout> -->`;

const code = (value) => `\`${String(value).replace(/\|/g, '\\|')}\``;
const list = (values) => (values && values.length ? values.map(code).join(', ') : 'none');

export function renderContractJson(contract) {
    return `${JSON.stringify(contract, null, 2)}\n`;
}

export function renderApiContract(contract) {
    const lines = [
        banner(contract),
        '',
        '# Chat widget API contract',
        '',
        `Every HTTP call and socket the widget makes, read from its source (branch \`${contract.source.branch}\`). It is derived from the client code, not from a backend specification: a field listed here is one the client sends or reads. Do not use an endpoint, parameter, header, socket event or response field that is absent from this file.`,
        '',
        `Contract id: sourceHash ${code(contract.source.sourceHash)} (\`source.sourceHash\` in \`contract.json\`).`,
        '',
        '## Base URLs and environment variables',
        '',
        'The hosts are not in the repository. They come from build-time environment variables; see `../environments.md` for what is known about their values.',
        '',
        '| Env var | Read in |',
        '| --- | --- |',
        ...contract.envVars.map((env) => `| ${code(env.name)} | ${env.files.map(code).join(', ')} |`),
        '',
        '## HTTP clients',
        '',
        ...contract.httpClients.map((client) => `- ${code(client.name)}: ${client.auth}.`),
        '',
    ];
    const region = contract.region;
    lines.push(
        '## Region routing',
        '',
        `- ${code(region.file)} holds the Hello REST base URL (${code(`${region.helloHost.getter}()`)}, default env ${code(region.helloHost.env)}) and the chat socket URL (${code(`${region.socket.getter}()`)}, default env ${code(region.socket.env)}). Both are read at call time, never cached.`,
        `- The routing-region call runs before every other call. Its response fields ${list(contract.helloFlow.routingRegionFieldsRead)} replace those two URLs for the rest of the session (${code(`setRegionUrls(${region.setRegionUrls})`)}); a changed URL rebuilds the chat socket and keeps its channels. If the call fails the defaults stay.`,
        ''
    );
    contract.http.forEach((group) => {
        lines.push(`## ${group.file}`, '');
        Object.entries(group.baseVars).forEach(([name, info]) => {
            lines.push(`- ${code(name)} = env ${code(info.env)}${info.resolvedPerCall ? ` (${info.resolvedPerCall})` : ''}${info.stageOverride ? `; with \`?env=stage\` on the iframe URL the code uses ${code(info.stageOverride)}` : ''}.`);
        });
        lines.push('');
        group.calls.forEach((call) => {
            lines.push(`### ${call.method} ${call.base.startsWith('http') ? call.base : `{${call.base}}`}${call.path}`, '');
            lines.push(`- Function: ${code(`${call.function}()`)}; client: ${code(call.client)}.`);
            if (call.query.length) {
                lines.push(`- Query: ${list(call.query)}.`);
            }
            const headers = Object.entries(call.headers);
            if (headers.length) {
                lines.push(`- Headers set by the call: ${headers.map(([k, v]) => `${code(k)} = ${code(v)}`).join('; ')}.`);
            }
            if (call.body.length) {
                lines.push(`- Body keys (\`key?\` = sent only in some cases, \`...x\` = spread, read the function): ${list(call.body)}.`);
            }
            lines.push(`- Response fields read (under \`response.data\`): ${list(call.responseFieldsRead)}.`);
            lines.push(`- On failure: ${call.onError}.`, '');
        });
    });
    const flow = contract.helloFlow;
    lines.push('## Sockets', '');
    contract.sockets.forEach((socket) => {
        lines.push(
            `### ${socket.file}`,
            '',
            `- Library: ${code(socket.library)}; URL from env ${code(socket.urlEnv)}${socket.regionRouted ? ' unless region routing replaced it' : ''}${socket.stageOverride ? ` (\`?env=stage\`: ${code(socket.stageOverride)})` : ''}.`,
            `- Connect options: ${code(socket.connectOptions)}.`,
            `- Emits: ${list(socket.emits)}. Listens to: ${list(socket.listens)}.`,
            ''
        );
    });
    lines.push(
        `### ${contract.socketMessages.file}`,
        '',
        `- Channel events handled: ${list(contract.socketMessages.events)}.`,
        `- Message \`type\` values handled: ${list(contract.socketMessages.messageTypes)}.`,
        '',
        '## Hello flow details',
        '',
        'Read from the code that calls the API functions above (`components/Chatbot/hooks`, `hooks/`, `types/`).',
        '',
        `- Authorization header: the widget token alone (${code(flow.authorization.widgetOnly)}) before a client id exists and for routing-region, widget-info and anonymous registration; otherwise ${code(flow.authorization.withClient)} where the client id is ${flow.authorization.clientId}.`,
        `- Stored values (keys): ${list(flow.storageKeys)}.`,
        `- \`user_data\`: the stored user data without falsy values and without ${list(flow.userDataExcludes)}.`,
        `- History page size: ${flow.pageSize}; \`start_from\` is 1-based.`,
        `- Send \`message_type\` values: ${list(flow.send.messageTypes)}.`,
        `- \`channelDetail\` keys (sent only for a new chat or a demo widget): ${list(flow.send.channelDetailKeys)}.`,
        `- Send response fields the caller reads (under \`response.data.data\`): ${list(flow.send.responseFieldsRead)}.`,
        `- New chat: the client proposes a channel id ${code(flow.send.newChannelIdTemplate)}, subscribes to it before sending and waits at most ${flow.send.preSubscribeTimeoutMs} ms for that subscription.`,
        `- Channel list response fields (type \`ChannelListData\`): ${list(flow.channelList.fields)}; each channel: ${list(flow.channelList.channelFields)}.`,
        `- Chat socket channels: the user channel ${code(flow.socket.userChannelTemplate)}, plus ${flow.socket.subscribeAlso.join(', ')}.`,
        `- Notification socket channel: ${code(flow.socket.notificationChannelTemplate)}.`,
        `- Typing emits: events ${list(flow.socket.typing.events)}, payload keys ${list(flow.socket.typing.payloadKeys)} with \`data\` keys ${list(flow.socket.typing.dataKeys)}; \`channel\` is ${flow.socket.typing.channel}.`,
        `- \`NewPublish\` payload: \`response\` with ${list(flow.socket.newPublish.envelopeFieldsRead)}; message fields read: ${list(flow.socket.newPublish.messageFieldsRead)}. Own message: ${flow.socket.newPublish.ownMessageRule}. A \`voice_call\` message is shown only with \`content.status\` ${list(flow.socket.newPublish.voiceStatusesShown)}.`,
        `- \`Typing\` payload fields read: ${list(flow.socket.typingInbound.fieldsRead)}.`,
        '',
        '## `POST /widget-info/` fields the widget reads',
        '',
        'These are the widget settings that come from the dashboard. A field of the response that is not listed is not used by production.',
        '',
        '| Field | Read in |',
        '| --- | --- |',
        ...contract.widgetInfoFields.map((field) => `| ${code(field.path)} | ${field.readIn.map(code).join(', ')} |`),
        ''
    );
    return lines.join('\n');
}

export function renderEmbedAndEvents(contract) {
    const lines = [
        banner(contract),
        '',
        '# Embed scripts and the page <-> iframe messages',
        '',
        'What a host page can call, pass and receive. Anything not listed here is not part of the widget.',
        '',
    ];
    contract.embedScripts.forEach((script) => {
        lines.push(`## ${script.file}`, '');
        lines.push(`- Globals it defines: ${list(script.globals)}.`);
        if (script.methods) {
            lines.push(`- Methods (on \`window.chatWidget[<subdomain>]\`): ${list(script.methods)}.`);
        }
        if (script.defaultConfig) {
            lines.push(`- Default layout config: ${code(script.defaultConfig)}.`);
        }
        if (script.optionsRead.length) {
            lines.push(`- Option keys the script itself reads: ${list(script.optionsRead)}.`);
        }
        lines.push(
            `- Messages it handles from the iframe: ${list(script.messagesHandledFromIframe)}.`,
            `- Messages it sends to the iframe: ${list(script.messagesSentToIframe)}.`,
            ''
        );
    });
    lines.push(
        '## Inside the iframe',
        '',
        `- Keys read from the \`helloData\` message (the object passed to \`initChatWidget\`): ${list(contract.bridge.helloInitKeysRead)}. Every other key is stored as-is and sent on as runtime data.`,
        `- Keys read from the \`helloRunTimeData\` message (\`SendDataToBot\` and later \`initChatWidget\` data): ${list(contract.bridge.helloRuntimeKeysRead)}.`,
        `- \`sdkConfig\` keys read: ${list(contract.bridge.sdkConfigKeys)}.`,
        '',
        '### Message types the iframe handles',
        '',
        '| Type | Registered in |',
        '| --- | --- |',
        ...contract.bridge.handledByIframe.map((entry) => `| ${code(entry.type)} | ${entry.files.map(code).join(', ')} |`),
        '',
        '### Message types the iframe posts to the parent page',
        '',
        '| Type | Posted from |',
        '| --- | --- |',
        ...contract.bridge.emittedToParent.map((entry) => `| ${code(entry.type)} | ${entry.files.map(code).join(', ')} |`),
        ''
    );
    return lines.join('\n');
}

export function renderComponentInventory(contract) {
    const table = (title, entries) => [
        `## ${title}`,
        '',
        '| File | Exports |',
        '| --- | --- |',
        ...entries.map((entry) => `| ${code(entry.file)} | ${entry.exports.length ? entry.exports.map(code).join(', ') : '(none named)'} |`),
        '',
    ];
    return [
        banner(contract),
        '',
        '# Source inventory',
        '',
        'What exists in the widget source, for reading how production works. It is a reading aid, not something to rebuild: the skill does not create or change UI. Do not reference a component, hook, action or utility that is not listed.',
        '',
        '## Stack',
        '',
        `- npm scripts: ${Object.entries(contract.stack.scripts).map(([name, command]) => `${code(name)} = ${code(command)}`).join('; ')}.`,
        `- Dependencies: ${Object.entries(contract.stack.dependencies).map(([name, version]) => code(`${name}@${version}`)).join(', ')}.`,
        '',
        '## Routes',
        '',
        '| Route | File |',
        '| --- | --- |',
        ...contract.inventory.routes.map((route) => `| ${code(route.route)} | ${code(route.file)} |`),
        '',
        ...table('Components', contract.inventory.components),
        ...table('Hooks', contract.inventory.hooks),
        ...table('Store (Redux Toolkit + Saga)', contract.inventory.store),
        ...table('Utilities', contract.inventory.utils),
    ].join('\n');
}
