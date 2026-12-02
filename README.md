# agora-gemini-4-live-translate

A Next.js demo of live speech-to-speech translation with Gemini 4 Live Translate (`gemini-4-live-translate`) on Agora Conversational AI Engine. You speak in your language, the agent speaks the translation back, and the transcript shows your speech next to the translated text.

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

## Run locally

```bash
pnpm install
test -f .env.local || cp .env.local.example .env.local
# Fill in the three values in .env.local.
pnpm dev
```

Open the Local URL that Next.js prints, pick a target language, click Start Translating, and speak.

## How it works

- The browser requests an RTC + RTM token from `/api/generate-agora-token` and joins the channel.
- `POST /api/invite-agent` starts a `GeminiLive` agent with the translate model, using the `agora-agents` SDK.
- The agent listens to your audio and speaks the translation into the channel. It stays silent until you talk and takes no prompt or greeting.
- Transcript events arrive over RTM and are shown as Source and Translation turns.
- Session settings live in `app/api/invite-agent/route.ts`; model and language constants live in `lib/gemini-translate.ts`.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `translate_to` | `es` | Target language. |
| `echo_target_language` | `false` | Speak back speech that is already in the target language. |

Supported `translate_to` codes: `es`, `fr`, `ja`, `pt`, `zh`, `ko`, `hi`, `ar`, `de`, `pt-BR`, `pt-PT`, `zh-CN`, `zh-Hans`, `cmn`. Other codes are rejected by the API.

## Verify

```bash
pnpm run lint
pnpm run typecheck
pnpm run verify:api
pnpm run build
```

`pnpm run verify` runs these plus `pnpm run doctor`, which needs the values in `.env.local`. `verify:api` mocks the session start and makes no network calls to Agora or Google.

With valid credentials, `node --import tsx scripts/live-gemini-smoke.ts` starts real translate agents, confirms they are running, and stops them. This incurs usage.

## Deploy

Set the three environment variables in your host (for example Vercel), or build the included `Dockerfile`.

See [AGENTS.md](./AGENTS.md) and the [recipe contract](./docs/ai/RECIPE.md) for the request flow and extension points. Licensed under [MIT](./LICENSE).
