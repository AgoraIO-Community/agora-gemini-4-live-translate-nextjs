---
recipe_version: 0.1.0
recipe_status: experimental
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

# Quickstart Recipe Profile

- Slug: `agora-gemini-4-live-translate-nextjs`
- Name: Gemini 4 Live Translate for Next.js
- Derived from: the combined Gemini EAP Next.js recipe (now `agora-gemini-4-live-nextjs`, conversational only), itself adapted from `agora-gemini-mllm-nextjs`.

This repo is a reusable quickstart sample for building browser live-translation experiences with Agora Conversational AI Engine and the Gemini Live Translate early-access (EAP) model, `gemini-4-live-translate`.

## Recipe Role

- Role: `base` quickstart recipe.
- Target audience: developers trying Gemini Live Translate in a production-style Next.js app.
- Reuse model: clone, bind project, run, then customize the target-language list, echo default, or UI.

## Recipe Scope

This base recipe provides a copyable browser live-translation starter with:

- browser RTC audio and RTM event transport
- server-side token, invite, and stop routes; the optional custom LLM route is unused by this MLLM demo
- one Gemini Live Translate MLLM provider (`gemini-4-live-translate`): speech in, translated speech out; no separate STT, LLM, or TTS stage
- pre-call target-language select and echo toggle, plus in-call, Source/Translation transcript, metrics, and connection-status UI

## Preview / EAP Caveats

- The model is early access and runs only on Agora's EAP endpoint behind `agora-feature: gemini`. They follow the SDK's GA Gemini MLLM path: the body matches `models/gemini-3.8-live` apart from the model (`advanced_features.enable_mllm` merged with `enable_rtm`, never `mllm.enable`, which suppresses RTM `message.metrics`; default URL `https://generativelanguage.googleapis.com`, default voice `Puck`, default audio scenario), and the SDK pins the preview route from `mllm.params.model` alone. Do not hand-roll URLs, voices, or headers.
- **Unpublished SDK.** `agora-agents` is wired to the local `preview-gemini-eap` worktree with `"agora-agents": "file:../../agora-agents-ts"`. This is temporary until an SDK release with `GeminiLiveModels.Live4Translate` is published. Until then, CI, Docker, and Vercel builds cannot resolve the dependency, and SDK rebuilds need `pnpm install --force` here.
- `translate_to` is a vendor allow-list: `es fr ja pt zh ko hi ar de pt-BR pt-PT zh-CN zh-Hans cmn`. Other codes (for example `es-ES`, `en-US`, `ja-JP`, `de-DE`, `ko-KR`, `es-MX`, `spa`) close the session mid-stream with an opaque `1007`, so the route rejects them with `400`.
- The model drops `system_instruction`, tools, and `media_resolution` while translating (a `1007` close is possible), so the route sends no prompt or greeting. Live-tested: it never speaks a greeting and ignores the prompt (it translates the question instead), while translation keeps working.
- There is no thinking level: the route rejects `thinking_level` with `400`. This demo does not send context updates.
- Model IDs, allow-lists, and routing are subject to change while the program is in EAP.

## Baseline Implementation Guidance

This demo adapts the combined Gemini EAP recipe and the official `agora-gemini-mllm-nextjs` recipe, itself derived from the Agora Next.js quickstart. Use its source and progressive disclosure docs as the starting point for further customization.

Do not recreate Agora ConvoAI integration from memory. Provider schemas, SDK builder fields, token behavior, and RTM event details can drift. For a new baseline implementation, follow [L1/L2/from_scratch_bootstrap.md](L1/L2/from_scratch_bootstrap.md) while copying verified patterns from this repo.

## Extension Points

- `api.routes`: add browser-facing routes under `app/api`, with shared request/response types in `types/conversation.ts` when the client consumes them.
- `pipeline.providers`: configure the single `GeminiLive` provider in `app/api/invite-agent/route.ts`. The model is fixed to `GeminiLiveModels.Live4Translate`; set `translateTo` and `echoTargetLanguage`.
- `ui.conversation`: customize the pre-call (`TranslateOptions`), in-call, transcript, and metrics components. The model ID, the translate allow-list, and language labels live in `lib/gemini-eap.ts` (client-safe; must not import `agora-agents`).

## Invariants

- Keep `RtcTokenBuilder.buildTokenWithRtm` for RTM-capable tokens.
- Preserve the working token, invite, RTC, RTM, and transcript flow when customizing this derived demo.
- Preserve StrictMode `isReady` guard for join/mic initialization.
- Preserve UID remap (`uid="0"`) and `INTERRUPTED` message-list inclusion.
- `translate.allow-list`: validate `translate_to` server-side against the vendor allow-list in `lib/gemini-eap.ts`; keep the UI select limited to the same list.
- Keep `TRANSLATE_MODEL` in `lib/gemini-eap.ts` in sync with the SDK `GeminiLiveModels.Live4Translate`; `pnpm run verify:api` asserts this.
- Keep documentation synchronized when workflows/contracts change.

## Stable Contracts

- `GET /api/generate-agora-token` returns `{ token, uid, channel }`.
- `POST /api/invite-agent` accepts `{ requester_id, channel_name, translate_to?, echo_target_language?, model? }`. `translate_to` (allow-list, default `es`) and `echo_target_language` (boolean, default `false`) configure the translation. `model`, if sent, must be `gemini-4-live-translate`. Any `thinking_level` returns `400`. It returns the agent id/state payload.
- `POST /api/stop-conversation` accepts `{ agent_id }`, stops through the SDK preview route with the `gemini` feature, and treats already-stopping sessions as success.
- Required env vars are `NEXT_PUBLIC_AGORA_APP_ID`, `NEXT_AGORA_APP_CERTIFICATE`, and server-only `GOOGLE_API_KEY`. No other secrets.
- `components/LandingPage.tsx` owns pre-call bootstrap and RTM client lifecycle.
- `components/ConversationComponent.tsx` owns joined-session RTC/toolkit lifecycle.
- `lib/conversation.ts` owns transcript normalization helpers.

## Internal / Subject to Change

- Visual styling and copy in the quickstart UI.
- The EAP model ID, the translate allow-list, and voice defaults; update `lib/gemini-eap.ts`, docs, and checks when changing them.
- Connection issue display heuristics and metric chip presentation.

## Consumer Onboarding Recipe

1. Check out the `agora-agents` TypeScript SDK `preview-gemini-eap` branch at `../../agora-agents-ts` and run `pnpm build` there (temporary, until the SDK is published).
2. Install the demo dependencies with `pnpm install`.
3. Set `NEXT_PUBLIC_AGORA_APP_ID`, `NEXT_AGORA_APP_CERTIFICATE`, and `GOOGLE_API_KEY` in `.env.local`.
4. Run `pnpm run doctor` and `pnpm dev`; Next chooses an available port.
5. Validate with `pnpm run lint`, `pnpm run typecheck`, `pnpm run verify:api`, and `pnpm run build` (or `pnpm run verify`) before sharing modifications.
6. Customize the translation settings and UI using the supported surfaces above.

## Verification

- `pnpm run lint`, `pnpm run typecheck`, `pnpm run verify:api`, `pnpm run build`: safe without live credentials. `verify:api` mocks session start and checks validation (including the `model`/`thinking_level` 400s), the allow-list, SDK default URL/voice, translate fields, and the stop-route `agora-feature: gemini` header.
- `pnpm run doctor` / `pnpm run verify`: need all three values in `.env.local`.
- `node --import tsx scripts/live-gemini-smoke.ts`: starts and stops real translate agents. Incurs usage; run only when live testing is intended.
