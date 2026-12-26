<div align="center">

<img src="apps/web/public/favicon.svg" width="72" height="72" alt="Headroom logo">

# Headroom

**Every AI plan you pay for, on one screen.**

Self-hosted dashboard for Claude, Codex, Cursor, Copilot, Grok, Antigravity and Vercel AI Gateway.<br>
Live limits, resets, credits and spend for every account, with credentials encrypted on your own server.

[![CI](https://github.com/amitray007/headroom/actions/workflows/ci.yml/badge.svg)](https://github.com/amitray007/headroom/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Sponsor](https://img.shields.io/badge/sponsor-GitHub%20Sponsors-EA4AAA?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/amitray007)

[Live demo](https://headroom.theblank.club/) · [Quick start](#quick-start) · [Providers](#supported-providers) · [How it works](#how-it-works) · [Docs](docs/README.md)

<img src="docs/assets/headroom-detailed.png" alt="Headroom Detailed view: thirteen accounts across seven providers, sorted by how close each is to its limit, with usage bars and reset times" width="900">

<sub>Demo Mode: synthetic accounts on reserved <code>example</code> domains.</sub>

</div>

## Why Headroom

You pay for several AI plans, often more than one account each. Each one shows its limits somewhere else, in a different unit, with a different reset. You find out an account is spent when a request fails halfway through a task.

Headroom signs in to each account once, refreshes them in the background, and shows everything on one page: what is left, when it resets, which account to use next, and what it all costs.

## Why there is no cloud version

Headroom holds the sign-in tokens for every AI account you connect. A hosted copy would put everyone's tokens on one server that someone else runs, which defeats the purpose. Run it on a server you control, and your tokens stay there. There is no hosted Headroom, and none is planned.

## Features

- **Every limit in one place.** 5-hour sessions, weekly pools, per-model limits, credit balances, banked resets and on-demand spend, side by side.
- **Know which account to use next.** Compare ranks accounts of a provider by the room they have left and names the one to use.
- **See resets coming.** Timeline lays every window on a calendar, so you know when headroom comes back.
- **See how you use your limits.** Analytics compares today with your usual day, shows what will go to waste, and forecasts the room left in each account, from the readings Headroom stores.
- **Track what you pay.** Wallet totals subscriptions, usage spend and top-ups in one currency, with upcoming renewals.
- **Get warned in time.** In-app notices, Telegram and signed webhooks for limits running low or on pace to run out before they reset, new and expiring resets, early resets, your own spend budgets and broken sign-ins.
- **Automations you switch on.** Use a banked Codex reset when a limit runs out, and record credit top-ups in the Wallet as soon as a balance rises.
- **Many accounts per provider.** Personal, work and side-project accounts stay separate, each with its own credentials.
- **Private by design.** One owner, passkeys, encrypted credentials, and a Privacy Mode that blurs emails on screen.
- **Works on your phone.** Every view is built for small screens.

## Supported providers

| Provider | Sign-in | What you see | Interface |
| --- | --- | --- | --- |
| Claude | Claude Code sign-in, or import `.credentials.json` | Session and weekly limits, per-model limits, extra-usage spend, reset grants | Private |
| Codex | Codex CLI device sign-in, or import `auth.json` | 5-hour and weekly limits, credits, banked reset credits | Private |
| Cursor | Browser approval | Included usage, Auto and API pools, Grok Bot, on-demand spend | Private |
| Copilot | GitHub device code, or import a `gh` token | AI credits, credits used, extra usage, chat and completions | Private |
| Grok | Grok CLI device sign-in, or import `auth.json` | Weekly pool, chat and code share, on-demand cap, prepaid balance | Private |
| Antigravity | Google sign-in, then paste the redirect | Gemini and Claude/GPT quota pools | Private |
| Vercel AI Gateway | API key | Credit balance, credits used, spend | Official |

- **Private:** the endpoint the provider's own app or CLI calls. It can change without notice.
- **Official:** a published API.
- **Enable providers** with `HEADROOM_ENABLED_PROVIDERS`. The default is all seven.
- **Evidence:** the [provider dossiers](docs/providers/README.md) record what is validated.

## How it works

```mermaid
flowchart LR
  you([You]) -->|browser or phone| web[Web app]
  web -->|session-checked API| server[Headroom server]
  server --> db[(SQLite<br/>credentials sealed<br/>with AES-256-GCM)]
  server --> sched[Scheduler]
  sched --> conn[Connectors]
  conn -->|direct HTTPS| prov[Provider APIs]
  cli[Official CLI] -.->|once, at sign-in| server
  server -->|alerts| out[Telegram / webhooks]
```

- Sign in once. Where a provider needs it, its official CLI runs one time on the server to sign in. Headroom seals the result with a master key kept outside the database.
- Refresh in the background. The scheduler collects each account over direct HTTPS on your interval, refreshes tokens before they expire, and keeps 90 days of history by default.
- Read only by default. Monitoring never sends a model request, redeems a reset or buys credits. Using a banked Codex reset needs "Allow Account Actions" and either a press-and-hold or an auto-reset rule you set.
- Unknown is not zero. A figure a provider does not report shows as unknown, never as 0.

## Quick start

> [!WARNING]
> Headroom reads private provider endpoints. A provider can restrict, suspend or ban an account for this kind of access. Use it at your own risk: the authors are not responsible for what happens to your accounts. Read the [Disclaimer](DISCLAIMER.md) first.

Every way to install, update and remove Headroom is in [Install](docs/operations/install.md).

### Installer

```sh
curl -fsSL https://headroom.theblank.club/install | sh
headroom --open              # serve on 127.0.0.1 and open the dashboard
headroom service install     # start at login
```

The script checks the download against the release checksums and puts `headroom` in `~/.local/bin`. Run it again, or run `headroom update`, to upgrade. It supports macOS and Linux on arm64 and x64.

### Homebrew

```sh
brew tap amitray007/headroom https://github.com/amitray007/headroom
brew install amitray007/headroom/headroom
brew services start headroom
```

### Package runners

```sh
npx headroomhq      # or bunx headroomhq, uvx headroomhq, pipx run headroomhq
```

### Docker

```sh
docker run -d --name headroom -p 8080:8080 \
  -v headroom-data:/var/lib/headroom/data -v headroom-secrets:/etc/headroom \
  ghcr.io/amitray007/headroom:latest
```

Open <http://localhost:8080> and create the owner account. Back up both volumes together: without the key, Headroom does not start on that database, and you begin again with an empty one. A compose file is [deploy/compose.simple.yaml](deploy/compose.simple.yaml). To reach Headroom from other devices, put an HTTPS reverse proxy in front and set `HEADROOM_PUBLIC_URL` to its address. Image tags are in [Releases](docs/operations/releases.md).

### More ways to run it

- [Install](docs/operations/install.md): the `headroom` commands, where data lives, start at login, updates and uninstall.
- [Self-hosting on a tailnet](docs/operations/tailscale.md): Docker behind Tailscale, with Dokploy.
- [Deployment and credential storage](docs/architecture/deployment.md): every environment variable.

## Connect an AI agent

Headroom has a read-only MCP server, so an agent such as Claude Code, Codex or Cursor can ask about your allowances. Open Settings, then Agents, pick your client, press Create Token and copy the setup. The token is shown once. Revoke it under Connected Agents on the same tab. See [MCP](docs/architecture/api.md#mcp).

## Security

- Credentials are sealed per account with AES-256-GCM. The master key never enters the database.
- One owner account, with username and password or passkeys. Sign-up closes after the first account.
- Provider requests time out, and a redirect to another host never carries your tokens.
- Provider errors are mapped to fixed messages, so raw responses never reach logs or the browser.
- Demo Mode swaps in synthetic data for screenshots, and Privacy Mode blurs identities on screen.

Report a vulnerability privately as described in [SECURITY.md](SECURITY.md).

## Usage stats

Headroom sends anonymous usage stats so the maintainer knows how many installs run, which connectors people use and which ones fail. The server sends them, never your browser or the Mac app. Each event carries a random install ID and:

- once a day: the Headroom version, OS and install method; how many accounts you linked per provider; how many sign-ins and refreshes finished per provider and result; which features you use (counts and on/off only); how account actions and notification sends turned out; error class names and counts; the plan tier of each account (such as Pro) and your display settings; the newest release it has seen; and the Mac app versions that read the feed
- at most once an hour, only if you opened Headroom: the version, where you opened it (web, Mac app or MCP), which dashboard pages, whether you opened the release notes from the update notice, and which MCP tools agents called

When something fails, it sends the error type and where in Headroom's code it happened, never the error message. It never sends account emails or IDs, credentials, balances, limits, usage figures, error text or host names, and the IP address is discarded. Turn it off with Share Usage Stats on the Privacy tab of Settings, or set `HEADROOM_TELEMETRY=false`. [ADR 0007](docs/decisions/0007-usage-stats.md) lists every field.

Send Feedback, in Settings and the avatar menu, sends your message and the version to the maintainer. It asks for no email.

The installer sends one anonymous count with your OS, CPU and the version you asked for; set `HEADROOM_TELEMETRY=false` before running it to skip that.

## Development

Requires [mise](https://mise.jdx.dev), which installs the pinned Bun.

```sh
mise install && mise run install
mise run start                # build the web app and the binary, then serve on :4323
mise run dev                  # API server with reload on :4323
mise exec -- bun run web:dev   # Vite on :5173, proxying /api to :4323
mise run check                # docs, format, lint, typecheck, knip and tests
```

```text
apps/server            Hono API, scheduler, notifications
apps/web               React 19 app
packages/core          Enumerations, stores, crypto, connector contract
packages/view-model    Presenters shared by every view, Demo Mode data
packages/connectors/*  One direct-HTTP client per provider
docs/                  Product, architecture, provider research, decisions
```

Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [documentation index](docs/README.md).

## Support

Headroom is free, and there is no paid cloud version. If it saves you a surprise limit, you can [sponsor its development](https://github.com/sponsors/amitray007). Sponsorship pays for connector fixes when a provider changes its API, new providers, releases and documentation.

## License

[MIT](LICENSE). Headroom also contains work from other projects under their own licenses: see [Third-party notices](THIRD_PARTY_NOTICES.md) and [LICENSES/](LICENSES/README.md). See also the [Disclaimer](DISCLAIMER.md).

> [!NOTE]
> Headroom is an independent project, not affiliated with any provider listed above. Product names are trademarks of their owners.
>
> It is for personal self-hosted use. It reads your own accounts with your own credentials, and each provider's terms still apply. The authors and contributors are not responsible if a provider bans, suspends, blocks or restricts an account, or for any other result of using Headroom.
