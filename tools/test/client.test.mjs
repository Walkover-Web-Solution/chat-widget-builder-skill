// Scenario tests for templates/hello-chat-client.js. Everything here is MOCKED: a fake Hello
// backend and a fake socket that reject any request, payload key or socket event that is not in
// the generated contract, so a passing run also proves the client uses nothing invented.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { GENERATED_DIR, REPO_ROOT } from '../sync/paths.mjs';

const contract = JSON.parse(readFileSync(path.join(REPO_ROOT, GENERATED_DIR, 'contract.json'), 'utf8'));
const { createHelloChatClient, HelloApiError } = await import(path.join(REPO_ROOT, 'templates/hello-chat-client.js'));

const calls = contract.http.flatMap((group) => group.calls);
const flow = contract.helloFlow;
const MERGE_KEYS = ['flow_origin', 'integration'];
// Identity fields are undefined for an anonymous visitor, and JSON drops undefined values.
const MAY_BE_ABSENT = ['name', 'mail', 'number', 'unique_id'];

// A contract violation thrown inside fetch would reach the client as a "network error".
// Collect them so no test can pass while the client sent something outside the contract.
const violations = [];
afterEach(() => {
    const found = violations.splice(0);
    assert.deepEqual(found, [], 'the client made a request or socket call outside the contract');
});
const HOST = 'https://hello.example.test';
const SOCKET = 'https://socket.example.test';

function matchCall(method, pathname, hasBodyKey) {
    const candidates = calls.filter((call) => {
        const pattern = new RegExp(`^${call.path.replace(/\{\w+\}/g, '[^/]+')}$`);
        return call.method === method && pattern.test(pathname);
    });
    // Two functions share POST /get-history/; pick by a distinguishing body key.
    return candidates.find((call) => !call.body.includes('message_id') || hasBodyKey('message_id')) || candidates[0];
}

function assertInContract(request) {
    const url = new URL(request.url);
    const call = matchCall(request.method, url.pathname, (key) => request.body && key in request.body);
    assert.ok(call, `request not in the contract: ${request.method} ${url.pathname}`);
    assert.ok(request.headers.authorization, `${call.function}: authorization header missing`);
    Object.keys(request.headers).forEach((name) => {
        assert.ok(name === 'content-type' || name in call.headers, `${call.function}: header "${name}" not in contract`);
    });
    [...url.searchParams.keys()].forEach((key) => assert.ok(call.query.includes(key), `${call.function}: query "${key}" not in contract`));
    if (request.body && !call.body.some((key) => key.startsWith('(variable)'))) {
        const allowed = call.body.filter((key) => !key.startsWith('...')).map((key) => key.replace(/\?$/, ''));
        const spreadsMerge = call.body.some((key) => key.includes('getMergeParams'));
        Object.keys(request.body).forEach((key) => {
            assert.ok(allowed.includes(key) || (spreadsMerge && MERGE_KEYS.includes(key)), `${call.function}: body key "${key}" not in contract`);
        });
        call.body.filter((key) => !key.endsWith('?') && !key.startsWith('...') && !MAY_BE_ABSENT.includes(key)).forEach((key) => {
            assert.ok(key in request.body, `${call.function}: required body key "${key}" missing`);
        });
        if (request.body.channelDetail) {
            Object.keys(request.body.channelDetail).forEach((key) => {
                assert.ok(flow.send.channelDetailKeys.includes(key) || MERGE_KEYS.includes(key), `channelDetail key "${key}" not in contract`);
            });
        }
    }
    return call;
}

const SOCKET_EMITS = new Set([...contract.sockets[0].emits, ...flow.socket.typing.events]);
const SOCKET_LISTENS = new Set([...contract.sockets[0].listens, ...contract.socketMessages.events]);

function widgetInfo(overrides = {}) {
    return { company_id: 77, inbox_id: 5, bot_type: null, bot_id: null, demo_widget: false, event_channels: ['ev-77-typing', 'ev-77-other'], ...overrides };
}

function listResponse(overrides = {}) {
    return {
        uuid: 'client-1', unique_id: null, presence_channel: 'presence-1', pseudo_name: true, customer_name: 'Brave Otter',
        customer_number: null, customer_mail: null, channels: [{ id: null, channel: 'ch-default' }], ...overrides,
    };
}

function createEnv(routes = {}) {
    const requests = [];
    const sockets = [];
    const timers = [];
    const store = new Map();
    const defaults = {
        getRoutingRegion: () => ({ json: {} }),
        initializeHelloChat: () => ({ json: widgetInfo() }),
        registerAnonymousUser: () => ({ json: { data: { uuid: 'anon-1' } } }),
        getAllChannels: () => ({ json: listResponse() }),
        getJwtToken: () => ({ json: { data: { jwt_token: 'jwt-1' } } }),
        getAgentTeamApi: () => ({ json: { teams: {}, agents: {} } }),
    };
    const handlers = { ...defaults, ...routes };

    async function fetch(url, init) {
        const request = {
            url,
            method: init.method,
            headers: init.headers,
            body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
            form: init.body && typeof init.body !== 'string' ? init.body : null,
            host: new URL(url).origin,
        };
        let call;
        try {
            call = assertInContract(request);
        } catch (error) {
            violations.push(error.message);
            throw error;
        }
        request.function = call.function;
        requests.push(request);
        const handler = handlers[call.function];
        assert.ok(handler, `no test route for ${call.function}`);
        const result = await handler(request); // may throw to simulate a network failure
        const status = result.status ?? 200;
        return { ok: status >= 200 && status < 300, status, json: async () => result.json };
    }

    function io(url, options) {
        const listeners = {};
        const managerListeners = {};
        const socket = {
            url,
            options,
            emitted: [],
            disconnected: false,
            on(event, fn) {
                if (!SOCKET_LISTENS.has(event)) violations.push(`socket listener "${event}" not in contract`);
                listeners[event] = fn;
            },
            io: {
                on(event, fn) {
                    if (event !== 'reconnect') violations.push(`manager listener "${event}" not in contract`);
                    managerListeners[event] = fn;
                },
            },
            emit(event, payload, ack) {
                if (!SOCKET_EMITS.has(event)) violations.push(`socket emit "${event}" not in contract`);
                socket.emitted.push({ event, payload });
                ack?.({ ok: true });
            },
            disconnect() {
                socket.disconnected = true;
            },
            fire: (event, payload) => listeners[event]?.(payload),
            fireManager: (event) => managerListeners[event]?.(1),
        };
        sockets.push(socket);
        return socket;
    }

    const deps = {
        fetch,
        io,
        storage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
        setTimeout: (fn, ms) => {
            timers.push({ fn, ms });
            return timers.length;
        },
        clearTimeout: () => {},
        randomUUID: (() => {
            let n = 0;
            return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
        })(),
        FormData: class {
            constructor() {
                this.fields = {};
            }
            append(key, value) {
                this.fields[key] = value;
            }
        },
    };
    return {
        deps, requests, sockets, timers, store,
        of: (name) => requests.filter((request) => request.function === name),
        flush: async () => {
            for (let i = 0; i < 10; i += 1) {
                await new Promise((resolve) => setImmediate(resolve));
            }
        },
    };
}

function createClient(env, options = {}) {
    const events = [];
    const errors = [];
    const client = createHelloChatClient({
        widgetToken: 'wtoken',
        helloHostUrl: HOST,
        socketUrl: SOCKET,
        deps: env.deps,
        onEvent: (event) => events.push(event),
        onError: (error) => errors.push(error),
        ...options,
    });
    return { client, events, errors };
}

async function ready(routes = {}, options = {}) {
    const env = createEnv(routes);
    const made = createClient(env, options);
    await made.client.load();
    env.sockets[0]?.fire('connect');
    await env.flush();
    return { env, ...made };
}

// ---------- configuration load and authentication ----------

test('load: anonymous visitor runs the production init order with the right authorization at each step', async () => {
    const { env, client } = await ready();
    assert.deepEqual(env.requests.map((r) => r.function), [
        'getRoutingRegion', 'initializeHelloChat', 'registerAnonymousUser', 'getJwtToken', 'getAgentTeamApi', 'getAllChannels',
    ]);
    assert.equal(env.of('getRoutingRegion')[0].headers.authorization, 'wtoken');
    assert.equal(env.of('initializeHelloChat')[0].headers.authorization, 'wtoken');
    assert.equal(env.of('registerAnonymousUser')[0].headers.authorization, 'wtoken');
    assert.equal(env.of('getJwtToken')[0].headers.authorization, 'wtoken:anon-1');
    assert.equal(client.getState().phase, 'ready');
    assert.equal(client.getState().hasChats, false, 'a single channel with id null means no chats yet');
    assert.equal(env.store.get('wtoken_a_clientId'), 'client-1');
    assert.equal(client.getState().client.name, null, 'a pseudo name is not treated as the visitor name');
});

test('load: known user skips anonymous registration and uses the unique_id storage namespace', async () => {
    const { env, client } = await ready({ getAllChannels: () => ({ json: listResponse({ uuid: 'known-9', unique_id: 'u42', pseudo_name: false, customer_name: 'Asha', channels: [{ id: 11, channel: 'ch-11' }] }) }) },
        { user: { unique_id: 'u42', name: 'Asha', mail: 'asha@example.test' } });
    assert.equal(env.of('registerAnonymousUser').length, 0);
    assert.deepEqual(env.of('getAllChannels')[0].body.user_data, { unique_id: 'u42', mail: 'asha@example.test' }, 'user_data drops name and empty values');
    assert.equal(env.store.get('wtoken_u42_k_clientId'), 'known-9');
    assert.equal(env.store.get('wtoken_last_unique_id'), 'u42');
    assert.equal(env.of('getJwtToken')[0].headers.authorization, 'wtoken:known-9');
    assert.equal(client.getState().hasChats, true);
    assert.equal(client.getState().client.name, 'Asha');
});

test('first login sends the logged-out client id so the server can merge the chats', async () => {
    const env = createEnv();
    env.store.set('wtoken_a_clientId', 'anon-old');
    const { client } = createClient(env, { user: { unique_id: 'u1' } });
    await client.load();
    assert.equal(env.of('getAllChannels')[0].body.anon_client_uuid, 'anon-old');
});

test('socket connects with the JWT in auth and subscribes the user, list and event channels', async () => {
    const { env } = await ready();
    const socket = env.sockets[0];
    assert.equal(socket.url, SOCKET);
    assert.deepEqual(socket.options, { auth: { token: 'jwt-1' }, transports: ['websocket', 'polling'], reconnection: true, timeout: 20000, autoConnect: true });
    const channels = socket.emitted.filter((e) => e.event === 'subscribe').flatMap((e) => e.payload.channel);
    for (const channel of ['ch-comp-77-client-1', 'ch-default', 'ev-77-typing', 'ev-77-other']) {
        assert.ok(channels.includes(channel), `not subscribed to ${channel}`);
    }
});

test('region routing: later calls and the socket use the region returned first', async () => {
    const { env } = await ready({ getRoutingRegion: () => ({ json: { region_url: 'https://eu.hello.example.test', socket_url: 'https://eu.socket.example.test' } }) });
    assert.equal(env.of('getRoutingRegion')[0].host, HOST);
    assert.equal(env.of('initializeHelloChat')[0].host, 'https://eu.hello.example.test');
    assert.equal(env.sockets[0].url, 'https://eu.socket.example.test');
});

test('routing-region failure is reported and the configured hosts are used', async () => {
    const { env, client, errors } = await ready({ getRoutingRegion: () => ({ status: 500, json: { message: 'down' } }) });
    assert.equal(errors[0].call, 'getRoutingRegion');
    assert.equal(client.getState().phase, 'ready');
    assert.equal(env.of('initializeHelloChat')[0].host, HOST);
});

test('a changed widget-info response is followed on the next load, with no code change', async () => {
    let info = widgetInfo({ bot_type: null });
    const env = createEnv({
        initializeHelloChat: () => ({ json: info }),
        getGreetingQuestions: () => ({ json: { data: { text: 'Hi', options: ['A'] } } }),
    });
    const { client } = createClient(env);
    await client.load();
    assert.equal(client.getState().greeting, null);
    assert.equal(env.of('getGreetingQuestions').length, 0);

    info = widgetInfo({ bot_type: 'chatgpt', bot_id: 'b9', event_channels: ['ev-new-typing'] });
    await client.load();
    const greeting = env.of('getGreetingQuestions')[0];
    assert.equal(greeting.method, 'GET');
    assert.equal(new URL(greeting.url).searchParams.get('bot_id'), 'b9');
    assert.deepEqual(client.getState().greeting, { text: 'Hi', options: ['A'] });
    assert.deepEqual(client.getState().widgetInfo.event_channels, ['ev-new-typing']);
    assert.equal(env.of('initializeHelloChat').length, 2, 'settings are fetched on every load');

    info = widgetInfo({ bot_type: 'lex', bot_id: 'b1' });
    await client.load();
    assert.equal(env.of('getGreetingQuestions')[1].method, 'POST');
    assert.deepEqual(env.of('getGreetingQuestions')[1].body, { company_id: 77, bot_id: 'b1' });
});

// ---------- failures and invalid configuration ----------

test('widget-info failure: load-error state, error reported, nothing after it runs', async () => {
    const { env, client, errors } = await ready({ initializeHelloChat: () => ({ status: 401, json: { message: 'Invalid widget' } }) });
    assert.equal(client.getState().phase, 'load-error');
    assert.equal(client.getState().error, 'Invalid widget');
    assert.ok(errors[0] instanceof HelloApiError);
    assert.equal(errors[0].status, 401);
    assert.equal(env.of('getJwtToken').length, 0);
    assert.equal(env.sockets.length, 0);
});

test('network failure and a missing JWT are errors, never a silent success', async () => {
    const offline = await ready({ initializeHelloChat: () => { throw new TypeError('Failed to fetch'); } });
    assert.equal(offline.client.getState().phase, 'load-error');
    assert.equal(offline.errors[0].status, 0);
    const noJwt = await ready({ getJwtToken: () => ({ json: { data: {} } }) });
    assert.equal(noJwt.client.getState().phase, 'load-error');
    assert.equal(noJwt.env.sockets.length, 0);
});

test('invalid configuration is rejected up front', () => {
    const env = createEnv();
    assert.throws(() => createHelloChatClient({ helloHostUrl: HOST, socketUrl: SOCKET, deps: env.deps }), /widgetToken is required/);
    assert.throws(() => createHelloChatClient({ widgetToken: 'w', deps: env.deps }), /helloHostUrl and socketUrl are required/);
    assert.throws(() => createHelloChatClient({ widgetToken: 'w', helloHostUrl: HOST, socketUrl: SOCKET, deps: { ...env.deps, io: undefined } }), /io is required/);
});

test('demo (trial bot) widgets are refused with a clear error instead of a partial flow', async () => {
    const { client, errors } = await ready({ initializeHelloChat: () => ({ json: widgetInfo({ demo_widget: true }) }) });
    assert.equal(client.getState().phase, 'load-error');
    assert.match(errors[0].message, /demo/);
});

// ---------- send, receive, history ----------

test('send in a new chat: proposes a channel, subscribes first, sends channelDetail, then follows the server', async () => {
    const { env, client } = await ready({
        sendMessageToHelloApi: () => ({ json: { data: { id: 501, channel: 'ch-comp-77.00000000000040008000000000000002', presence_channel: 'presence-1', uuid: 'client-k' } } }),
    });
    const socket = env.sockets[0];
    const before = socket.emitted.length;
    const result = await client.sendMessage({ text: 'Hello', teamId: 't1' });
    const body = env.of('sendMessageToHelloApi')[0].body;
    assert.equal(body.type, 'widget');
    assert.equal(body.message_type, 'text');
    assert.deepEqual(body.content, { text: 'Hello', attachment: [] });
    assert.equal(body.chat_id, null);
    assert.equal(body.channelDetail.new, true);
    assert.equal(body.channelDetail.team_id, 't1');
    assert.equal(body.channelDetail.uuid, 'client-1');
    assert.match(body.channelDetail.channel_hex, /^ch-comp-77\.[0-9a-f]{32}$/);
    assert.equal(body.widget_msg_id.length, 24);
    assert.equal(env.of('sendMessageToHelloApi')[0].headers.authorization, 'wtoken:client-1');
    const firstAfter = socket.emitted[before];
    assert.deepEqual(firstAfter, { event: 'subscribe', payload: { channel: [body.channelDetail.channel_hex] } }, 'subscribed before the send');
    assert.equal(result.chatId, 501);
    assert.equal(env.of('getAllChannels')[1].headers.authorization, 'wtoken:client-k', 'client id from the send response is stored and used');
    assert.equal(env.of('getAllChannels').length, 2, 'channel list refetched after the first send');
});

test('send: server picks another channel -> the proposed one is unsubscribed; existing chat sends no channelDetail', async () => {
    const { env, client } = await ready({ sendMessageToHelloApi: () => ({ json: { data: { id: 7, channel: 'ch-server', presence_channel: 'presence-1' } } }) });
    await client.sendMessage({ text: 'Hi' });
    const socket = env.sockets[0];
    const proposed = env.of('sendMessageToHelloApi')[0].body.channelDetail.channel_hex;
    assert.ok(socket.emitted.some((e) => e.event === 'unsubscribe' && e.payload.channel.includes(proposed)));
    assert.ok(socket.emitted.some((e) => e.event === 'subscribe' && e.payload.channel.includes('ch-server')));

    await client.sendMessage({ text: 'again', chatId: 7, channelId: 'ch-server', repliedOn: 'm1', attachments: [{ path: 'p' }] });
    const second = env.of('sendMessageToHelloApi')[1].body;
    assert.equal('channelDetail' in second, false);
    assert.equal(second.chat_id, 7);
    assert.equal(second.replied_on, 'm1');
    assert.equal(second.message_type, 'text-attachment');
});

test('send failure: error surfaced, proposed channel dropped, no result', async () => {
    const { env, client, errors } = await ready({ sendMessageToHelloApi: () => ({ status: 500, json: {} }) });
    await assert.rejects(() => client.sendMessage({ text: 'x' }), /status code 500/);
    assert.equal(errors.at(-1).call, 'sendMessageToHelloApi');
    assert.ok(env.sockets[0].emitted.some((e) => e.event === 'unsubscribe'));
    await assert.rejects(() => client.sendMessage({ text: '  ' }), /needs text/);
});

test('send does not wait forever for a dead socket: the pre-subscribe race times out at the contract value', async () => {
    const env = createEnv({ sendMessageToHelloApi: () => ({ json: { data: { id: 1, channel: 'c', presence_channel: 'p' } } }) });
    const { client } = createClient(env);
    await client.load(); // socket created but never connects
    const sending = client.sendMessage({ text: 'Hi' });
    await env.flush();
    assert.equal(env.timers.at(-1).ms, flow.send.preSubscribeTimeoutMs);
    env.timers.at(-1).fn();
    env.sockets[0].fire('connect');
    assert.equal((await sending).preSubscribed, false);
    assert.equal(env.of('sendMessageToHelloApi').length, 1);
});

test('history: page request shape, hasMore from a full page', async () => {
    const page = Array.from({ length: flow.pageSize }, (_, i) => ({ id: i }));
    const { env, client } = await ready({ getHelloChatHistoryApi: () => ({ json: { data: page } }) });
    const first = await client.fetchHistory('ch-11');
    assert.deepEqual(env.of('getHelloChatHistoryApi')[0].body, { channel: 'ch-11', origin: 'chat', page_size: flow.pageSize, start_from: 1, user_data: {} });
    assert.equal(first.hasMore, true);
    await client.fetchHistory('ch-11', 30);
    assert.equal(env.of('getHelloChatHistoryApi')[1].body.start_from, 31);
});

test('receive: NewPublish events are classified as production does', async () => {
    const { env, events, client } = await ready();
    const socket = env.sockets[0];
    const publish = (message, extra = {}) => socket.fire('NewPublish', { response: { id: 'm-1', timetoken: 't-1', company_id: 77, message, ...extra } });

    publish({ type: 'chat', channel: 'ch-11', new_event: true, content: { text: 'agent says hi' } });
    assert.deepEqual(events.map((e) => e.type), ['unread', 'channel-reopened', 'message', 'typing']);
    assert.equal(events[2].own, false);
    assert.equal(events[2].message.id, 'm-1');
    assert.equal(events[2].message.timetoken, 't-1');

    events.length = 0;
    publish({ type: 'chat', channel: 'ch-11', new_event: true, chat_id: 5, client_sender_id: client.getClientId(), content: {} });
    assert.deepEqual(events.map((e) => [e.type, e.own]), [['channel-reopened', undefined], ['message', true]], 'own echo: no unread');
    events.length = 0;
    publish({ type: 'chat', channel: 'ch-11', new_event: true, chat_id: 5, client_sender_id: 'another-peer', content: {} });
    assert.equal(events.find((e) => e.type === 'message').own, false, 'peer message with a chat_id is not own');

    events.length = 0;
    publish({ type: 'chat', channel: 'ch-11', new_event: true, message_type: 'voice_call', content: { status: 'queued' } });
    assert.ok(!events.some((e) => e.type === 'message'), 'a call record with a status the widget does not list is not shown');
    const shown = flow.socket.newPublish.voiceStatusesShown;
    const ended = flow.socket.newPublish.voiceStatusesEnded;
    client.setActiveChannel('ch-11');
    shown.forEach((status) => {
        events.length = 0;
        publish({ type: 'chat', channel: 'ch-11', new_event: true, message_type: 'voice_call', content: { status } });
        assert.ok(events.some((e) => e.type === 'message'), `call record with status ${status} is shown`);
        assert.equal(events.some((e) => e.type === 'voice-call-ended'), ended.includes(status), `voice-call-ended for ${status}`);
    });
    events.length = 0;
    publish({ type: 'chat', channel: 'ch-other', new_event: true, message_type: 'voice_call', content: { status: ended[0] } });
    assert.ok(!events.some((e) => e.type === 'voice-call-ended'), 'only for the open conversation');
    events.length = 0;
    publish({ type: 'assign', assignee_type: 'agent', assignee_id: 3, channel_details: { channel: 'ch-11' } });
    publish({ type: 'feedback', channel: 'ch-11', new_event: true });
    publish({ type: 'block', channel: 'ch-11', new_event: true, value: 1 });
    assert.deepEqual(events.at(-1), { type: 'blocked', channel: 'ch-11', blocked: true });
    assert.ok(events.some((e) => e.type === 'assigned' && e.assigned_type === 'agent' && e.channel === 'ch-11'));
    assert.ok(events.some((e) => e.type === 'channel-closed'));

    socket.fire('Typing', { channel: 'ch-11', type: 'chat', action: 'typing' });
    assert.deepEqual(events.at(-1), { type: 'typing', channel: 'ch-11', typing: true });
});

test('receive: new-channel subscribes and refetches the list; update swaps the client id and user channel', async () => {
    const { env, events, client } = await ready();
    const socket = env.sockets[0];
    socket.fire('NewPublish', { response: { company_id: 77, message: { type: 'new-channel', channel: 'ch-peer', new_event: true, chat_id: 9 } } });
    await env.flush();
    assert.ok(socket.emitted.some((e) => e.event === 'subscribe' && e.payload.channel.includes('ch-peer')));
    assert.equal(env.of('getAllChannels').length, 2);

    socket.fire('NewPublish', { response: { company_id: 77, message: { type: 'update', channel: 'ch-comp-77-client-1', new_event: true, client_id: 'client-2' } } });
    assert.equal(client.getClientId(), 'client-2');
    assert.ok(socket.emitted.some((e) => e.event === 'unsubscribe' && e.payload.channel.includes('ch-comp-77-client-1')));
    assert.ok(socket.emitted.some((e) => e.event === 'subscribe' && e.payload.channel.includes('ch-comp-77-client-2')));
    assert.ok(events.some((e) => e.type === 'client-id-changed'));
});

test('reconnect: channels are re-subscribed on connect and the UI is told to refetch the open thread', async () => {
    const { env, events, client } = await ready();
    const socket = env.sockets[0];
    client.setActiveChannel('ch-11');
    socket.fire('disconnect');
    assert.equal(client.getState().connected, false);
    const before = socket.emitted.length;
    socket.fire('connect');
    socket.fireManager('reconnect');
    assert.ok(socket.emitted.slice(before).some((e) => e.event === 'subscribe' && e.payload.channel.includes('ch-default')));
    assert.deepEqual(events.at(-1), { type: 'reconnected', channel: 'ch-11' });
    socket.fire('connect_error', new Error('boom'));
    assert.equal(client.getState().connected, false);
});

// ---------- the remaining calls ----------

test('typing is sent once per burst on the typing event channel', async () => {
    const { env, client } = await ready();
    const socket = env.sockets[0];
    client.setTyping('ch-11', true);
    client.setTyping('ch-11', true);
    client.setTyping('ch-11', false);
    const typing = socket.emitted.filter((e) => e.event === 'typing' || e.event === 'not-typing');
    assert.deepEqual(typing, [
        { event: 'typing', payload: { channel: 'ev-77-typing', data: { action: 'typing', channel: 'ch-11' } } },
        { event: 'not-typing', payload: { channel: 'ev-77-typing', data: { action: 'not-typing', channel: 'ch-11' } } },
    ]);
});

test('upload, client details, read receipt and feedback use the contract requests', async () => {
    const { env, client } = await ready({
        uploadAttachmentToHello: () => ({ json: { data: { path: 'https://files.example.test/a.png' } } }),
        saveClientDetails: () => ({ json: { data: { Name: 'Asha', Email: null, Phonenumber: null } } }),
        deleteReadReceipt: () => ({ json: { ok: true } }),
        submitFeedback: () => ({ json: { ok: true } }),
    });
    await client.uploadAttachment({ name: 'a.png' });
    const upload = env.of('uploadAttachmentToHello')[0];
    assert.equal(new URL(upload.url).search, '?type=chat&inbox_id=5');
    assert.deepEqual(upload.form.fields, { attachment: { name: 'a.png' } });
    assert.equal('content-type' in upload.headers, false, 'the runtime sets the multipart boundary');

    assert.deepEqual(await client.saveClientDetails({ name: 'Asha' }), { Name: 'Asha', Email: null, Phonenumber: null });
    assert.equal(new URL(env.of('saveClientDetails')[0].url).pathname, '/v2/client/client-1');
    assert.deepEqual(env.of('saveClientDetails')[0].body, { name: 'Asha', user_data: {} });

    await client.markRead('ch-11');
    assert.equal(new URL(env.of('deleteReadReceipt')[0].url).pathname, '/read-receipt/ch-11');
    await client.submitFeedback({ feedbackMsg: 'ok', rating: 'good', token: 'tk', id: 4 });
    assert.deepEqual(env.of('submitFeedback')[0].body, { feedback_msg: 'ok', rating: 'good', token: 'tk', type: 'post-feedback', id: 4, user_data: {} });
});

test('an API error on any later call is reported and rejected', async () => {
    const { client, errors } = await ready({ getHelloChatHistoryApi: () => ({ status: 403, json: { message: 'Unauthorized' } }) });
    await assert.rejects(() => client.fetchHistory('ch-11'), /Unauthorized/);
    assert.equal(errors.at(-1).status, 403);
});

test('widget merge parameters are sent only when both are configured', async () => {
    const one = await ready({}, { mergeParams: { flow_origin: 'whatsapp' } });
    assert.equal('flow_origin' in one.env.of('getAllChannels')[0].body, false);
    const both = await ready({}, { mergeParams: { flow_origin: 'whatsapp', integration: 'i1' } });
    assert.equal(both.env.of('getAllChannels')[0].body.integration, 'i1');
});

// ---------- the current chat: later messages continue it ----------

test('the second and every later message go to the chat the first one opened (no new chat, no channelDetail)', async () => {
    const { env, client } = await ready({ sendMessageToHelloApi: () => ({ json: { data: { id: 7, channel: 'ch-server', presence_channel: 'presence-1', uuid: 'client-k' } } }) });
    assert.deepEqual(client.getState().currentChat, { chatId: null, channelId: null });
    await client.sendMessage({ text: 'hiii' });
    assert.deepEqual(client.getState().currentChat, { chatId: 7, channelId: 'ch-server' });
    await client.sendMessage({ text: 'aur' });
    await client.sendMessage({ text: 'dsfdfdf' });
    const [first, second, third] = env.of('sendMessageToHelloApi').map((request) => request.body);
    assert.equal(first.chat_id, null);
    assert.ok(first.channelDetail, 'only the first message starts a chat');
    [second, third].forEach((body) => {
        assert.equal(body.chat_id, 7);
        assert.equal('channelDetail' in body, false);
    });
    assert.notEqual(env.of('sendMessageToHelloApi')[1].headers.authorization, 'wtoken:anon-1', 'later sends use the known client id, not the anonymous one');
});

test('a new chat is explicit (newChat or startNewChat), and openChat continues an existing one', async () => {
    let n = 0;
    const { env, client } = await ready({ sendMessageToHelloApi: () => ({ json: { data: { id: ++n, channel: `ch-${n}`, presence_channel: 'presence-1' } } }) });
    await client.sendMessage({ text: 'a' });
    await client.sendMessage({ text: 'b', newChat: true });
    assert.deepEqual(client.getState().currentChat, { chatId: 2, channelId: 'ch-2' });
    client.startNewChat();
    await client.sendMessage({ text: 'c' });
    client.openChat({ chatId: 1, channelId: 'ch-1' });
    await client.sendMessage({ text: 'd' });
    const bodies = env.of('sendMessageToHelloApi').map((request) => request.body);
    assert.deepEqual(bodies.map((body) => Boolean(body.channelDetail)), [true, true, true, false]);
    assert.equal(bodies[3].chat_id, 1);
    assert.throws(() => client.openChat({ chatId: 1 }), /chatId and channelId/);
});

test('a failed send does not change the current chat', async () => {
    let fail = false;
    const { client } = await ready({ sendMessageToHelloApi: () => (fail ? { status: 500, json: {} } : { json: { data: { id: 7, channel: 'ch-server', presence_channel: 'p' } } }) });
    await client.sendMessage({ text: 'ok' });
    fail = true;
    await assert.rejects(() => client.sendMessage({ text: 'x' }));
    assert.deepEqual(client.getState().currentChat, { chatId: 7, channelId: 'ch-server' });
});

// ---------- voice calling ----------

function fakeWebrtc() {
    const log = { created: [], called: [], handlers: {}, closed: 0 };
    const factory = (token, environment) => {
        log.created.push({ token, environment });
        return {
            on: (event, fn) => { log.handlers[event] = fn; },
            call: async (callToken) => { log.called.push(callToken); },
            close: () => { log.closed += 1; },
        };
    };
    return { factory, log };
}
function fakeCall(type) {
    const handlers = {};
    const done = [];
    return { type, id: 'call-1', on: (event, fn) => { handlers[event] = fn; }, accept: () => done.push('accept'), hang: () => done.push('hang'), mute: () => done.push('mute'), unmute: () => done.push('unmute'), fire: (event, data) => handlers[event]?.(data), done };
}
const voiceRoutes = {
    initializeHelloChat: () => ({ json: widgetInfo({ voice_call_widget: true }) }),
    getClientToken: () => ({ json: { data: { jwt_token: 'rtc-client-token' } } }),
    sendMessageToHelloApi: () => ({ json: { data: { id: 7, channel: 'ch-server', presence_channel: 'p', call_jwt_token: 'call-token-1' } } }),
};

test('voice off in the dashboard: no client token request, not ready, startVoiceCall refuses', async () => {
    const rtc = fakeWebrtc();
    const { env, client } = await ready({}, { webrtc: rtc.factory });
    assert.equal(env.of('getClientToken').length, 0);
    assert.deepEqual([client.getState().voice.enabled, client.getState().voice.ready], [false, false]);
    await assert.rejects(() => client.startVoiceCall(), /off for this widget/);
    assert.equal(rtc.log.created.length, 0);
});

test('voice on: client token fetched on load, a call sends a voice_call message and dials with its call token', async () => {
    const rtc = fakeWebrtc();
    let microphone = 0;
    const env = createEnv(voiceRoutes);
    env.deps.requestMicrophone = async () => { microphone += 1; };
    const { client, events } = createClient(env, { webrtc: rtc.factory });
    await client.load();
    env.sockets[0]?.fire('connect');
    await env.flush();
    assert.match(env.of('getClientToken')[0].headers.authorization, /^wtoken:.+/);
    assert.deepEqual(rtc.log.created, [{ token: 'rtc-client-token', environment: 'test' }]);
    assert.deepEqual([client.getState().voice.enabled, client.getState().voice.ready, client.getState().voice.state], [true, true, 'idle']);

    await client.startVoiceCall();
    assert.equal(microphone, 1, 'microphone permission asked before anything is sent');
    const body = env.of('sendMessageToHelloApi')[0].body;
    assert.equal(body.message_type, 'voice_call');
    assert.deepEqual(rtc.log.called, ['call-token-1']);
    assert.deepEqual([client.getState().voice.state, client.getState().voice.direction], ['ringing', 'outgoing']);
    await assert.rejects(() => client.startVoiceCall(), /already in progress/);

    const call = fakeCall('outgoing-call');
    rtc.log.handlers.call(call);
    call.fire('connected', { id: 'stream' });
    assert.equal(client.getState().voice.state, 'connected');
    assert.ok(events.some((event) => event.type === 'voice-connected' && event.mediaStream.id === 'stream'));
    client.toggleMute();
    call.fire('mute', {});
    assert.equal(client.getState().voice.muted, true);
    client.toggleMute();
    client.endCall();
    assert.deepEqual(call.done, ['mute', 'unmute', 'hang']);
    call.fire('ended', {});
    assert.deepEqual([client.getState().voice.state, client.getState().voice.direction], ['idle', null]);
});

test('voice: an incoming call rings, can be answered or rejected; a call error is reported and resets', async () => {
    const rtc = fakeWebrtc();
    const { client, events, errors } = await ready(voiceRoutes, { webrtc: rtc.factory });
    const call = fakeCall('incoming-call');
    rtc.log.handlers.call(call);
    assert.deepEqual([client.getState().voice.state, client.getState().voice.direction, client.getState().voice.callId], ['ringing', 'incoming', 'call-1']);
    assert.ok(events.some((event) => event.type === 'voice-play-ringtone'));
    client.answerCall();
    call.fire('answered', {});
    assert.equal(client.getState().voice.state, 'connected');
    client.rejectCall();
    assert.deepEqual(call.done, ['accept', 'hang']);
    call.fire('error', { message: 'media failed' });
    assert.equal(client.getState().voice.state, 'idle');
    assert.match(errors.at(-1).message, /media failed/);
});

test('voice on but not usable: no library, denied microphone, missing call token are all reported, never faked', async () => {
    const noLibrary = await ready(voiceRoutes);
    assert.deepEqual([noLibrary.client.getState().voice.enabled, noLibrary.client.getState().voice.ready], [true, false]);
    assert.match(noLibrary.client.getState().voice.reason, /msg91-webrtc-call/);
    assert.equal(noLibrary.env.of('getClientToken').length, 0);

    const rtc = fakeWebrtc();
    const env = createEnv({ ...voiceRoutes, sendMessageToHelloApi: () => ({ json: { data: { id: 7, channel: 'c', presence_channel: 'p' } } }) });
    let allow = false;
    env.deps.requestMicrophone = async () => { if (!allow) throw new Error('Permission denied'); };
    const { client } = createClient(env, { webrtc: rtc.factory });
    await client.load();
    env.sockets[0]?.fire('connect');
    await env.flush();
    await assert.rejects(() => client.startVoiceCall(), /Permission denied/);
    assert.equal(env.of('sendMessageToHelloApi').length, 0, 'nothing is sent when the microphone is refused');
    allow = true;
    await assert.rejects(() => client.startVoiceCall(), /no call_jwt_token/);
    assert.deepEqual(rtc.log.called, []);
    assert.equal(client.getState().voice.state, 'idle');

    const failing = await ready({ ...voiceRoutes, getClientToken: () => ({ status: 500, json: {} }) }, { webrtc: fakeWebrtc().factory });
    assert.equal(failing.client.getState().phase, 'load-error');
});

// ---------- video call: a meeting link sent by the agent ----------

test('video call: the agent\'s meeting link is reported with its expiry, live and from history', async () => {
    const { videoCallInfo } = await import(path.join(REPO_ROOT, 'templates/hello-chat-client.js'));
    const video = contract.messageContent.videoCall;
    assert.equal(video.messageType, 'video_call');
    const { env, events } = await ready();
    const future = Date.now() + 10 * 60 * 1000;
    const message = { type: 'chat', channel: 'ch-11', new_event: true, message_type: video.messageType, content: { [video.linkField]: 'https://meet.example.test/room-1', [video.expiryField]: future } };
    env.sockets[0].fire('NewPublish', { response: { id: 'm-9', timetoken: 't-9', company_id: 77, message } });
    const event = events.find((e) => e.type === 'video-call');
    assert.deepEqual(event, { type: 'video-call', channel: 'ch-11', messageId: 'm-9', link: 'https://meet.example.test/room-1', expiresAt: future, expired: false });
    assert.ok(events.some((e) => e.type === 'message' && e.message.id === 'm-9'), 'it is also delivered as a normal message');

    assert.deepEqual(videoCallInfo(message, future + 1), { link: 'https://meet.example.test/room-1', expiresAt: future, expired: true });
    assert.deepEqual(videoCallInfo({ message_type: 'video_call', content: { text: 'https://meet.example.test/x' } }), { link: 'https://meet.example.test/x', expiresAt: null, expired: false });
    assert.equal(videoCallInfo({ message_type: 'text', content: { text: 'hi' } }), null);
    assert.equal(videoCallInfo(null), null);
});

test('video is not offered as a call the visitor starts: no such method, and voice sends voice_call only', async () => {
    const { client } = await ready();
    assert.equal(typeof client.startVideoCall, 'undefined');
    assert.ok(contract.helloFlow.send.messageTypes.includes('voice_call'));
    assert.equal(contract.helloFlow.send.messageTypes.includes('video_call'), false, 'the widget never sends a video_call message');
});
