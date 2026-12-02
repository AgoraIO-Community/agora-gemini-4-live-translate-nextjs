# Gemini Live Translate Invite Config

Read this when changing the Next.js demo's translation settings or invite flow.

`app/api/invite-agent/route.ts` accepts `{ requester_id, channel_name,
translate_to?, echo_target_language?, model? }` and reads only `NEXT_PUBLIC_AGORA_APP_ID`,
`NEXT_AGORA_APP_CERTIFICATE`, and `GOOGLE_API_KEY` from `.env.local`. It
constructs `AgoraClient` and an `Agent` with one `GeminiLive` provider. There is
no separate STT, LLM, or TTS stage.

The model is fixed to `GeminiLiveModels.Live4Translate` (`gemini-4-live-translate`).
It follows the SDK's GA Gemini MLLM path: the SDK supplies
`advanced_features.enable_mllm` (never `mllm.enable`), the URL
(`https://generativelanguage.googleapis.com`), the `Puck` voice, the default
`audio_scenario`, and picks the EAP host and `agora-feature: gemini` from the
model name; the route sets none of them.

- `translateTo` (allow-list, default `es`) and `echoTargetLanguage` (default
  `false`) are the only model options. No prompt, greeting, or thinking level:
  instructions, tools, and `media_resolution` are dropped while translating (a
  `1007` close is possible); live-tested, the translate model never spoke a
  greeting and translated a prompt instead of following it.
- A `model` other than `gemini-4-live-translate`, any `thinking_level`, a
  non-boolean `echo_target_language`, or a `translate_to` outside the allow-list
  in `lib/gemini-eap.ts` returns `400`. Off-list codes would otherwise close
  the session mid-stream with an opaque `1007`.

The route uses `DEFAULT_AGENT_UID`, shared with the browser client. It sends
the SDK's GA Gemini MLLM `/join` body, identical to `models/gemini-3.8-live`
apart from the model:

- `properties`: `advanced_features` `{ enable_mllm: true, enable_rtm: true }`,
  `agent_rtc_uid`, `channel`, `mllm`, `parameters` `{ audio_scenario: "default", data_channel: "rtm", enable_metrics: true, enable_error_message: true }`,
  `remote_rtc_uids`, `token`. No `asr`, `llm`, or `tts`.
- `mllm`: `vendor`, `url`, `api_key`, `params` (no `greeting_message`).
  `params`: `model`, `voice`, `transcribe_agent`, `transcribe_user`,
  `translate_to`, `echo_target_language` (no `instructions`, no `thinking_level`).
- Recipe additions (same as the original recipe): RTM
  (`enable_rtm`, `data_channel`), the `transcribe_*` flags, and
  `enable_metrics`/`enable_error_message` for the latency chips and error panel,
  and the two Live Translate params.
  Removed: `idle_timeout`, `enable_string_uid`,
  `language_codes`, `turn_detection`, `failure_message`, `enable_tools`.
  `audio_scenario` and `enable_mllm` are SDK defaults, not recipe additions.
- No `mllm.enable`. When it is in the body, alone or alongside `enable_mllm`,
  RTM `message.metrics` never arrive (live A/B tested on production and the
  preview host), so the latency chips stay empty. The SDK never sends it.

The session binds to the
requester's RTC channel; `/api/stop-conversation` stops it by agent ID through
`createPreviewRoute(client, [PreviewFeatures.Gemini])`.

Verify the request shape with `TMPDIR=/private/tmp pnpm run verify:api`.
With credentials, `TMPDIR=/private/tmp pnpm node --import tsx
scripts/live-gemini-smoke.ts` starts translate agents, checks `RUNNING`,
and stops them.
