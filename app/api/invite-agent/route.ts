import { NextRequest, NextResponse } from 'next/server';
import {
  Agent,
  Area,
  AgoraClient,
  GeminiLive,
  GeminiLiveModels,
} from 'agora-agents';
import { ClientStartRequest, AgentResponse } from '@/types/conversation';
import { DEFAULT_AGENT_UID } from '@/lib/agora';
import {
  DEFAULT_TRANSLATE_TO,
  TRANSLATE_MODEL,
  isTranslateToCode,
} from '@/lib/gemini-eap';

// agentUid identifies the AI in the RTC channel — must match the client default.
const agentUid = String(DEFAULT_AGENT_UID);

// This recipe runs one model: gemini-4-live-translate (Live Translate, EAP).
// It follows the GA Gemini MLLM path: the SDK sends the same body as
// models/gemini-3.8-live (advanced_features.enable_mllm, never mllm.enable,
// which suppresses RTM message.metrics; default URL and voice, default audio
// scenario) and picks the EAP endpoint (`agora-feature: gemini`) from the
// model name alone. The route never sets a URL, voice, or header itself.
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

    // AgentSession detects the Gemini Live EAP model and pins the EAP
    // route and `agora-feature: gemini` gate automatically.
    // area: change to Area.EU or Area.AP for European or Asia-Pacific deployments.
    const client = new AgoraClient({
      area: Area.US,
      appId,
      appCertificate,
    });

    // Pipeline: one Gemini Live Translate MLLM (speech in, translated speech
    // out) via the EAP endpoint. The request is the SDK's GA Gemini MLLM body
    // plus RTM, the metrics and error parameters, the transcribe flags, and the
    // two Live Translate params (`translate_to`, `echo_target_language`).
    //
    // No system prompt and no greeting. Live-tested on the preview host:
    // the translate model never speaks a greeting (it stays silent until the
    // user talks) and ignores the prompt (it translates it instead). The SDK
    // EAP guide also warns that a translating session can close with a Gemini
    // 1007 on `instructions`, `tools`, or `media_resolution`.
    const agent = new Agent({
      client,
      // Same as the original recipe: RTM carries transcripts (Agora toolkit),
      // state, latency metrics, and errors to the browser.
      parameters: {
        data_channel: 'rtm',
        enable_error_message: true, // emits AGENT_ERROR payloads
        enable_metrics: true, // emits AGENT_METRICS latency payloads
      },
    })
      .withAdvancedFeatures({ enable_rtm: true })
      .withMllm(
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
    });

    const agentId = await session.start();

    return NextResponse.json({
      agent_id: agentId,
      create_ts: Math.floor(Date.now() / 1000),
      state: 'RUNNING',
    } as AgentResponse);
  } catch (error) {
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
