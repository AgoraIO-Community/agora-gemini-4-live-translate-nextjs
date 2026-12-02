# agora-gemini-4-live-translate — Next.js

Speak and hear it translated. A browser demo of live speech translation with the **Gemini 4 Live Translate** model (`gemini-4-live-translate`) on Agora Conversational AI Engine. You talk in your language; the agent speaks the translation back in the target language, and the transcript shows your source speech next to the translated text.

One `GeminiLive` provider handles audio in and translated audio out end to end; there is no separate STT, LLM, or TTS stage.

> **EAP only.** `gemini-4-live-translate` is an early-access model. It runs only on Agora's EAP host, gated by the `agora-feature: gemini` header. The `agora-agents` SDK picks that host and adds the header from the model name, so this demo never sets a URL or header itself. Model behavior, language support, and routing can change without notice. The demo also depends on an **unpublished** build of the `agora-agents` TypeScript SDK (see [Local SDK dependency](#local-sdk-dependency-temporary)).

Looking for a voice assistant that answers you, rather than translating? Use the conversational quickstart, [`agora-gemini-4-live-nextjs`](https://github.com/AgoraIO-Conversational-AI/agora-gemini-4-live-nextjs) (`gemini-4-live`).

## How it works

1. The pre-call card offers a **Translate to** picker and an **Echo speech already in the target language** toggle.
2. **Start Translating** mints an RTC + RTM token and calls `POST /api/invite-agent`.
3. The route starts a `GeminiLive` agent with `model: gemini-4-live-translate`, `translateTo`, and `echoTargetLanguage`.
4. You speak. The agent speaks the translation. The transcript labels your turns **Source** and the agent's turns **Translation**.

There is no greeting and no system prompt. Live-tested on the preview host: the translate model never speaks a greeting (it stays silent until you talk) and ignores a prompt (it translates it). The SDK EAP guide also warns that a translating session can close with a Gemini `1007` on `instructions`, `tools`, or `media_resolution`. There is no thinking level either.

## Parameters

| Parameter | Type | Default | Notes |
| --- | --- | --- | --- |
| `translate_to` | string | `es` | Target language. Vendor allow-list (below). Sent as `mllm.params.translate_to`. |
| `echo_target_language` | boolean | `false` | When `true`, speech that is already in the target language is spoken back too. When `false` it is skipped. Sent as `mllm.params.echo_target_language`. |

### Target languages

`translate_to` is a vendor allow-list, not a locale format. The UI and route accept only:

`es` (default), `fr`, `ja`, `pt`, `zh`, `ko`, `hi`, `ar`, `de`, `pt-BR`, `pt-PT`, `zh-CN`, `zh-Hans`, `cmn`.

Codes such as `es-ES`, `en-US`, `ja-JP`, `de-DE`, `ko-KR`, `es-MX`, and `spa` are rejected with `400`: the vendor would otherwise close the session mid-stream with an opaque `1007`.

## Request contract

`POST /api/invite-agent`:

```json
{ "requester_id": "1234", "channel_name": "ai-conversation-...", "translate_to": "es", "echo_target_language": false }
```

- `requester_id` and `channel_name` are required.
- `translate_to` must be in the allow-list; `echo_target_language` must be a boolean.
- `model` is optional. The only accepted value is `gemini-4-live-translate`; anything else returns `400`.
- `thinking_level` is not supported. Any value returns `400` (`thinking_level is not supported by gemini-4-live-translate`).

## Requirements

- Node.js 22+ and pnpm.
- Agora App ID, App Certificate, and a Google API key with Gemini Live EAP access.
- A local checkout of the `agora-agents` TypeScript SDK on the `preview-gemini-eap` branch, built (`pnpm build`), at `../../agora-agents-ts` relative to this folder.

## Local SDK dependency (temporary)

`package.json` points `agora-agents` at the local preview worktree:

```json
"agora-agents": "file:../../agora-agents-ts"
```

This is temporary until an SDK release with `GeminiLiveModels.Live4Translate` is published to npm. Then replace it with that version and run `pnpm install`.

While the `file:` dependency is in place:

- pnpm copies a snapshot of the SDK. After rebuilding the SDK, run `pnpm install --force` here to pick up the new `dist/`.
- CI (`.github/workflows/ci.yml`), the Dockerfile, and Vercel cannot resolve the path, because it sits outside this repo. Deploy only after switching to the published SDK.

## Run locally

Run these commands from this folder:

```bash
(cd ../../agora-agents-ts && pnpm build)   # only if dist/ is missing or stale
pnpm install
test -f .env.local || cp env.local.example .env.local
# Fill NEXT_PUBLIC_AGORA_APP_ID, NEXT_AGORA_APP_CERTIFICATE, and GOOGLE_API_KEY in .env.local.
pnpm dev
```

Next.js chooses an available port; open the Local URL it prints. Pick a target language, click **Start Translating**, and speak.

### Request shape

`/api/invite-agent` sends the SDK's GA Gemini MLLM `/join` body to the EAP host (`https://us-west-1-preview.ai.agora.io/api/conversational-ai-agent`) with `agora-feature: gemini`. `asr`, `llm`, and `tts` never appear.

- `properties`: `advanced_features: { enable_mllm: true, enable_rtm: true }`, `agent_rtc_uid`, `channel`, `mllm`, `parameters: { audio_scenario: "default", data_channel: "rtm", enable_metrics: true, enable_error_message: true }`, `remote_rtc_uids`, `token`.
- `mllm`: `vendor: "gemini"`, `url: "https://generativelanguage.googleapis.com"`, `api_key`, `params`. No `greeting_message`.
- `mllm.params`: `model: "gemini-4-live-translate"`, `voice: "Puck"`, `transcribe_agent`, `transcribe_user`, `translate_to`, `echo_target_language`. No `instructions`, no `thinking_level`.

The URL, voice, `advanced_features.enable_mllm`, and `audio_scenario` are SDK defaults. RTM, the two `transcribe_*` flags (the only source of transcript events for an MLLM), and `enable_metrics` / `enable_error_message` feed the transcript, latency chips, and error panel. `pnpm run verify:api` asserts the exact key sets. There is no `mllm.enable`: with it in the body, RTM `message.metrics` never arrive.

Session settings live in `app/api/invite-agent/route.ts`; client-safe model and language constants live in `lib/gemini-eap.ts`.

## Verify

```bash
pnpm run lint
pnpm run typecheck
pnpm run verify:api
pnpm run build
```

`pnpm run verify` runs all of these plus `pnpm run doctor`, which needs every value in `.env.local`. `verify:api` mocks the session start; it never calls Agora or Google.

With valid credentials, `node --import tsx scripts/live-gemini-smoke.ts` starts real translate agents, confirms `RUNNING`, and stops them. This incurs usage.

## Deploy

Deploy only after switching to a published `agora-agents` release. Set `NEXT_PUBLIC_AGORA_APP_ID`, server-only `NEXT_AGORA_APP_CERTIFICATE`, and server-only `GOOGLE_API_KEY`.

See [AGENTS.md](./AGENTS.md) and the [recipe contract](./docs/ai/RECIPE.md) for the request flow and extension points. Licensed under [MIT](./LICENSE).
