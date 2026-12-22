import { AgoraClient, GeminiLiveModels, V3Error } from 'agora-agents';
import { inflateSync } from 'node:zlib';
import { TRANSLATE_MODEL, TRANSLATE_TO_CODES } from '../lib/gemini-translate';
import { NextRequest } from 'next/server';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

// Read the service list from an AccessToken2 ("007") token: service type → account.
// RTC = 1, RTM = 2, ConvoAI = 9. Client tokens must carry RTC and RTM only.
function decodeTokenServices(token: string): Map<number, string> {
  assert(token.startsWith('007'), 'token should be an AccessToken2 token');
  const bytes = inflateSync(Buffer.from(token.slice(3), 'base64'));
  let offset = 0;
  const u16 = () => {
    const n = bytes.readUInt16LE(offset);
    offset += 2;
    return n;
  };
  const str = () => {
    const n = u16();
    offset += n;
    return bytes.subarray(offset - n, offset).toString();
  };
  str(); // signature
  str(); // app ID
  offset += 12; // issued, expiry, salt
  const services = new Map<number, string>();
  for (let count = u16(); count > 0; count--) {
    const type = u16();
    for (let privileges = u16(); privileges > 0; privileges--) offset += 6;
    if (type === 1) str(); // channel
    services.set(type, type === 1 || type === 2 ? str() : '');
  }
  return services;
}

function getJson(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

process.env.NEXT_PUBLIC_AGORA_APP_ID = '0123456789abcdef0123456789abcdef';
process.env.NEXT_AGORA_APP_CERTIFICATE = 'fedcba9876543210fedcba9876543210';
// Check the SDK's default host, not one set in the shell.
process.env.GOOGLE_API_KEY = 'fake-google-key';
delete process.env.AGORA_AGENTS_V3_BASE_URL;


async function verifyGenerateAgoraTokenRoute() {
  const { GET: generateAgoraToken } =
    await import('../app/api/generate-agora-token/route');
  const request = new NextRequest(
    'http://localhost:3000/api/generate-agora-token?uid=4321&channel=test-channel',
  );
  const response = await generateAgoraToken(request);
  const body = await getJson(response);

  assert(
    response.status === 200,
    'GET /api/generate-agora-token should return 200',
  );
  assert(
    body.uid === '4321',
    'GET /api/generate-agora-token should preserve the requested uid',
  );
  assert(
    body.channel === 'test-channel',
    'GET /api/generate-agora-token should preserve the requested channel',
  );
  const services = decodeTokenServices(body.token as string);
  assert(
    JSON.stringify([...services.keys()].sort()) === JSON.stringify([1, 2]),
    'GET /api/generate-agora-token should return an RTC + RTM token with no ConvoAI service',
  );
  assert(
    services.get(1) === '4321' && services.get(2) === '4321',
    'GET /api/generate-agora-token should sign RTC and RTM for the requested uid',
  );
}

async function verifyGenerateAgoraTokenReplacesZeroUid() {
  const { GET: generateAgoraToken } =
    await import('../app/api/generate-agora-token/route');
  const request = new NextRequest(
    'http://localhost:3000/api/generate-agora-token?uid=0&channel=test-channel',
  );
  const response = await generateAgoraToken(request);
  const body = await getJson(response);

  assert(
    response.status === 200,
    'GET /api/generate-agora-token?uid=0 should return 200',
  );
  assert(
    typeof body.uid === 'string' && body.uid !== '0',
    'GET /api/generate-agora-token?uid=0 should generate an RTM-safe uid',
  );
  assert(
    decodeTokenServices(body.token as string).get(2) === body.uid,
    'GET /api/generate-agora-token should mint the token for the generated uid',
  );
}


async function verifyInviteAgentValidation() {
  const { POST: inviteAgent } = await import('../app/api/invite-agent/route');
  const request = new NextRequest('http://localhost:3000/api/invite-agent', {
    body: JSON.stringify({ channel_name: 'missing-requester' }),
    method: 'POST',
  });
  const response = await inviteAgent(request);
  const body = await getJson(response);

  assert(
    response.status === 400,
    'POST /api/invite-agent should reject missing fields',
  );
  assert(
    body.error === 'channel_name and requester_id are required',
    'POST /api/invite-agent should explain validation failure',
  );
  for (const invalid of [
    { model: 'unknown' },
    { model: 'gemini-4-live' },
    { model: 'models/gemini-3.8-live' },
    { model: '' },
    // Live Translate has no thinking level: any value is rejected.
    ...['low', 'medium', 'high', '', 'none', 1, true, false].map((level) => ({ thinking_level: level })),
    { model: 'gemini-4-live-translate', thinking_level: 'low' },
    // Codes the vendor rejects mid-stream with 1007.
    ...['es-ES', 'en-US', 'ja-JP', 'de-DE', 'ko-KR', 'es-MX', 'spa', '', 5].map((code) => ({ translate_to: code })),
    { translate_to: 'es', echo_target_language: 'yes' },
  ]) {
    const response = await inviteAgent(new NextRequest('http://localhost:3000/api/invite-agent', {
      body: JSON.stringify({ requester_id: '4321', channel_name: 'test-channel', ...invalid }),
      method: 'POST',
    }));
    assert(response.status === 400, `POST /api/invite-agent should reject ${JSON.stringify(invalid)}`);
  }
  const thinking = await inviteAgent(new NextRequest('http://localhost:3000/api/invite-agent', {
    body: JSON.stringify({ requester_id: '4321', channel_name: 'test-channel', thinking_level: 'high' }),
    method: 'POST',
  }));
  assert(
    (await getJson(thinking)).error === 'thinking_level is not supported by gemini-4-live-translate',
    'POST /api/invite-agent should explain why thinking_level is rejected',
  );
}

function verifyTranslateConstantsMatchSdk() {
  assert(TRANSLATE_MODEL === GeminiLiveModels.Live4Translate, 'gemini-4-live-translate ID should match the SDK');
  assert(
    JSON.stringify(TRANSLATE_TO_CODES) === JSON.stringify(['es', 'fr', 'ja', 'pt', 'zh', 'ko', 'hi', 'ar', 'de', 'pt-BR', 'pt-PT', 'zh-CN', 'zh-Hans', 'cmn']),
    'translate_to allow-list should match the documented vendor allow-list',
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JoinJson = Record<string, any>;

function sortedKeys(value: unknown): string[] {
  return Object.keys((value ?? {}) as Record<string, unknown>).sort();
}

function assertKeys(actual: unknown, expected: string[], label: string) {
  assert(
    JSON.stringify(sortedKeys(actual)) === JSON.stringify([...expected].sort()),
    `${label} keys should be exactly [${[...expected].sort().join(', ')}] but were [${sortedKeys(actual).join(', ')}]`,
  );
}

type CapturedStart = { url: string; feature: string | null; body: JoinJson };

async function verifyInviteAgentSuccess() {
  const { POST: inviteAgent } = await import('../app/api/invite-agent/route');
  const originalFetch = globalThis.fetch;
  let starts: CapturedStart[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    starts.push({
      url: request.url,
      feature: request.headers.get('agora-feature'),
      body: await request.json(),
    });
    return Response.json({ agent_session_id: 'session-id', create_ts: 1, status: 'starting' });
  }) as typeof fetch;

  try {
    for (const selection of [
      { body: {}, translateTo: 'es', echo: false },
      { body: { model: 'gemini-4-live-translate' }, translateTo: 'es', echo: false },
      { body: { thinking_level: null }, translateTo: 'es', echo: false },
      { body: { translate_to: 'pt-BR', echo_target_language: true }, translateTo: 'pt-BR', echo: true },
      { body: { model: 'gemini-4-live-translate', translate_to: 'zh-Hans', echo_target_language: false }, translateTo: 'zh-Hans', echo: false },
      { body: { translate_to: 'fr' }, translateTo: 'fr', echo: false },
    ] as Array<{ body: Record<string, unknown>; translateTo: string; echo: boolean }>) {
      starts = [];
      const response = await inviteAgent(new NextRequest('http://localhost:3000/api/invite-agent', {
        body: JSON.stringify({ requester_id: '4321', channel_name: 'test-channel', ...selection.body }),
        method: 'POST',
      }));
      const body = await getJson(response);
      const label = `POST /api/invite-agent (${JSON.stringify(selection.body)})`;

      assert(response.status === 200, `${label} should return 200 on success (got ${response.status} ${JSON.stringify(body)})`);
      assert(body.agent_id === 'session-id', `${label} should return the session id`);
      assert(body.state === 'starting', `${label} should return the SDK session status`);
      assert(starts.length === 1, `${label} should send one start request`);
      const { url, feature, body: sent } = starts[0];

      // Early access: an ephemeral v3 session with the gemini feature header.
      assert(url === `https://agents.api.agora.io/v1/projects/${process.env.NEXT_PUBLIC_AGORA_APP_ID}/sessions/ephemeral`,
        `${label} should start an ephemeral session (got ${url})`);
      assert(feature === 'gemini', `${label} should send agora-feature: gemini (got ${feature})`);

      assertKeys(sent, ['agent', 'lifecycle', 'transport'], `${label} request body`);
      const { agent, transport, lifecycle } = sent;
      assert(transport.type === 'rtc' && transport.channel === 'test-channel' && transport.uid === '123456' &&
        JSON.stringify(transport.subscribe_uids) === '["4321"]' && transport.audio_scenario === 'chorus' &&
        typeof transport.token === 'string' && transport.token.length > 0,
        `${label} unexpected RTC transport: ${JSON.stringify({ ...transport, token: undefined })}`);
      assert(JSON.stringify(lifecycle) === '{"max_duration_ms":3600000}', `${label} unexpected lifecycle: ${JSON.stringify(lifecycle)}`);
      // Live Translate gets no persona: no instructions, no greeting.
      assertKeys(agent, ['pipeline'], `${label} agent`);
      const pipeline = agent.pipeline;
      assert(pipeline.mode === 'realtime' && !('turn_detection' in pipeline), `${label} should use a realtime pipeline`);
      for (const stage of ['asr', 'llm', 'tts']) {
        assert(!(stage in pipeline), `${label} must not send pipeline.${stage}`);
      }
      const mllm = pipeline.mllm;
      assert(mllm.vendor === 'gemini' && mllm.model === 'gemini-4-live-translate',
        `${label} should always send vendor gemini and gemini-4-live-translate`);
      assert(JSON.stringify(mllm.credential) === '{"mode":"byok","fields":{"api_key":"fake-google-key"}}',
        `${label} should send the Google key as a BYOK credential`);
      assert(!('api_key' in mllm) && !('greeting_message' in mllm), `${label} must not send v2 mllm fields`);
      assertKeys(
        mllm.params,
        ['echo_target_language', 'transcribe_agent', 'transcribe_user', 'translate_to', 'voice'],
        `${label} mllm.params`,
      );
      assert(mllm.params.voice === 'Puck', `${label} should use the SDK default Gemini voice`);
      assert(mllm.params.transcribe_agent === true && mllm.params.transcribe_user === true,
        `${label} should keep the transcribe flags that feed the transcript panel`);
      assert(mllm.params.translate_to === selection.translateTo, `${label} should send translate_to`);
      assert(mllm.params.echo_target_language === selection.echo, `${label} should send echo_target_language`);
      // v2-only fields must not reach the v3 API.
      const raw = JSON.stringify(sent);
      for (const field of ['enable_rtm', 'enable_mllm', 'data_channel', 'enable_metrics', 'enable_error_message',
        'enable_string_uid', 'expires_in', 'properties', 'greeting_message', 'instructions']) {
        assert(!raw.includes(`"${field}"`), `${label} unexpected field ${field}`);
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function verifyRtcLimits() {
  const { POST: inviteAgent } = await import('../app/api/invite-agent/route');
  const { GET: generateAgoraToken } =
    await import('../app/api/generate-agora-token/route');
  const maxChannel = 'é'.repeat(32); // 64 UTF-8 bytes
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return Response.json({ agent_session_id: 'session-id', create_ts: 1, status: 'starting' });
  };
  const invite = (channel_name: string, requester_id: string | number) =>
    inviteAgent(new NextRequest('http://localhost/api/invite-agent', {
      body: JSON.stringify({ channel_name, requester_id }),
      method: 'POST',
    }));
  const token = (channel: string, uid: string) =>
    generateAgoraToken(new NextRequest(
      `http://localhost/api/generate-agora-token?${new URLSearchParams({ channel, uid })}`,
    ));
  try {
    for (const [name, response, message] of [
      ['invite channel', await invite(`${maxChannel}x`, '4321'), '64 bytes'],
      ['invite uid', await invite('test-channel', '2147483648'), '2147483647'],
      ['invite numeric uid', await invite('test-channel', 2147483648), '2147483647'],
      // The SDK rejects this one: the agent joins with an integer UID.
      ['invite uid type', await invite('test-channel', 'user-a'), 'UID type'],
      ['token channel', await token(`${maxChannel}x`, '4321'), '64 bytes'],
      ['token uid', await token('test-channel', '2147483648'), '2147483647'],
    ] as const) {
      const body = await getJson(response);
      assert(response.status === 400 && String(body.error).includes(message),
        `${name} over the limit should return 400 with the reason`);
    }
    assert(requests === 0, 'Invalid RTC input must not reach the API');
    assert((await token(maxChannel, '2147483647')).status === 200, 'Accept a token at both limits');
    assert((await invite(maxChannel, '2147483647')).status === 200, 'Accept an invite at both limits');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function verifyStopConversationValidation() {
  const { POST: stopConversation } =
    await import('../app/api/stop-conversation/route');
  const request = new NextRequest(
    'http://localhost:3000/api/stop-conversation',
    {
      body: JSON.stringify({}),
      method: 'POST',
    },
  );
  const response = await stopConversation(request);
  const body = await getJson(response);

  assert(
    response.status === 400,
    'POST /api/stop-conversation should reject missing agent_id',
  );
  assert(
    body.error === 'agent_id is required',
    'POST /api/stop-conversation should explain validation failure',
  );
}

type SessionsApi = AgoraClient['sessions'];

async function withMockedSessionStop(
  stop: (request: { agentSessionId: string }) => Promise<unknown>,
  run: () => Promise<void>,
) {
  const sessionsPrototype = Object.getPrototypeOf(
    new AgoraClient({ appId: 'x', appCertificate: 'y' }).sessions,
  ) as SessionsApi;
  const originalStop = sessionsPrototype.stop;
  sessionsPrototype.stop = stop as SessionsApi['stop'];
  try {
    await run();
  } finally {
    sessionsPrototype.stop = originalStop;
  }
}

function stopRequest(agentId: string) {
  return new NextRequest('http://localhost:3000/api/stop-conversation', {
    body: JSON.stringify({ agent_id: agentId }),
    method: 'POST',
  });
}

async function verifyStopConversationSuccess() {
  const { POST: stopConversation } =
    await import('../app/api/stop-conversation/route');
  let stoppedSessionId: string | null = null;

  await withMockedSessionStop(
    async ({ agentSessionId }) => {
      stoppedSessionId = agentSessionId;
      return {};
    },
    async () => {
      const response = await stopConversation(stopRequest('mock-session-id'));
      const body = await getJson(response);

      assert(
        response.status === 200,
        'POST /api/stop-conversation should return 200 on success',
      );
      assert(
        body.success === true,
        'POST /api/stop-conversation should return success',
      );
      assert(
        stoppedSessionId === 'mock-session-id',
        'POST /api/stop-conversation should stop the requested session id',
      );
    },
  );
}

async function verifyStopConversationAlreadyStopped() {
  const { POST: stopConversation } =
    await import('../app/api/stop-conversation/route');
  const notRunning = new V3Error(
    409,
    { reason: 'TaskNotRunning' },
    { headers: new Headers() } as unknown as ConstructorParameters<
      typeof V3Error
    >[2],
  );

  await withMockedSessionStop(
    async () => {
      throw notRunning;
    },
    async () => {
      const response = await stopConversation(stopRequest('mock-session-id'));
      const body = await getJson(response);

      assert(
        response.status === 200 && body.state === 'already-stopping',
        'POST /api/stop-conversation should treat a stopped session as success',
      );
    },
  );
}

async function verifyStopConversationFailure() {
  const { POST: stopConversation } =
    await import('../app/api/stop-conversation/route');
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    for (const [status, reason] of [
      [500, 'InternalError'],
      [404, 'ProjectNotFound'],
      [409, 'IdempotencyKeyConflict'],
    ] as const) {
      await withMockedSessionStop(
        async () => {
          throw new V3Error(
            status,
            { reason, detail: 'stop failed' },
            { headers: new Headers() } as unknown as ConstructorParameters<
              typeof V3Error
            >[2],
          );
        },
        async () => {
          const response = await stopConversation(
            stopRequest('mock-session-id'),
          );
          const body = await getJson(response);

          assert(
            response.status === 500 &&
              typeof body.error === 'string' &&
              body.error.length > 0 &&
              body.success === undefined,
            `POST /api/stop-conversation should report a ${status} ${reason} stop failure`,
          );
        },
      );
    }
  } finally {
    console.error = originalConsoleError;
  }
}


// Stop by session ID needs no feature header: POST /sessions/{id}:stop.
async function verifyStopConversationWire() {
  const { POST: stopConversation } =
    await import('../app/api/stop-conversation/route');
  const originalFetch = globalThis.fetch;
  const calls: { method: string; url: string }[] = [];
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    calls.push({ method: request.method, url: request.url });
    return Response.json({ agent_session_id: 'mock-session-id', status: 'stopping', create_ts: 1 });
  };
  try {
    const response = await stopConversation(stopRequest('mock-session-id'));
    assert(response.status === 200, 'POST /api/stop-conversation should return 200');
    assert(calls.length === 1 && calls[0].method === 'POST' && calls[0].url ===
      `https://agents.api.agora.io/v1/projects/${process.env.NEXT_PUBLIC_AGORA_APP_ID}/sessions/mock-session-id:stop`,
      `stop should call the v3 session stop route (got ${JSON.stringify(calls)})`);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function main() {
  await verifyGenerateAgoraTokenRoute();
  await verifyGenerateAgoraTokenReplacesZeroUid();
  verifyTranslateConstantsMatchSdk();
  await verifyInviteAgentValidation();
  await verifyInviteAgentSuccess();
  await verifyRtcLimits();
  await verifyStopConversationValidation();
  await verifyStopConversationSuccess();
  await verifyStopConversationAlreadyStopped();
  await verifyStopConversationFailure();
  await verifyStopConversationWire();

  console.log('API contract checks passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
