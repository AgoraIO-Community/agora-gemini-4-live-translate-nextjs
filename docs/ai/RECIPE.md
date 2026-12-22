---
recipe_version: 0.1.0
recipe_status: stable
extension_points:
  - api.routes
  - pipeline.providers
  - ui.conversation
invariants:
  - baseline.sample-derived
  - tokens.rtc-rtm
  - lifecycle.strict-mode
  - transcript.uid-remap
  - translate.allow-list
stable_contracts:
  - env.required
  - api.token
  - api.invite-agent
  - api.stop-conversation
---

# Build live speech translation with Gemini Live Translate and Next.js

## Goal

Build or run a Next.js app that translates speech live. The browser joins an Agora channel and publishes microphone audio. A server route starts an Agora Conversational AI agent backed by the Gemini Live Translate model (`gemini-4-live-translate`). The agent speaks the translation into the channel, and the page shows a Source transcript (what the user said) next to a Translation transcript (what the agent said), plus latency chips and connection status. The user picks one target language before the call and can turn on echo of speech already in that language.

| Item | Value |
| --- | --- |
| Slug | `agora-gemini-4-live-translate-nextjs` |
| Repository | https://github.com/AgoraIO-Community/agora-gemini-4-live-translate-nextjs |
| Agent SDK | `agora-agents` `^3.0.0` (npm; v3 platform, `https://agents.api.agora.io`) |
| Model | `gemini-4-live-translate` |
| Data channel | RTM (transcripts, state, metrics, errors) |

## Prerequisites

- Node.js 22 or newer (`.nvmrc` says 24) and pnpm 10 or newer. The scripts refuse to run under npm or yarn.
- Next.js 16 (App Router), React 19, TypeScript 5.
- Browser SDKs: `agora-rtc-sdk-ng`, `agora-rtc-react`, `agora-rtm`, `agora-agent-client-toolkit` 2.10.0, `agora-agent-uikit` 1.1.0.
- Server package: `agora-agents` 3.0.0+ (`generateClientToken` replaces `agora-token` for the browser token).
- An Agora project with an App ID and App Certificate (Agora Console).
- A Google API key with Gemini Live access.

## Quick start

```bash
git clone https://github.com/AgoraIO-Community/agora-gemini-4-live-translate-nextjs.git
cd agora-gemini-4-live-translate-nextjs
pnpm install
cp .env.local.example .env.local
```

Set these in `.env.local`:

| Variable | Scope | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_AGORA_APP_ID` | client and server | Agora App ID |
| `NEXT_AGORA_APP_CERTIFICATE` | server only | Agora App Certificate |
| `GOOGLE_API_KEY` | server only | Google API key with Gemini Live access |

Run it:

```bash
pnpm run doctor
pnpm dev
```

`pnpm dev` runs `next dev --webpack`. Open the Local URL it prints (normally http://localhost:3000), allow microphone access, pick a target language, click Start Translating, and speak. For a production-style run, use `pnpm build` then `pnpm start`; `pnpm start` serves the standalone build on `PORT` (default 3000) and moves to the next free port if that one is busy.

## Architecture

Components:

- Browser: `components/LandingPage.tsx` fetches the token, logs in to RTM and calls the invite and stop routes. `components/ConversationComponent.tsx` joins RTC, publishes the microphone and subscribes to transcript, state, metrics and error events through `AgoraVoiceAI`.
- Next.js server routes under `app/api/`: token, invite-agent, stop-conversation.
- Agora: RTC carries audio, RTM carries events, and Conversational AI Engine runs the agent.
- Gemini Live Translate: the model the agent streams audio to.

Flow:

1. The browser calls `GET /api/generate-agora-token` and gets `{ token, uid, channel }`. The token covers RTC and RTM.
2. The browser logs in to RTM, joins the RTC channel and publishes the microphone.
3. The browser calls `POST /api/invite-agent` with the channel, its UID and the language options.
4. The route validates the request and starts a `GeminiLive` agent with the `agora-agents` SDK. The agent only listens to the requesting UID.
5. The agent streams the user's audio to Gemini and plays the translated speech into the channel.
6. Transcript, state, metrics and error events arrive in the browser over RTM and render in the transcript panel and metric chips.
7. On end, the browser calls `POST /api/stop-conversation` with the `agent_id`.

Key files:

- [app/api/generate-agora-token/route.ts](../../app/api/generate-agora-token/route.ts): RTC and RTM client token (`generateClientToken`, 1 hour).
- [app/api/invite-agent/route.ts](../../app/api/invite-agent/route.ts): validation and agent construction.
- [app/api/stop-conversation/route.ts](../../app/api/stop-conversation/route.ts): stops the agent; an agent that is already stopping or gone counts as success.
- [lib/gemini-translate.ts](../../lib/gemini-translate.ts): model ID, language allow-list, default language and labels. Client-safe, so it must not import `agora-agents`.
- [lib/agora.ts](../../lib/agora.ts): `DEFAULT_AGENT_UID` (123456), shared by the invite route and the browser.
- [lib/conversation.ts](../../lib/conversation.ts): transcript normalization and the `uid="0"` remap.
- [types/conversation.ts](../../types/conversation.ts): request and response types.
- [components/TranslateOptions.tsx](../../components/TranslateOptions.tsx): language select and echo toggle.
- [components/QuickstartTranscriptPanel.tsx](../../components/QuickstartTranscriptPanel.tsx) and [components/QuickstartPipelineMetrics.tsx](../../components/QuickstartPipelineMetrics.tsx): transcript and latency UI.

## How the agent is configured

`app/api/invite-agent/route.ts` builds the agent from the SDK. The model is `GeminiLiveModels.Live4Translate`; the SDK starts an ephemeral session and adds the `agora-feature: gemini` header from the model name, so the route sets no URL, voice or header.

```typescript
const MODEL = GeminiLiveModels.Live4Translate;

const client = new AgoraClient({ appId, appCertificate }); // https://agents.api.agora.io

// No instructions or greeting: the translate model ignores a prompt and never greets.
const agent = new Agent({ client }).withMllm(
  new GeminiLive({
    apiKey: requireEnv('GOOGLE_API_KEY'),
    model: MODEL,
    translateTo: translate_to ?? DEFAULT_TRANSLATE_TO,
    echoTargetLanguage: echo_target_language ?? false,
    transcribeAgent: true,
    transcribeUser: true,
  }),
);

const session = agent.createSession({
  channel: channel_name,
  agentUid,
  remoteUids: [requester_id],
  maxDuration: 3600,       // seconds; replaces v2 expiresIn
  audioScenario: 'chorus', // transport.audio_scenario
});
const sessionId = await session.start(); // returned to the browser as agent_id
```

The SDK starts an ephemeral v3 session (`POST /v1/projects/{appid}/sessions/ephemeral` on `https://agents.api.agora.io`) and adds `agora-feature: gemini`. The body is `agent { pipeline { mode: "realtime", mllm } }` (no `instructions` or `greeting`), `transport { type: "rtc", channel, uid, subscribe_uids, token, audio_scenario: "chorus" }` and `lifecycle { max_duration_ms: 3600000 }`. `mllm` is `{ vendor: "gemini", model: "gemini-4-live-translate", credential: { mode: "byok", fields: { api_key } }, params: { voice: "Puck", translate_to, echo_target_language, transcribe_agent, transcribe_user } }`. No `asr`, `llm` or `tts`. v3 always delivers transcripts, state, metrics and errors over RTM, so there are no `parameters` or `advanced_features`.

- `translateTo` is the target language. Default `es`, restricted to the allow-list in `lib/gemini-translate.ts`.
- `echoTargetLanguage` makes the agent speak back input that is already in the target language. Default `false`.
- `transcribeAgent` and `transcribeUser` are the only source of transcript events for the browser.
- There is no system prompt, greeting or thinking level.

Server API contract:

- `GET /api/generate-agora-token?uid=<int>&channel=<name>` returns `{ token, uid, channel }`. Both query parameters are optional; a random UID and channel name are generated when they are missing.
- `POST /api/invite-agent` takes `{ requester_id, channel_name, translate_to?, echo_target_language?, model? }` and returns `{ agent_id, create_ts, state }` (`agent_id` is the v3 session ID, `state` the SDK session status). A channel over 64 bytes, a `requester_id` over 2147483647 or an SDK validation error (`V3ValidationError`) returns `400`.
  - `requester_id` and `channel_name` are required (`400` if missing).
  - `translate_to` must be on the allow-list (`400` otherwise).
  - `echo_target_language` must be a boolean (`400` otherwise).
  - `model`, if sent, must be `gemini-4-live-translate` (`400` otherwise).
  - Any `thinking_level` returns `400`.
  - Missing server env vars or SDK errors return `500` with an `error` message.
- `POST /api/stop-conversation` takes `{ agent_id }` and returns `{ success: true }`, or `{ success: true, state: "already-stopping" }` when the agent is already shutting down or gone. A missing `agent_id` returns `400`.

## Customize

- Target languages: edit `TRANSLATE_TO_CODES` and `TRANSLATE_TO_LABELS` in `lib/gemini-translate.ts`. The UI select and the route validation both read this list. Only add codes the vendor accepts.
- Default language: edit `DEFAULT_TRANSLATE_TO` in `lib/gemini-translate.ts`; `components/LandingPage.tsx` uses it as the initial selection.
- Echo default: change `echo_target_language ?? false` in `app/api/invite-agent/route.ts`, and the initial `echoTargetLanguage` state in `components/LandingPage.tsx` so the UI matches.
- Port: `pnpm dev` takes Next.js defaults (for example `pnpm dev -p 4000`). `pnpm start` reads `PORT`.
- UI: edit `components/QuickstartPreCallCard.tsx`, `components/TranslateOptions.tsx`, `components/QuickstartTranscriptPanel.tsx`, `components/QuickstartPipelineMetrics.tsx` and `components/QuickstartConversationLayout.tsx`.
- Anything in the agent request body: edit `app/api/invite-agent/route.ts`, then update the exact key-set assertions in `scripts/verify-api-contracts.ts`.

After any change to routes or contracts, update the matching files in `docs/ai/` and run the checks below.

## Verify

```bash
pnpm run lint
pnpm run typecheck
pnpm run verify:api
pnpm run build
```

`pnpm run verify` runs `doctor`, `lint`, `typecheck`, `verify:api` and `build` in order. `doctor` needs all three values set in `.env.local`. `verify:api` mocks the session start and makes no calls to Agora or Google. It checks request validation, the allow-list, the translate fields, the join URL and `agora-feature` header on both routes, and the SDK default Gemini URL and voice.

Success: every command exits 0. In the running app, the transcript shows a Source turn when you speak, a Translation turn follows, and you hear the translation in the target language.

Optional live check: `node --import tsx scripts/live-gemini-smoke.ts` starts and stops real translate agents using your credentials. It incurs usage.

## Gotchas

- Only codes in `TRANSLATE_TO_CODES` work (see `lib/gemini-translate.ts`). Codes such as `es-ES`, `en-US` or `es-MX` start fine, then the vendor closes the session mid-stream with an opaque `1007`. The route rejects them up front.
- Do not add a prompt, greeting, tools or `media_resolution`. The model ignores a prompt (it translates it) and speaks no greeting. A translating session can close with `1007` on `instructions`, tools or `media_resolution`. The agent stays silent until the user speaks.
- There is no thinking level, so `thinking_level` returns `400`.
- `GOOGLE_API_KEY` is required. Without it the invite route returns `500`. Without the Agora variables, all three routes return `500`.
- v3 always delivers transcripts, state, metrics and errors over RTM; there are no `parameters` or `advanced_features` to set. The chips show the latest `mllm` and `llm` metrics.
- Keep `generateClientToken` (RTC + RTM). An RTC-only token breaks RTM login and transcripts.
- Keep `DEFAULT_AGENT_UID` the same in the invite route and the browser.
- Keep the `isReady` guard in `components/ConversationComponent.tsx`. Removing it double-initializes join and microphone under React StrictMode. Do not call `client.leave()` or close the microphone track manually; the hooks own that cleanup.
- Keep the remap of toolkit `uid="0"` to the local UID and keep `INTERRUPTED` turns in the message list. Otherwise user turns render as agent turns and the transcript may not open on the first interrupted turn.
- Stop by session ID with `client.sessions.stop({ agentSessionId })` (v3 `sessions/{id}:stop`); it needs no `agora-feature` header. 404 `TaskNotFound` and 409 `TaskNotRunning`/`TaskConflict` count as already stopped.
- Keep `TRANSLATE_MODEL` in `lib/gemini-translate.ts` equal to `GeminiLiveModels.Live4Translate`; `verify:api` asserts this.

## Related docs

- [L0 repo card](L0_repo_card.md)
- [L1 setup](L1/01_setup.md)
- [L1 architecture](L1/02_architecture.md)
- [L1 code map](L1/03_code_map.md)
- [L1 conventions](L1/04_conventions.md)
- [L1 workflows](L1/05_workflows.md)
- [L1 interfaces](L1/06_interfaces.md)
- [L1 gotchas](L1/07_gotchas.md)
- [L1 security](L1/08_security.md)
- [Rebuild from scratch](L1/L2/from_scratch_bootstrap.md)
- [Invite agent config](L1/L2/invite_agent_config.md)
- [Token model](L1/L2/token_model.md)
- [Transcript pipeline](L1/L2/transcript_pipeline.md)
