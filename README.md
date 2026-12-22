# agora-gemini-4-live-translate

A Next.js demo of live speech-to-speech translation with Gemini 4 Live Translate (`gemini-4-live-translate`) on Agora Conversational AI Engine, using the v3 platform (`https://agents.api.agora.io`) through `agora-agents` 3.0.0. Each session is an early access ephemeral session; the SDK adds the `agora-feature: gemini` header. The v2 version is on the [`v2` branch](https://github.com/AgoraIO-Community/agora-gemini-4-live-translate-nextjs/tree/v2). You speak in your language, the agent speaks the translation back, and the transcript shows your speech next to the translated text.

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
pnpm dev
```

Open the URL that `pnpm dev` prints, choose a target language, click Start Translating, and speak.

## How it works

- The browser requests an RTC + RTM token from `/api/generate-agora-token` and joins the channel.
- `POST /api/invite-agent` starts the translation agent.
- The agent listens to your audio and speaks the translation into the channel. The agent takes no prompt or greeting.
- Transcript events arrive over RTM and are shown as Source and Translation turns.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `translate_to` | `es` | Target language. |
| `echo_target_language` | `false` | Speak back speech that is already in the target language. |

Supported `translate_to` codes: `es`, `fr`, `ja`, `pt`, `zh`, `ko`, `hi`, `ar`, `de`, `pt-BR`, `pt-PT`, `zh-CN`, `zh-Hans`, `cmn`. Other codes return a 400.

## Verify

```bash
pnpm run lint
pnpm run typecheck
pnpm run verify:api
pnpm run build
```

`pnpm run verify` runs `pnpm run doctor` and then these. `doctor` needs the values in `.env.local`. `verify:api` mocks the session start and makes no network calls to Agora or Google.

With valid credentials, `node --import tsx scripts/live-gemini-smoke.ts` starts real translate agents, confirms they are running, and stops them. This incurs usage.

## Deploy

Set the three environment variables in your host (for example Vercel), or build the included `Dockerfile`.

See [AGENTS.md](./AGENTS.md) and [docs/ai/RECIPE.md](./docs/ai/RECIPE.md) for extension points.

Licensed under [MIT](./LICENSE).
