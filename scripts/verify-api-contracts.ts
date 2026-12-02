import { GEMINI_EAP_MLLM_MODELS, GeminiLiveModels } from 'agora-agents';
import { TRANSLATE_MODEL, TRANSLATE_TO_CODES } from '../lib/gemini-translate';
import { RtcTokenBuilder } from 'agora-token';
import { NextRequest } from 'next/server';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function getJson(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

process.env.NEXT_PUBLIC_AGORA_APP_ID = '0123456789abcdef0123456789abcdef';
process.env.NEXT_AGORA_APP_CERTIFICATE = 'fedcba9876543210fedcba9876543210';
process.env.GOOGLE_API_KEY = 'fake-google-key';

async function verifyGenerateAgoraTokenRoute() {
  const { GET: generateAgoraToken } =
    await import('../app/api/generate-agora-token/route');
  const originalBuildTokenWithRtm = RtcTokenBuilder.buildTokenWithRtm;
  let tokenBuilderArgs: unknown[] | null = null;

  RtcTokenBuilder.buildTokenWithRtm = ((...args: unknown[]) => {
    tokenBuilderArgs = args;
    return 'mock-rtc-rtm-token';
  }) as typeof RtcTokenBuilder.buildTokenWithRtm;

  try {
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
      body.token === 'mock-rtc-rtm-token',
      'GET /api/generate-agora-token should return the built token',
    );
    assert(
      body.uid === '4321',
      'GET /api/generate-agora-token should preserve the requested uid',
    );
    assert(
      body.channel === 'test-channel',
      'GET /api/generate-agora-token should preserve the requested channel',
    );

    assert(
      Array.isArray(tokenBuilderArgs),
      'GET /api/generate-agora-token should call buildTokenWithRtm',
    );
    assert(
      tokenBuilderArgs?.[2] === 'test-channel',
      'buildTokenWithRtm should use the requested channel',
    );
    assert(
      tokenBuilderArgs?.[3] === '4321',
      'buildTokenWithRtm should receive the requested uid as account string',
    );
  } finally {
    RtcTokenBuilder.buildTokenWithRtm = originalBuildTokenWithRtm;
  }
}

async function verifyGenerateAgoraTokenReplacesZeroUid() {
  const { GET: generateAgoraToken } =
    await import('../app/api/generate-agora-token/route');
  const originalBuildTokenWithRtm = RtcTokenBuilder.buildTokenWithRtm;
  let tokenBuilderArgs: unknown[] | null = null;

  RtcTokenBuilder.buildTokenWithRtm = ((...args: unknown[]) => {
    tokenBuilderArgs = args;
    return 'mock-rtc-rtm-token';
  }) as typeof RtcTokenBuilder.buildTokenWithRtm;

  try {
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
      Array.isArray(tokenBuilderArgs) && tokenBuilderArgs[3] === body.uid,
      'buildTokenWithRtm should mint the token for the generated uid',
    );
  } finally {
    RtcTokenBuilder.buildTokenWithRtm = originalBuildTokenWithRtm;
  }
}

async function verifyChatCompletionsMissingEnv() {
  const { createChatCompletionsHandler } =
    await import('../app/api/chat/completions/route');
  const originalApiKey = process.env.NEXT_LLM_API_KEY;
  const originalUrl = process.env.NEXT_LLM_URL;

  delete process.env.NEXT_LLM_API_KEY;
  delete process.env.NEXT_LLM_URL;

  const handler = createChatCompletionsHandler({
    createOpenAIClient: (() => {
      throw new Error('createOpenAI should not be called when env is missing');
    }) as never,
    streamTextImpl: (() => {
      throw new Error('streamText should not be called when env is missing');
    }) as never,
  });

  try {
    const request = new NextRequest(
      'http://localhost:3000/api/chat/completions',
      {
        body: JSON.stringify({ messages: [] }),
        method: 'POST',
      },
    );
    const response = await handler(request);
    const body = await getJson(response);

    assert(
      response.status === 500,
      'POST /api/chat/completions should reject missing LLM env',
    );
    assert(
      body.error === 'NEXT_LLM_API_KEY and NEXT_LLM_URL must be set',
      'POST /api/chat/completions should explain missing LLM env',
    );
  } finally {
    if (originalApiKey === undefined) {
      delete process.env.NEXT_LLM_API_KEY;
    } else {
      process.env.NEXT_LLM_API_KEY = originalApiKey;
    }
    if (originalUrl === undefined) {
      delete process.env.NEXT_LLM_URL;
    } else {
      process.env.NEXT_LLM_URL = originalUrl;
    }
  }
}

async function verifyChatCompletionsInvalidJson() {
  const { createChatCompletionsHandler } =
    await import('../app/api/chat/completions/route');
  const originalApiKey = process.env.NEXT_LLM_API_KEY;
  const originalUrl = process.env.NEXT_LLM_URL;
  process.env.NEXT_LLM_API_KEY = 'test-key';
  process.env.NEXT_LLM_URL = 'https://example.test/v1/chat/completions';

  const handler = createChatCompletionsHandler({
    createOpenAIClient: (() => {
      throw new Error('createOpenAI should not be called for invalid JSON');
    }) as never,
    streamTextImpl: (() => {
      throw new Error('streamText should not be called for invalid JSON');
    }) as never,
  });

  try {
    const request = new NextRequest(
      'http://localhost:3000/api/chat/completions',
      {
        body: '{not json',
        method: 'POST',
      },
    );
    const response = await handler(request);
    const body = await getJson(response);

    assert(
      response.status === 400,
      'POST /api/chat/completions should reject invalid JSON',
    );
    assert(
      body.error === 'Invalid JSON body',
      'POST /api/chat/completions should explain invalid JSON',
    );
  } finally {
    if (originalApiKey === undefined) {
      delete process.env.NEXT_LLM_API_KEY;
    } else {
      process.env.NEXT_LLM_API_KEY = originalApiKey;
    }
    if (originalUrl === undefined) {
      delete process.env.NEXT_LLM_URL;
    } else {
      process.env.NEXT_LLM_URL = originalUrl;
    }
  }
}

async function verifyChatCompletionsSseDone() {
  const { createChatCompletionsHandler } =
    await import('../app/api/chat/completions/route');
  const originalApiKey = process.env.NEXT_LLM_API_KEY;
  const originalUrl = process.env.NEXT_LLM_URL;
  process.env.NEXT_LLM_API_KEY = 'test-key';
  process.env.NEXT_LLM_URL = 'https://example.test/v1/chat/completions';

  let capturedBaseUrl: string | undefined;
  let capturedModelId: string | undefined;
  let capturedMessages: unknown;

  const handler = createChatCompletionsHandler({
    createOpenAIClient: ((options: { baseURL?: string }) => {
      capturedBaseUrl = options.baseURL;
      return (modelId: string) => {
        capturedModelId = modelId;
        return { modelId };
      };
    }) as never,
    streamTextImpl: ((options: { messages?: unknown }) => {
      capturedMessages = options.messages;
      return {
        textStream: (async function* () {
          yield 'hello';
          yield ' world';
        })(),
      };
    }) as never,
  });

  try {
    const request = new NextRequest(
      'http://localhost:3000/api/chat/completions',
      {
        body: JSON.stringify({
          model: 'caller-model-ignored-for-routing',
          messages: [{ role: 'user', content: 'Hi' }],
        }),
        method: 'POST',
      },
    );
    const response = await handler(request);
    const text = await response.text();

    assert(
      response.status === 200,
      'POST /api/chat/completions should return 200 for a valid request',
    );
    assert(
      response.headers.get('content-type') === 'text/event-stream',
      'POST /api/chat/completions should return SSE content type',
    );
    assert(
      capturedBaseUrl === 'https://example.test/v1',
      'POST /api/chat/completions should pass base URL without /chat/completions',
    );
    assert(
      capturedModelId === 'gpt-4o',
      'POST /api/chat/completions should route to the pinned server model',
    );
    assert(
      JSON.stringify(capturedMessages) ===
        JSON.stringify([{ role: 'user', content: 'Hi' }]),
      'POST /api/chat/completions should pass request messages to streamText',
    );
    assert(
      text.includes('data: [DONE]'),
      'POST /api/chat/completions should terminate with [DONE]',
    );
    assert(
      text.includes('"content":"hello"') && text.includes('"content":" world"'),
      'POST /api/chat/completions should stream text chunks as OpenAI-compatible deltas',
    );
  } finally {
    if (originalApiKey === undefined) {
      delete process.env.NEXT_LLM_API_KEY;
    } else {
      process.env.NEXT_LLM_API_KEY = originalApiKey;
    }
    if (originalUrl === undefined) {
      delete process.env.NEXT_LLM_URL;
    } else {
      process.env.NEXT_LLM_URL = originalUrl;
    }
  }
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
      body: JSON.stringify({ requester_id: 'user-1', channel_name: 'test-channel', ...invalid }),
      method: 'POST',
    }));
    assert(response.status === 400, `POST /api/invite-agent should reject ${JSON.stringify(invalid)}`);
  }
  const thinking = await inviteAgent(new NextRequest('http://localhost:3000/api/invite-agent', {
    body: JSON.stringify({ requester_id: 'user-1', channel_name: 'test-channel', thinking_level: 'high' }),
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
    GEMINI_EAP_MLLM_MODELS.has(TRANSLATE_MODEL),
    'gemini-4-live-translate should be one of the SDK Gemini Live Translate models',
  );
  assert(
    JSON.stringify(TRANSLATE_TO_CODES) === JSON.stringify(['es', 'fr', 'ja', 'pt', 'zh', 'ko', 'hi', 'ar', 'de', 'pt-BR', 'pt-PT', 'zh-CN', 'zh-Hans', 'cmn']),
    'translate_to allow-list should match the documented vendor allow-list',
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type JoinJson = Record<string, any>;

const PREVIEW_BASE = 'https://us-west-1-preview.ai.agora.io/api/conversational-ai-agent';

function sortedKeys(value: unknown): string[] {
  return Object.keys((value ?? {}) as Record<string, unknown>).sort();
}

function assertKeys(actual: unknown, expected: string[], label: string) {
  assert(
    JSON.stringify(sortedKeys(actual)) === JSON.stringify([...expected].sort()),
    `${label} keys should be exactly [${[...expected].sort().join(', ')}] but were [${sortedKeys(actual).join(', ')}]`,
  );
}

async function verifyInviteAgentSuccess() {
  const { POST: inviteAgent } = await import('../app/api/invite-agent/route');
  const originalFetch = globalThis.fetch;
  let joinUrl = '';
  let featureHeader = '';
  let joinBody: JoinJson | null = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    joinUrl = String(input);
    featureHeader = new Headers(init?.headers).get('agora-feature') ?? '';
    joinBody = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ agent_id: 'mock-agent-id' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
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
      joinBody = null;
      joinUrl = '';
      featureHeader = '';
      const response = await inviteAgent(new NextRequest('http://localhost:3000/api/invite-agent', {
        body: JSON.stringify({ requester_id: 'user-4321', channel_name: 'test-channel', ...selection.body }),
        method: 'POST',
      }));
      const body = await getJson(response);
      const label = `POST /api/invite-agent (${JSON.stringify(selection.body)})`;

      assert(response.status === 200, `${label} should return 200 on success`);
      assert(body.agent_id === 'mock-agent-id', `${label} should return the started agent id`);
      assert(body.state === 'RUNNING', `${label} should return RUNNING state`);

      // Host and gate: the NEW preview host, no legacy /preview path segment.
      assert(
        joinUrl === `${PREVIEW_BASE}/v2/projects/${process.env.NEXT_PUBLIC_AGORA_APP_ID}/join`,
        `${label} should POST /join on the new preview host (got ${joinUrl})`,
      );
      assert(!joinUrl.includes('partner.ai.agora.io') && !joinUrl.includes('/preview/api/'),
        `${label} must not use the legacy preview host`);
      assert(featureHeader === 'gemini', `${label} should send agora-feature: gemini`);

      assert(joinBody !== null, `${label} should send a /join body`);
      const sent = joinBody as JoinJson;
      // Top level: only name + properties.
      assertKeys(sent, ['name', 'properties'], `${label} request body`);
      const props = sent.properties;
      // MLLM request: asr, llm, and tts must never appear, not even as null.
      for (const stage of ['asr', 'llm', 'tts']) {
        assert(!(stage in props), `${label} must not send properties.${stage}`);
      }
      // Required keys plus RTM, transcribe, and metrics/error keys (same as the original recipe).
      assertKeys(
        props,
        ['advanced_features', 'agent_rtc_uid', 'channel', 'mllm', 'parameters', 'remote_rtc_uids', 'token'],
        `${label} properties`,
      );
      assert(props.channel === 'test-channel', `${label} should pass the requested channel`);
      assert(props.agent_rtc_uid === '123456', `${label} should use the hardcoded agent UID`);
      assert(JSON.stringify(props.remote_rtc_uids) === JSON.stringify(['user-4321']),
        `${label} should scope the session to the requesting user`);
      assert(typeof props.token === 'string' && props.token.length > 0, `${label} should send a token`);
      // The EAP models send the GA Gemini MLLM body: MLLM is enabled with
      // advanced_features.enable_mllm, never mllm.enable. With mllm.enable in the
      // body (alone or alongside enable_mllm) RTM message.metrics never arrive.
      assertKeys(props.advanced_features, ['enable_mllm', 'enable_rtm'], `${label} advanced_features`);
      assert(
        props.advanced_features.enable_mllm === true && props.advanced_features.enable_rtm === true,
        `${label} advanced_features should be exactly { enable_mllm: true, enable_rtm: true } (no enable_tools)`,
      );
      assertKeys(
        props.parameters,
        ['audio_scenario', 'data_channel', 'enable_error_message', 'enable_metrics'],
        `${label} parameters`,
      );
      assert(props.parameters.data_channel === 'rtm' && props.parameters.enable_metrics === true
        && props.parameters.enable_error_message === true && props.parameters.audio_scenario === 'default',
        `${label} parameters should be { data_channel: "rtm", enable_metrics: true, enable_error_message: true, audio_scenario: "default" (SDK default) }`);

      const mllm = props.mllm;
      // Live Translate gets no persona: no greeting_message, no instructions.
      assertKeys(mllm, ['api_key', 'params', 'url', 'vendor'], `${label} mllm`);
      assert(!('enable' in mllm), `${label} must not send mllm.enable (it suppresses RTM message.metrics)`);
      assert(mllm.vendor === 'gemini', `${label} mllm.vendor should be gemini`);
      assert(mllm.url === 'https://generativelanguage.googleapis.com', `${label} should use the SDK default Gemini URL`);
      assert(mllm.api_key === 'fake-google-key', `${label} should send the Google key at mllm.api_key`);
      assertKeys(
        mllm.params,
        ['echo_target_language', 'model', 'transcribe_agent', 'transcribe_user', 'translate_to', 'voice'],
        `${label} mllm.params`,
      );
      assert(mllm.params.model === 'gemini-4-live-translate', `${label} should always send gemini-4-live-translate`);
      assert(mllm.params.voice === 'Puck', `${label} should use the SDK default Gemini voice`);
      assert(mllm.params.transcribe_agent === true && mllm.params.transcribe_user === true,
        `${label} should keep the transcribe flags that feed the transcript panel`);
      assert(mllm.params.translate_to === selection.translateTo, `${label} should send translate_to`);
      assert(mllm.params.echo_target_language === selection.echo, `${label} should send echo_target_language`);
    }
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

async function verifyStopConversationSuccess() {
  const { POST: stopConversation } =
    await import('../app/api/stop-conversation/route');
  const originalFetch = globalThis.fetch;
  let stopUrl = '';
  let featureHeader = '';
  let authorization = '';
  globalThis.fetch = async (input, init) => {
    stopUrl = String(input);
    const headers = new Headers(init?.headers);
    featureHeader = headers.get('agora-feature') ?? '';
    authorization = headers.get('Authorization') ?? '';
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const request = new NextRequest(
      'http://localhost:3000/api/stop-conversation',
      {
        body: JSON.stringify({ agent_id: 'mock-agent-id' }),
        method: 'POST',
      },
    );
    const response = await stopConversation(request);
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
      stopUrl.startsWith(`${PREVIEW_BASE}/v2/projects/`) &&
        !stopUrl.includes('/preview/api/') &&
        stopUrl.endsWith('/agents/mock-agent-id/leave'),
      'POST /api/stop-conversation should use the Gemini 4 Live host from the SDK for the requested agent',
    );
    assert(
      featureHeader === 'gemini',
      'POST /api/stop-conversation should send the Gemini feature header',
    );
    assert(
      authorization.startsWith('agora token='),
      'POST /api/stop-conversation should authenticate with Token007',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function main() {
  await verifyGenerateAgoraTokenRoute();
  await verifyGenerateAgoraTokenReplacesZeroUid();
  await verifyChatCompletionsMissingEnv();
  await verifyChatCompletionsInvalidJson();
  await verifyChatCompletionsSseDone();
  verifyTranslateConstantsMatchSdk();
  await verifyInviteAgentValidation();
  await verifyInviteAgentSuccess();
  await verifyStopConversationValidation();
  await verifyStopConversationSuccess();

  console.log('API contract checks passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
