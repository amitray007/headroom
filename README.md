<div align="center">

<img src="apps/web/public/favicon.svg" width="72" height="72" alt="Headroom logo">

# Headroom

**Every AI plan you pay for, on one screen.**

Self-hosted dashboard for Claude, Codex, Cursor, Copilot, Grok, Antigravity and Vercel AI Gateway.<br>
Live limits, resets, credits and spend for every account, with credentials encrypted on your own server.

[![CI](https://github.com/amitray007/headroom/actions/workflows/ci.yml/badge.svg)](https://github.com/amitray007/headroom/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Sponsor](https://img.shields.io/badge/sponsor-GitHub%20Sponsors-EA4AAA?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/amitray007)

[Live demo](https://headroom.theblank.club/) · [Quick start](#quick-start) · [Providers](#supported-providers) · [Guide](docs/guide.md)

<img src="docs/assets/screenshots/detailed.png" alt="Headroom Detailed view: thirteen accounts across seven providers, sorted by how close each is to its limit, with usage bars and reset times" width="900">

<sub>Demo Mode: synthetic accounts on reserved <code>example</code> domains.</sub>

</div>

## Why Headroom

You pay for several AI plans, often more than one account each. Each one shows its limits somewhere else, in a different unit, with a different reset. You find out an account is spent when a request fails halfway through a task.

Headroom signs in to each account once, refreshes them in the background, and shows everything on one page: what is left, when it resets, which account to use next, and what it all costs. It runs on your own server, so your sign-in tokens never leave it. There is no hosted version.

| Overview | Timeline |
| :---: | :---: |
| <img src="docs/assets/screenshots/overview.png" alt="Overview: one panel per account with its limits, credits and resets" width="440"> | <img src="docs/assets/screenshots/timeline.png" alt="Timeline: limit windows and resets on a two-week calendar" width="440"> |
| **Analytics** | **Forecast** |
| <img src="docs/assets/screenshots/analytics.png" alt="Analytics: today against a usual day, and limits going to waste" width="440"> | <img src="docs/assets/screenshots/forecast.png" alt="Forecast: room left in each account over the next days, and which runs out before its reset" width="440"> |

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

Private means the endpoint the provider's own app or CLI calls. It can change without notice. Official means a published API.

## Quick start

> [!WARNING]
> Headroom reads private provider endpoints. A provider can restrict, suspend or ban an account for this kind of access. Use it at your own risk: the authors are not responsible for what happens to your accounts. Read the [Disclaimer](DISCLAIMER.md) first.

```sh
curl -fsSL https://headroom.theblank.club/install | sh
headroom --open              # serve on 127.0.0.1 and open the dashboard
headroom service install     # start at login
```

The script checks the download against the release checksums and puts `headroom` in `~/.local/bin`. Run it again, or run `headroom update`, to upgrade. It supports macOS and Linux on arm64 and x64.

Homebrew, Docker, package runners and the Mac app are in [Install](docs/operations/install.md).

## Learn more

- [Use Headroom](docs/guide.md): views, features, how it works, and connecting an AI agent.
- [Install](docs/operations/install.md) and [Configure](docs/operations/configuration.md): every install method, commands and environment variables.
- [Security and privacy](docs/security-and-privacy.md): how credentials are stored, and the anonymous usage stats you can turn off.
- [Contributing](CONTRIBUTING.md) and the [documentation index](docs/README.md).

## Support

Headroom is free, and there is no paid cloud version. If it saves you a surprise limit, you can [sponsor its development](https://github.com/sponsors/amitray007). Sponsorship pays for connector fixes when a provider changes its API, new providers, releases and documentation.

## License

[MIT](LICENSE). Headroom also contains work from other projects under their own licenses: see [Third-party notices](THIRD_PARTY_NOTICES.md) and [LICENSES/](LICENSES/README.md). See also the [Disclaimer](DISCLAIMER.md).

> [!NOTE]
> Headroom is an independent project, not affiliated with any provider listed above. Product names are trademarks of their owners.
>
> It is for personal self-hosted use. It reads your own accounts with your own credentials, and each provider's terms still apply. The authors and contributors are not responsible if a provider bans, suspends, blocks or restricts an account, or for any other result of using Headroom.
