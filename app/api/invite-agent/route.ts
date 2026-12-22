import { NextRequest, NextResponse } from 'next/server';
import {
  Agent,
  AgoraClient,
  GeminiLive,
  GeminiLiveModels,
  V3ValidationError,
} from 'agora-agents';
import { ClientStartRequest, AgentResponse } from '@/types/conversation';
import {
  DEFAULT_AGENT_UID,
  isChannelTooLong,
  isUidTooLarge,
  MAX_CHANNEL_BYTES,
  MAX_RTC_UID,
} from '@/lib/agora';
import {
  DEFAULT_TRANSLATE_TO,
  TRANSLATE_MODEL,
  isTranslateToCode,
} from '@/lib/gemini-translate';

// agentUid identifies the AI in the RTC channel — must match the client default.
const agentUid = String(DEFAULT_AGENT_UID);

// This recipe runs one model: gemini-4-live-translate (Live Translate).
// It is early access: the SDK starts an ephemeral v3 session and adds the
// `agora-feature: gemini` header from the model name alone. The route never
// sets a URL, voice, or header itself.
const MODEL = GeminiLiveModels.Live4Translate;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export async function POST(request: NextRequest) {
  try {
    // --- 1. Parse request ---

    const body: ClientStartRequest = await request.json();
    const {
      requester_id,
      channel_name,
      model: requestedModel,
      translate_to,
      echo_target_language,
    } = body;
    // Not part of ClientStartRequest; read it only to reject it.
    const thinkingLevel = (body as { thinking_level?: unknown }).thinking_level;

    // Validate required env vars on first request so misconfiguration surfaces
    // with a clear error message rather than a silent failure.
    const appId = requireEnv('NEXT_PUBLIC_AGORA_APP_ID');
    const appCertificate = requireEnv('NEXT_AGORA_APP_CERTIFICATE');

    if (!channel_name || !requester_id) {
      return NextResponse.json(
        { error: 'channel_name and requester_id are required' },
        { status: 400 },
      );
    }
    if (isChannelTooLong(channel_name)) {
      return NextResponse.json(
        { error: `channel_name must not exceed ${MAX_CHANNEL_BYTES} bytes` },
        { status: 400 },
      );
    }
    if (isUidTooLarge(requester_id)) {
      return NextResponse.json(
        { error: `requester_id must not exceed ${MAX_RTC_UID}` },
        { status: 400 },
      );
    }
    // `model` is optional; the only accepted value is gemini-4-live-translate.
    if (requestedModel !== undefined && requestedModel !== TRANSLATE_MODEL) {
      return NextResponse.json({ error: 'Invalid model' }, { status: 400 });
    }
    // Live Translate has no thinking level; reject it instead of silently dropping it.
    if (thinkingLevel !== undefined && thinkingLevel !== null) {
      return NextResponse.json(
        { error: 'thinking_level is not supported by gemini-4-live-translate' },
        { status: 400 },
      );
    }
    // The vendor accepts only an allow-list of codes; anything else closes
    // the session mid-stream with an opaque 1007, so reject it here.
    if (translate_to !== undefined && !isTranslateToCode(translate_to)) {
      return NextResponse.json({ error: 'Unsupported translate_to language' }, { status: 400 });
    }
    if (echo_target_language !== undefined && typeof echo_target_language !== 'boolean') {
      return NextResponse.json({ error: 'echo_target_language must be a boolean' }, { status: 400 });
    }

    // --- 2. Build and start the agent ---

    // AgoraClient authenticates API calls to the Agora Conversational AI service
    // at the global host, https://agents.api.agora.io.
    const client = new AgoraClient({ appId, appCertificate });

    // Pipeline: one Gemini Live Translate MLLM (speech in, translated speech
    // out) with the transcribe flags and the two Live Translate params
    // (`translate_to`, `echo_target_language`). v3 always delivers
    // transcripts, state, metrics and errors over RTM, so there are no
    // parameters or advanced features to set.
    //
    // No system prompt and no greeting. The translate model never speaks a
    // greeting (it stays silent until the user talks) and ignores a prompt (it
    // translates it instead). A translating session can close with a Gemini
    // 1007 on `instructions`, `tools`, or `media_resolution`.
    const agent = new Agent({ client }).withMllm(
      new GeminiLive({
        apiKey: requireEnv('GOOGLE_API_KEY'),
        model: MODEL,
        translateTo: translate_to ?? DEFAULT_TRANSLATE_TO,
        echoTargetLanguage: echo_target_language ?? false,
        // MLLM has no ASR stage, so these flags are the only source of
        // transcript events for the browser transcript panel.
        transcribeAgent: true,
        transcribeUser: true,
      }),
    );

    // remoteUids restricts the agent to only process audio from this user
    const session = agent.createSession({
      channel: channel_name,
      agentUid,
      remoteUids: [requester_id],
      maxDuration: 3600, // hard stop after one hour (seconds)
      audioScenario: 'chorus', // web client → ultra-low-latency chorus profile
    });

    // start() returns the session ID, which the stop route needs.
    const sessionId = await session.start();

    return NextResponse.json({
      agent_id: sessionId,
      create_ts: Math.floor(Date.now() / 1000),
      state: session.status,
    } as AgentResponse);
  } catch (error) {
    // The SDK rejects invalid input before it sends a request.
    if (error instanceof V3ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error starting conversation:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start conversation',
      },
      { status: 500 },
    );
  }
}
