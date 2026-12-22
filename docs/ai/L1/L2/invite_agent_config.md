# Gemini Live Translate Invite Config

Read this when changing the Next.js demo's translation settings or invite flow.

`app/api/invite-agent/route.ts` accepts `{ requester_id, channel_name,
translate_to?, echo_target_language?, model? }` and reads only `NEXT_PUBLIC_AGORA_APP_ID`,
`NEXT_AGORA_APP_CERTIFICATE`, and `GOOGLE_API_KEY` from `.env.local`. It
constructs `AgoraClient` and an `Agent` with one `GeminiLive` provider. There is
no separate STT, LLM, or TTS stage.

The model is fixed to `GeminiLiveModels.Live4Translate` (`gemini-4-live-translate`).
The SDK supplies the `Puck` voice and the `agora-feature: gemini` header; the route sets no URL, voice or header.

- `translateTo` (allow-list, default `es`) and `echoTargetLanguage` (default
  `false`) are the only model options. No prompt, greeting, or thinking level:
  instructions, tools, and `media_resolution` are dropped while translating (a
  `1007` close is possible); live-tested, the translate model never spoke a
  greeting and translated a prompt instead of following it.
- A `model` other than `gemini-4-live-translate`, any `thinking_level`, a
  non-boolean `echo_target_language`, or a `translate_to` outside the allow-list
  in `lib/gemini-translate.ts` returns `400`. Off-list codes would otherwise close
  the session mid-stream with an opaque `1007`.

The route uses `DEFAULT_AGENT_UID`, shared with the browser client.
The SDK starts an ephemeral v3 session (`POST /v1/projects/{appid}/sessions/ephemeral` on `https://agents.api.agora.io`) and adds `agora-feature: gemini`. The body is `agent { pipeline { mode: "realtime", mllm } }` (no `instructions` or `greeting`), `transport { type: "rtc", channel, uid, subscribe_uids, token, audio_scenario: "chorus" }` and `lifecycle { max_duration_ms: 3600000 }`. `mllm` is `{ vendor: "gemini", model: "gemini-4-live-translate", credential: { mode: "byok", fields: { api_key } }, params: { voice: "Puck", translate_to, echo_target_language, transcribe_agent, transcribe_user } }`. No `asr`, `llm` or `tts`. v3 always delivers transcripts, state, metrics and errors over RTM, so there are no `parameters` or `advanced_features`.

Session options: `maxDuration: 3600` (seconds, `lifecycle.max_duration_ms`) and
`audioScenario: 'chorus'`. `/api/stop-conversation` stops the session by ID with
`client.sessions.stop` (no feature header); 404 and 409 `TaskNotRunning` count as
already stopped.

Verify the request shape with `TMPDIR=/private/tmp pnpm run verify:api`.
With credentials, `TMPDIR=/private/tmp pnpm node --import tsx
scripts/live-gemini-smoke.ts` starts translate agents, checks the session is `running`
(`client.sessions.get`), and stops them.
