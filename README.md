# agora-gemini-4-live-translate — Next.js

Speak and hear it translated. A browser demo of live speech translation with the **Gemini 4 Live Translate** model (`gemini-4-live-translate`) on Agora Conversational AI Engine. You talk in your language; the agent speaks the translation back in the target language, and the transcript shows your source speech next to the translated text.

One `GeminiLive` provider handles audio in and translated audio out end to end; there is no separate STT, LLM, or TTS stage.

> The `agora-agents` SDK routes `gemini-4-live-translate` to the right Agora endpoint and adds the required request headers from the model name, so this demo never sets a host URL or header itself. Language support and model behavior are controlled by Google and can change.

Looking for a voice assistant that answers you, rather than translating? Use the conversational quickstart, [`agora-gemini-4-live-nextjs`](https://github.com/AgoraIO-Community/agora-gemini-4-live-nextjs) (`gemini-4-live`).

## How it works

1. The pre-call card offers a **Translate to** picker and an **Echo speech already in the target language** toggle.
2. **Start Translating** mints an RTC + RTM token and calls `POST /api/invite-agent`.
3. The route starts a `GeminiLive` agent with `model: gemini-4-live-translate`, `translateTo`, and `echoTargetLanguage`.
4. You speak. The agent speaks the translation. The transcript labels your turns **Source** and the agent's turns **Translation**.

There is no greeting and no system prompt. The translate model never speaks a greeting (it stays silent until you talk) and ignores a prompt (it translates it). A translating session can close with a Gemini `1007` on `instructions`, `tools`, or `media_resolution`. There is no thinking level either.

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

- Node.js 22+ and pnpm 10+.
- An Agora project with an App ID and App Certificate ([Agora Console](https://console.agora.io)).
- A Google API key with Gemini Live access.

## Environment variables

Copy [`.env.local.example`](./.env.local.example) to `.env.local` and fill in:

| Variable | Scope | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_AGORA_APP_ID` | client + server | Agora App ID. |
| `NEXT_AGORA_APP_CERTIFICATE` | server only | Agora App Certificate. |
| `GOOGLE_API_KEY` | server only | Google API key for Gemini Live. |

## Dependency notes

`agora-agents` is pinned to `2.16.0`. `agora-agents` 2.16.0 with `agora-token` 2.0.7 issues ConvoAI tokens that expire after 1 second, so `agora-token` is pinned to `2.0.6` in `package.json` and in the `pnpm-workspace.yaml` override. Remove both pins once you use `agora-agents` 2.16.1 or later.

## Run locally

Run these commands from this folder:

```bash
pnpm install
test -f .env.local || cp .env.local.example .env.local
# Fill NEXT_PUBLIC_AGORA_APP_ID, NEXT_AGORA_APP_CERTIFICATE, and GOOGLE_API_KEY in .env.local.
pnpm dev
```

Next.js chooses an available port; open the Local URL it prints. Pick a target language, click **Start Translating**, and speak.

### Request shape

`/api/invite-agent` sends the SDK's GA Gemini MLLM `/join` body to the Agora Conversational AI Engine; the SDK picks the endpoint and headers for the model. `asr`, `llm`, and `tts` never appear.

- `properties`: `advanced_features: { enable_mllm: true, enable_rtm: true }`, `agent_rtc_uid`, `channel`, `mllm`, `parameters: { audio_scenario: "default", data_channel: "rtm", enable_metrics: true, enable_error_message: true }`, `remote_rtc_uids`, `token`.
- `mllm`: `vendor: "gemini"`, `url: "https://generativelanguage.googleapis.com"`, `api_key`, `params`. No `greeting_message`.
- `mllm.params`: `model: "gemini-4-live-translate"`, `voice: "Puck"`, `transcribe_agent`, `transcribe_user`, `translate_to`, `echo_target_language`. No `instructions`, no `thinking_level`.

The URL, voice, `advanced_features.enable_mllm`, and `audio_scenario` are SDK defaults. RTM, the two `transcribe_*` flags (the only source of transcript events for an MLLM), and `enable_metrics` / `enable_error_message` feed the transcript, latency chips, and error panel. `pnpm run verify:api` asserts the exact key sets. There is no `mllm.enable`: with it in the body, RTM `message.metrics` never arrive.

Session settings live in `app/api/invite-agent/route.ts`; client-safe model and language constants live in `lib/gemini-translate.ts`.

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

Set `NEXT_PUBLIC_AGORA_APP_ID`, server-only `NEXT_AGORA_APP_CERTIFICATE`, and server-only `GOOGLE_API_KEY` in your host (for example Vercel), or build the included `Dockerfile`.

## Troubleshooting

- **Agent disconnects right after starting:** check `agora-token` resolves to `2.0.6` (`pnpm why agora-token`). See [Dependency notes](#dependency-notes).
- **`400 Unsupported translate_to language`:** use one of the codes listed under [Target languages](#target-languages).

See [AGENTS.md](./AGENTS.md) and the [recipe contract](./docs/ai/RECIPE.md) for the request flow and extension points. Licensed under [MIT](./LICENSE).
