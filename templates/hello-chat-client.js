// MSG91 Hello chat client: the backend side of the chat widget (branch test) with no UI.
// Framework-neutral, no dependencies of its own. Copy it into a project and build any UI on
// its state, events and methods. It renders nothing and imports nothing.
//
// Everything it sends and reads is in references/generated/api-contract.md. Do not add an
// endpoint, header, payload key, response field or socket event that is not there.
//
// Widget settings are never written into code: load() asks widget-info every time.

// Contract functions this file implements, and the ones it deliberately leaves out.
// validate.mjs fails when production gains a call that is in neither list.
export const IMPLEMENTED_CALLS = [
    'getRoutingRegion',
    'initializeHelloChat',
    'registerAnonymousUser',
    'getAllChannels',
    'getJwtToken',
    'getGreetingQuestions',
    'getAgentTeamApi',
    'getHelloChatHistoryApi',
    'sendMessageToHelloApi',
    'uploadAttachmentToHello',
    'saveClientDetails',
    'deleteReadReceipt',
    'submitFeedback',
    'getClientToken',
];
export const NOT_IMPLEMENTED_CALLS = {
    getFullMessageApi: 'truncated-message expansion; its response parsing lives in a UI helper',
    getFullMessageV3Api: 'truncated-message expansion (v3)',
    getCallToken: 'voice calling (WebRTC); no caller in production either',
    addDomainToHello: 'domain and page-event tracking driven by the embed script',
    subscribeForFCMPushNotification: 'mobile SDK push registration',
};

const SOCKET_OPTIONS = { transports: ['websocket', 'polling'], reconnection: true, timeout: 20000, autoConnect: true };
const PAGE_SIZE = 30;
const PRE_SUBSCRIBE_TIMEOUT_MS = 2000;
// Statuses of a voice_call record that the widget shows as a message, and those that end the call.
const VOICE_STATUSES_SHOWN = ['ringing', 'in-progress', 'completed', 'complete', 'ended', 'no_answer', 'failed', 'busy', 'canceled', 'cancelled', 'rejected'];
const VOICE_STATUSES_ENDED = ['completed', 'complete', 'ended'];

export class HelloApiError extends Error {
    constructor(call, status, message, body) {
        super(message);
        this.name = 'HelloApiError';
        this.call = call; // which API function failed
        this.status = status; // HTTP status, or 0 when the request never got an answer
        this.body = body;
    }
}

function memoryStorage() {
    const map = new Map();
    return {
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
    };
}

// Browser storage can throw inside third-party iframes and in-app webviews; fall back to memory.
function safeStorage(storage) {
    const memory = memoryStorage();
    const attempt = (fn, fallback) => {
        try {
            return fn(storage);
        } catch {
            return fallback(memory);
        }
    };
    if (!storage) {
        return memory;
    }
    return {
        getItem: (key) => attempt((s) => s.getItem(key), (m) => m.getItem(key)),
        setItem: (key, value) => attempt((s) => s.setItem(key, value), (m) => m.setItem(key, value)),
        removeItem: (key) => attempt((s) => s.removeItem(key), (m) => m.removeItem(key)),
    };
}

// A video call in Hello chat is a meeting link the agent sends as a message of type "video_call".
// The widget shows a join button that opens the link in a new tab and disables it after expiry.
// Returns null for any other message. Works for messages from events and from fetchHistory().
export function videoCallInfo(message, now = Date.now()) {
    if (message?.message_type !== 'video_call') {
        return null;
    }
    const content = message.content && typeof message.content === 'object' ? message.content : {};
    const link = (typeof message.content === 'string' ? message.content : content.text) || null;
    const expiresAt = content.expiration_time || null;
    return { link, expiresAt, expired: Boolean(expiresAt) && expiresAt - now <= 0 };
}

export function createHelloChatClient(options) {
    if (!options?.widgetToken) {
        throw new Error('widgetToken is required');
    }
    if (!options.helloHostUrl || !options.socketUrl) {
        throw new Error('helloHostUrl and socketUrl are required (the widget takes them from its build environment)');
    }
    const deps = {
        fetch: (...args) => globalThis.fetch(...args),
        io: options.io, // socket.io-client's io(url, options); the host project supplies it
        // Voice calling only: the default export of the `msg91-webrtc-call` package, and a way to
        // ask for the microphone. Without `webrtc` the client works, with voice unavailable.
        webrtc: options.webrtc,
        requestMicrophone: async () => {
            const stream = await globalThis.navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((track) => track.stop()); // permission only
        },
        storage: globalThis.localStorage,
        setTimeout: (...args) => globalThis.setTimeout(...args),
        clearTimeout: (...args) => globalThis.clearTimeout(...args),
        randomUUID: () => globalThis.crypto.randomUUID(),
        FormData: globalThis.FormData,
        ...options.deps,
    };
    if (typeof deps.io !== 'function') {
        throw new Error('io is required: pass socket.io-client\'s io function');
    }
    const storage = safeStorage(deps.storage);
    const widgetToken = String(options.widgetToken);
    const user = { ...options.user }; // unique_id, mail, number, name, user_jwt_token

    // ---- storage: the same keys and namespaces the widget uses ----
    // Keys are prefixed with "<widgetToken>" or "<widgetToken>_<unique_id>", so a logged-in user
    // and a logged-out visitor on the same browser keep separate client ids.
    const prefix = () => (user.unique_id ? `${widgetToken}_${user.unique_id}` : widgetToken);
    const get = (key) => storage.getItem(`${prefix()}_${key}`);
    const set = (key, value) => storage.setItem(`${prefix()}_${key}`, value);
    const clientId = () => get('k_clientId') || get('a_clientId');

    // ---- state the UI reads ----
    let state = {
        phase: 'idle', // idle | loading | ready | load-error
        error: null,
        widgetInfo: null, // the widget-info response, as returned
        client: { uuid: null, unique_id: null, presence_channel: null, name: null, number: null, mail: null },
        channels: [], // the channel list, as returned
        hasChats: false,
        greeting: null,
        agentTeams: null,
        connected: false,
        // The chat that messages go to. Set by the first send and by openChat(); the widget keeps
        // the same pair (currentChatId, currentChannelId) and reuses it for every later message.
        currentChat: { chatId: null, channelId: null },
        // Voice calling. `enabled` is the dashboard setting; `ready` means a call can be started.
        voice: { enabled: false, ready: false, reason: null, state: 'idle', direction: null, muted: false, callId: null },
    };
    const setState = (patch) => {
        state = { ...state, ...patch };
        options.onChange?.(state);
    };
    const emit = (event) => options.onEvent?.(event);
    const report = (error) => {
        options.onError?.(error);
        return error;
    };

    // ---- region routing ----
    let regionUrl = '';
    let regionSocketUrl = '';
    const helloHost = () => (regionUrl || options.helloHostUrl).replace(/\/+$/, '');
    const socketHost = () => regionSocketUrl || options.socketUrl;

    // ---- HTTP ----
    const widgetAuth = () => widgetToken;
    const clientAuth = () => `${widgetToken}:${clientId()}`;
    const optionalClientAuth = () => (clientId() ? clientAuth() : widgetToken);

    function userData() {
        const data = {};
        Object.entries(user).forEach(([key, value]) => {
            if (value && key !== 'name') {
                data[key] = value;
            }
        });
        return data;
    }

    function mergeParams() {
        const { flow_origin, integration } = options.mergeParams || {};
        return flow_origin && integration ? { flow_origin, integration } : {};
    }

    async function request(call, method, path, { authorization, body, query, form } = {}) {
        const url = new URL(`${helloHost()}${path}`);
        Object.entries(query || {}).forEach(([key, value]) => url.searchParams.set(key, value));
        const headers = { authorization };
        if (body !== undefined) {
            headers['content-type'] = 'application/json';
        }
        let response;
        try {
            response = await deps.fetch(url.toString(), {
                method,
                headers,
                body: form || (body !== undefined ? JSON.stringify(body) : undefined),
            });
        } catch (error) {
            throw new HelloApiError(call, 0, error?.message || 'Network error', null);
        }
        let parsed = null;
        try {
            parsed = await response.json();
        } catch {
            parsed = null;
        }
        if (!response.ok) {
            const message = typeof parsed?.message === 'string' ? parsed.message : `Request failed with status code ${response.status}`;
            throw new HelloApiError(call, response.status, message, parsed);
        }
        return parsed;
    }

    // Runs an API step; a failure is reported to onError and rethrown. Nothing is swallowed.
    async function run(promise) {
        try {
            return await promise;
        } catch (error) {
            throw report(error);
        }
    }

    // ---- socket ----
    let socket = null;
    let socketUrlInUse = null;
    let jwtToken = null;
    let subscribed = [];
    let pendingOnConnect = [];
    let typingSent = false;
    let activeChannel = null;

    function connectSocket(token) {
        const url = socketHost();
        if (socket && socketUrlInUse === url) {
            return;
        }
        if (socket) {
            socket.disconnect(); // region changed: rebuild the transport, keep the channels
        }
        jwtToken = token;
        socketUrlInUse = url;
        socket = deps.io(url, { auth: { token }, ...SOCKET_OPTIONS });
        socket.on('connect', () => {
            setState({ connected: true });
            if (subscribed.length) {
                socket.emit('subscribe', { channel: subscribed.filter(Boolean) }, () => {});
            }
            const queued = pendingOnConnect;
            pendingOnConnect = [];
            queued.forEach((fn) => fn());
        });
        socket.on('disconnect', () => setState({ connected: false }));
        socket.on('connect_error', (error) => {
            setState({ connected: false });
            report(new HelloApiError('socket', 0, error?.message || 'Socket connection error', null));
        });
        // Automatic reconnect: messages sent meanwhile are not replayed, so refetch the open thread.
        socket.io.on('reconnect', () => emit({ type: 'reconnected', channel: activeChannel }));
        socket.on('NewPublish', handleNewPublish);
        socket.on('Typing', handleTyping);
    }

    function subscribe(channels) {
        const fresh = channels.filter((channel) => channel && !subscribed.includes(channel));
        if (!fresh.length) {
            return Promise.resolve({ message: 'No new channels to subscribe' });
        }
        if (!socket) {
            return Promise.reject(new Error('Socket instance does not exist'));
        }
        return new Promise((resolve) => {
            const doSubscribe = () => {
                const stillNew = fresh.filter((channel) => !subscribed.includes(channel));
                subscribed.push(...stillNew);
                socket.emit('subscribe', { channel: stillNew }, resolve);
            };
            if (state.connected) {
                doSubscribe();
            } else {
                pendingOnConnect.push(doSubscribe);
            }
        });
    }

    function unsubscribe(channels) {
        subscribed = subscribed.filter((channel) => !channels.includes(channel));
        if (socket && state.connected) {
            socket.emit('unsubscribe', { channel: channels }, () => {});
        }
    }

    function userChannel(companyId, id) {
        return `ch-comp-${companyId}-${id}`;
    }

    function subscribeKnownChannels() {
        const channels = [];
        const companyId = state.widgetInfo?.company_id;
        if (companyId && clientId()) {
            channels.push(userChannel(companyId, clientId()));
        }
        channels.push(...state.channels.map((channel) => channel?.channel).filter(Boolean));
        channels.push(...(state.widgetInfo?.event_channels || []).filter(Boolean));
        if (channels.length) {
            subscribe(channels).catch(report);
        }
    }

    function handleNewPublish(data) {
        const response = data?.response || {};
        const message = response.message;
        if (!message) {
            return;
        }
        if (response.timetoken) {
            message.timetoken = response.timetoken;
        }
        const id = response.id || message.id || response.timetoken;
        const own = Boolean(message.chat_id) && (!message.client_sender_id || message.client_sender_id === clientId());
        const channel = message.channel;

        if (message.new_event && (message.type === 'chat' || message.type === 'feedback') && !own) {
            emit({ type: 'unread', channel });
        }
        switch (message.type) {
            case 'chat':
                if (!message.new_event) {
                    return;
                }
                emit({ type: 'channel-reopened', channel });
                if (message.message_type === 'voice_call') {
                    // Call records are shown only once the call has a reportable status.
                    if (VOICE_STATUSES_SHOWN.includes(message.content?.status)) {
                        emit({ type: 'message', channel, own, message: { ...message, id } });
                        emit({ type: 'unread', channel });
                    }
                    if (VOICE_STATUSES_ENDED.includes(message.content?.status) && channel === activeChannel) {
                        emit({ type: 'voice-call-ended', channel }); // the widget reloads the open thread here
                    }
                    return;
                }
                emit({ type: 'message', channel, own, message: { ...message, id } });
                if (message.message_type === 'video_call') {
                    // The agent started a meeting: the UI offers to join it (open the link in a new tab).
                    emit({ type: 'video-call', channel, messageId: id, ...videoCallInfo(message) });
                }
                if (!own) {
                    emit({ type: 'typing', channel, typing: false });
                }
                return;
            case 'assign':
                emit({
                    type: 'assigned',
                    channel: message.channel_details?.channel,
                    assigned_type: message.assignee_type,
                    assignee_id: message.assignee_id,
                });
                return;
            case 'feedback':
                if (message.new_event) {
                    emit({ type: 'message', channel, own: false, message: { ...message, id } });
                    emit({ type: 'channel-closed', channel });
                }
                return;
            case 'block':
                if (message.new_event && channel) {
                    emit({ type: 'blocked', channel, blocked: Boolean(message.value) });
                }
                return;
            case 'new-channel':
                if (message.new_event && channel) {
                    subscribe([channel]).catch(() => undefined);
                    emit({ type: 'channel-added', channel, message });
                    fetchChannels().catch(() => undefined); // already reported through onError
                }
                return;
            case 'update':
                // The server replaced this visitor's client id.
                if (message.new_event && message.client_id) {
                    set(get('k_clientId') ? 'k_clientId' : 'a_clientId', message.client_id);
                    unsubscribe([channel]);
                    subscribe([userChannel(response.company_id, message.client_id)]).catch(report);
                    emit({ type: 'client-id-changed', clientId: message.client_id });
                }
                return;
            default:
        }
    }

    function handleTyping(data) {
        const { channel, type, action } = data || {};
        if (type === 'chat' && (action === 'typing' || action === 'not-typing')) {
            emit({ type: 'typing', channel, typing: action === 'typing' });
        }
    }

    // ---- API steps ----

    async function resolveRegion() {
        // Non-fatal in production: when it fails the configured hosts are used.
        try {
            const data = await request('getRoutingRegion', 'POST', '/routing-region/', { authorization: widgetAuth(), body: { user_data: userData() } });
            const changed = (data?.region_url && data.region_url !== regionUrl) || (data?.socket_url && data.socket_url !== regionSocketUrl);
            regionUrl = data?.region_url || regionUrl;
            regionSocketUrl = data?.socket_url || regionSocketUrl;
            if (changed && socket && jwtToken) {
                connectSocket(jwtToken);
            }
        } catch (error) {
            report(error);
        }
    }

    async function fetchChannels() {
        const widgetId = widgetToken;
        const lastUniqueIdKey = `${widgetId}_last_unique_id`;
        const lastUniqueId = storage.getItem(lastUniqueIdKey);
        // Merging anonymous and known chats: on first login send the logged-out visitor's client
        // id; after logout send the last logged-in user's.
        let anonClientUuid = null;
        if (!user.unique_id) {
            if (lastUniqueId) {
                anonClientUuid = storage.getItem(`${widgetId}_${lastUniqueId}_k_clientId`);
            }
        } else if (!lastUniqueId) {
            anonClientUuid = storage.getItem(`${widgetId}_k_clientId`) || storage.getItem(`${widgetId}_a_clientId`);
        }
        const hasIdentity = Boolean(user.unique_id || user.mail || user.number);
        const wasAnonymous = !get('k_clientId') && Boolean(get('a_clientId'));
        const data = await run(request('getAllChannels', 'POST', '/pubnub-channels/list/', {
            authorization: optionalClientAuth(),
            body: {
                name: user.name,
                mail: user.mail,
                number: user.number,
                unique_id: user.unique_id,
                user_data: userData(),
                ...(anonClientUuid ? { anon_client_uuid: anonClientUuid } : {}),
                ...mergeParams(),
            },
        }));
        if (data?.uuid) {
            if (hasIdentity) {
                if (user.unique_id) {
                    if (user.unique_id !== lastUniqueId) {
                        storage.setItem(lastUniqueIdKey, user.unique_id);
                    }
                    storage.setItem(`${widgetId}_k_clientId`, data.uuid);
                    storage.setItem(`${widgetId}_a_clientId`, data.uuid);
                }
                set('k_clientId', data.uuid);
            } else {
                set(wasAnonymous ? 'a_clientId' : 'k_clientId', data.uuid);
            }
        }
        const channels = data?.channels || [];
        setState({
            channels,
            // A list with no real chats still has one channel whose id is null.
            hasChats: !(channels.length === 0 || (channels.length === 1 && channels[0]?.id === null)),
            client: {
                uuid: data?.uuid ?? state.client.uuid,
                unique_id: data?.unique_id ?? state.client.unique_id,
                presence_channel: data?.presence_channel ?? state.client.presence_channel,
                // customer_name is a generated name unless pseudo_name is strictly false.
                name: (data?.pseudo_name === false ? data?.customer_name : undefined) ?? state.client.name,
                number: data?.customer_number ?? state.client.number,
                mail: data?.customer_mail ?? state.client.mail,
            },
        });
        if (socket) {
            subscribeKnownChannels();
        }
        return data;
    }

    // Runs the widget's init sequence. Call it every time the chat is mounted or opened afresh.
    async function load() {
        setState({ phase: 'loading', error: null });
        try {
            await resolveRegion(); // must be first: every later call is region-locked
            const widgetInfo = await run(request('initializeHelloChat', 'POST', '/widget-info/', { authorization: widgetAuth(), body: { user_data: userData() } }));
            if (!widgetInfo) {
                throw report(new HelloApiError('initializeHelloChat', 200, 'widget-info returned no data', widgetInfo));
            }
            if (widgetInfo.demo_widget) {
                throw report(new HelloApiError('initializeHelloChat', 200, 'This widget is a demo (trial bot) widget, which this client does not implement', null));
            }
            setState({ widgetInfo });

            let registeredAnonymously = false;
            if (!clientId() && !user.unique_id && !user.mail && !user.number) {
                const anonymous = await run(request('registerAnonymousUser', 'POST', '/anonymous-client-details/', { authorization: widgetAuth(), body: {} }));
                if (anonymous?.data?.uuid) {
                    set('a_clientId', anonymous.data.uuid);
                }
                registeredAnonymously = true;
            } else {
                await fetchChannels();
            }

            const jwt = await run(request('getJwtToken', 'GET', '/jwt-token/', { authorization: clientAuth() }));
            const token = jwt?.data?.jwt_token;
            if (!token) {
                throw report(new HelloApiError('getJwtToken', 200, 'jwt-token returned no token', jwt));
            }
            set('JwtTokenForSocket', token);
            connectSocket(token);
            subscribeKnownChannels();

            if (widgetInfo.bot_type === 'lex' || widgetInfo.bot_type === 'chatgpt') {
                const lex = widgetInfo.bot_type === 'lex';
                const greeting = await run(request(
                    'getGreetingQuestions',
                    lex ? 'POST' : 'GET',
                    lex ? '/chat-bot/welcome/get-welcome/' : '/chat-gpt/greeting/',
                    {
                        authorization: optionalClientAuth(),
                        ...(lex
                            ? { body: { company_id: widgetInfo.company_id, bot_id: widgetInfo.bot_id } }
                            : { query: { company_id: widgetInfo.company_id, bot_id: widgetInfo.bot_id } }),
                    }
                ));
                setState({ greeting: greeting?.data ?? null });
            }

            // Not awaited in production either; a failure is still reported.
            request('getAgentTeamApi', 'POST', '/agent-team/', { authorization: clientAuth(), body: { user_data: userData() } })
                .then((agentTeams) => setState({ agentTeams }))
                .catch(report);

            if (registeredAnonymously) {
                await fetchChannels();
            }
            await setupVoice(widgetInfo);
            setState({ phase: 'ready' });
        } catch (error) {
            setState({ phase: 'load-error', error: error?.message || 'Failed to initialize Hello chat' });
        }
        return state;
    }

    // One page of a thread, newest first as the API returns it. `skip` = messages already loaded.
    async function fetchHistory(channelId, skip = 0) {
        const data = await run(request('getHelloChatHistoryApi', 'POST', '/get-history/', {
            authorization: clientAuth(),
            body: { channel: channelId, origin: 'chat', page_size: PAGE_SIZE, start_from: skip + 1 || 1, user_data: userData() },
        }));
        const messages = data?.data || [];
        return { messages, hasMore: messages.length === PAGE_SIZE, raw: data };
    }

    // Sends a message to the current chat (state.currentChat). The first message starts a chat and
    // makes it current; every later call continues it, exactly as the widget does. Starting another
    // chat is explicit: pass newChat: true (teamId optional) or call startNewChat() first. To send
    // to a specific existing chat pass its chatId and channelId (channels[].id, channels[].channel).
    async function sendMessage({ text = '', attachments = null, chatId = null, channelId = null, teamId = null, repliedOn, widgetMsgId, newChat = false, voiceCall = false } = {}) {
        if (!voiceCall && !String(text).trim() && !(attachments?.length > 0)) {
            throw new Error('A message needs text or at least one attachment');
        }
        if (newChat) {
            chatId = null;
            channelId = null;
        } else if (chatId == null && channelId == null) {
            ({ chatId, channelId } = state.currentChat);
        }
        const messageId = widgetMsgId || deps.randomUUID().replace(/-/g, '').slice(0, 24);
        const isNewChat = !chatId && !channelId;
        const proposedChannel = isNewChat ? `ch-comp-${state.widgetInfo?.company_id || ''}.${deps.randomUUID().replace(/-/g, '')}` : '';
        const channelDetail = !chatId
            ? {
                call_enabled: null,
                uuid: state.client.uuid,
                unique_id: state.client.unique_id,
                country: null,
                pseudo_name: state.client.name ? false : null,
                presence_channel: state.client.presence_channel,
                country_iso2: null,
                chatInputSubmitted: false,
                is_blocked: null,
                customer_name: state.client.name || null,
                customer_number: state.client.number || null,
                customer_mail: state.client.mail || null,
                team_id: teamId || null,
                new: true,
                channel_hex: proposedChannel || channelId || undefined,
            }
            : undefined;

        // A new chat proposes its own channel id, so subscribe before sending: a fast reply would
        // otherwise go to a channel nobody listens on. A dead socket must not block the send.
        let preSubscribed = false;
        if (proposedChannel) {
            let timer;
            preSubscribed = await Promise.race([
                subscribe([proposedChannel]).then(() => true).catch(() => false),
                new Promise((resolve) => {
                    timer = deps.setTimeout(() => resolve(false), PRE_SUBSCRIBE_TIMEOUT_MS);
                }),
            ]);
            deps.clearTimeout(timer);
        }

        let messageType = voiceCall ? 'voice_call' : 'text';
        if (attachments?.length > 0) {
            messageType = text === '' ? 'attachment' : 'text-attachment';
        }
        let data;
        try {
            const response = await run(request('sendMessageToHelloApi', 'POST', '/v2/send/', {
                authorization: clientAuth(),
                body: {
                    type: 'widget',
                    widget_msg_id: messageId,
                    message_type: messageType,
                    content: { text, attachment: attachments || [] },
                    ...(channelDetail ? { channelDetail: { ...channelDetail, ...mergeParams() } } : {}),
                    chat_id: chatId || null,
                    ...(repliedOn ? { replied_on: repliedOn } : {}),
                    user_data: userData(),
                    sessionVariables: options.variables || {},
                },
            }));
            data = response?.data;
            if (!data) {
                throw report(new HelloApiError('sendMessageToHelloApi', 200, 'send returned no data', response));
            }
        } catch (error) {
            if (proposedChannel) {
                unsubscribe([proposedChannel]); // do not leave the proposed channel subscribed
            }
            throw error;
        }
        if (channelDetail && data.uuid) {
            set('k_clientId', data.uuid);
        }
        if (!chatId || !channelId) {
            if (proposedChannel && data.channel && data.channel !== proposedChannel) {
                unsubscribe([proposedChannel]); // the server chose another channel id
            }
            await fetchChannels();
            if (data.channel) {
                await subscribe([data.presence_channel, data.channel]).catch(report);
            }
        }
        typingSent = false;
        // Later messages continue this chat. Without this every send would open a new chat.
        const current = { chatId: data.id ?? chatId ?? null, channelId: data.channel ?? channelId ?? null };
        setState({ currentChat: current });
        activeChannel = current.channelId;
        return { widgetMsgId: messageId, chatId: current.chatId, channel: current.channelId, preSubscribed, raw: data };
    }

    // Continue an existing chat (an item of state.channels): later sendMessage calls go to it.
    function openChat({ chatId, channelId }) {
        if (!chatId || !channelId) {
            throw new Error('openChat needs chatId and channelId (channels[].id and channels[].channel)');
        }
        setState({ currentChat: { chatId, channelId } });
        activeChannel = channelId;
    }

    // The next sendMessage starts a new chat.
    function startNewChat() {
        setState({ currentChat: { chatId: null, channelId: null } });
        activeChannel = null;
    }

    // ---- voice calling: the widget's CallButton + HelloVoiceService, without UI ----
    let rtc = null;
    let currentCall = null;
    const setVoice = (patch) => setState({ voice: { ...state.voice, ...patch } });

    function resetCall() {
        currentCall = null;
        setVoice({ state: 'idle', direction: null, muted: false, callId: null });
        emit({ type: 'voice-stop-ringtone' });
    }

    function handleCall(call) {
        const incoming = call.type === 'incoming-call';
        currentCall = call;
        setVoice({ state: 'ringing', direction: incoming ? 'incoming' : 'outgoing', callId: call.id || null, muted: false });
        emit({ type: incoming ? 'voice-play-ringtone' : 'voice-stop-ringtone' });
        call.on('error', (error) => {
            report(new HelloApiError('voiceCall', 0, error?.message || 'Something went wrong', error));
            resetCall();
        });
        call.on('answered', () => {
            setVoice({ state: 'connected' });
            emit({ type: 'voice-stop-ringtone' });
        });
        call.on('connected', (mediaStream) => {
            setVoice({ state: 'connected' });
            emit({ type: 'voice-stop-ringtone' });
            emit({ type: 'voice-connected', mediaStream }); // play it in an <audio> element
        });
        call.on('ended', () => resetCall());
        call.on('mute', () => setVoice({ muted: true }));
        call.on('unmute', () => setVoice({ muted: false }));
        call.on('rejoined', () => setVoice({ state: 'rejoined' }));
    }

    // Called from load(): voice is offered only when the dashboard enables it for this widget.
    async function setupVoice(widgetInfo) {
        rtc?.close?.();
        rtc = null;
        currentCall = null;
        const base = { state: 'idle', direction: null, muted: false, callId: null };
        if (!widgetInfo.voice_call_widget) {
            setState({ voice: { ...base, enabled: false, ready: false, reason: 'Voice calling is off for this widget.' } });
            return;
        }
        if ('flow_origin' in mergeParams()) {
            setState({ voice: { ...base, enabled: true, ready: false, reason: 'Merged widgets have no calling.' } });
            return;
        }
        if (typeof deps.webrtc !== 'function') {
            setState({ voice: { ...base, enabled: true, ready: false, reason: 'Voice calling is on for this widget, but no webrtc library was passed (options.webrtc: the default export of msg91-webrtc-call).' } });
            return;
        }
        const data = await run(request('getClientToken', 'GET', '/web-rtc/get-client-token/', { authorization: clientAuth() }));
        const token = data?.data?.jwt_token;
        if (!token) {
            throw report(new HelloApiError('getClientToken', 200, 'get-client-token returned no token', data));
        }
        set('HelloClientToken', token);
        rtc = deps.webrtc(token, options.webrtcEnvironment || 'test');
        rtc.on('call', handleCall);
        rtc.on('play-ringtone', () => emit({ type: 'voice-play-ringtone' }));
        rtc.on('stop-ringtone', () => emit({ type: 'voice-stop-ringtone' }));
        setState({ voice: { ...base, enabled: true, ready: true, reason: null } });
    }

    // Starts a call in the current chat (or a new one). Asks for the microphone first.
    async function startVoiceCall({ chatId = null, channelId = null } = {}) {
        if (!state.voice.ready) {
            throw new Error(state.voice.reason || 'Voice calling is not ready');
        }
        if (state.voice.state !== 'idle') {
            throw new Error('A call is already in progress');
        }
        const target = channelId ?? state.currentChat.channelId;
        if (state.channels.find((channel) => channel?.channel === target)?.is_peer_channel) {
            throw new Error('Peer channels have no calling');
        }
        await deps.requestMicrophone(); // rejects when the user denies the microphone
        const sent = await sendMessage({ voiceCall: true, chatId, channelId });
        const callToken = sent.raw?.call_jwt_token;
        if (!callToken) {
            throw report(new HelloApiError('sendMessageToHelloApi', 200, 'the voice call message returned no call_jwt_token', sent.raw));
        }
        await rtc.call(callToken);
        setVoice({ state: 'ringing', direction: 'outgoing' });
        return sent;
    }

    const answerCall = () => currentCall?.accept();
    const rejectCall = () => (typeof currentCall?.reject === 'function' ? currentCall.reject() : currentCall?.hang());
    const endCall = () => currentCall?.hang();
    const toggleMute = () => (state.voice.muted ? currentCall?.unmute() : currentCall?.mute());

    // Uploads one file for use as an attachment of the next message.
    async function uploadAttachment(file) {
        const form = new deps.FormData();
        form.append('attachment', file);
        return run(request('uploadAttachmentToHello', 'POST', '/v2/upload/', {
            authorization: clientAuth(),
            query: { type: 'chat', inbox_id: state.widgetInfo?.inbox_id },
            form,
        }));
    }

    // Saves visitor details (for example a pre-chat form). Returns null when no client id exists yet.
    async function saveClientDetails(clientData = {}) {
        if (!clientId()) {
            return null;
        }
        const response = await run(request('saveClientDetails', 'PUT', `/v2/client/${clientId()}`, {
            authorization: clientAuth(),
            body: { ...clientData, user_data: userData() },
        }));
        return response?.data ?? null;
    }

    async function markRead(channelId) {
        return run(request('deleteReadReceipt', 'DELETE', `/read-receipt/${channelId}`, { authorization: clientAuth() }));
    }

    async function submitFeedback({ feedbackMsg, rating, token, id }) {
        return run(request('submitFeedback', 'POST', '/receive-feedback/', {
            authorization: clientAuth(),
            body: { feedback_msg: feedbackMsg, rating, token, type: 'post-feedback', id, user_data: userData() },
        }));
    }

    // Tell the agent side the visitor is typing in `channelId`. Sent once per burst.
    function setTyping(channelId, typing) {
        const typingChannel = (state.widgetInfo?.event_channels || []).find((channel) => String(channel).includes('typing'));
        if (!channelId || !typingChannel || !socket || !state.connected || typing === typingSent) {
            return;
        }
        const action = typing ? 'typing' : 'not-typing';
        socket.emit(action, { channel: typingChannel, data: { action, channel: channelId } }, () => {});
        typingSent = typing;
    }

    function destroy() {
        rtc?.close?.();
        rtc = null;
        currentCall = null;
        socket?.disconnect();
        socket = null;
        subscribed = [];
        pendingOnConnect = [];
        setState({ connected: false, phase: 'idle' });
    }

    return {
        load,
        fetchChannels,
        fetchHistory,
        sendMessage,
        openChat,
        startNewChat,
        startVoiceCall,
        answerCall,
        rejectCall,
        endCall,
        toggleMute,
        uploadAttachment,
        saveClientDetails,
        markRead,
        submitFeedback,
        setTyping,
        // Which thread is open in the UI; reported back in the "reconnected" event.
        setActiveChannel: (channelId) => {
            activeChannel = channelId || null;
        },
        getState: () => state,
        getClientId: clientId,
        destroy,
    };
}
