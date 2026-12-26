# Use Headroom

What Headroom shows, how it collects it, and how to connect an agent. To install it, see [Install](operations/install.md).

## Views

- **Overview:** one panel per account, grouped by provider, with every limit, credit balance and reset.
- **Detailed:** every account in one list, closest to its limit first.
- **Compare:** the accounts of one provider ranked by room left, with the one to use next.
- **Timeline:** limit windows on a two-week calendar.
- **Wallet:** subscriptions, usage spend and top-ups in one currency, with upcoming renewals.
- **Analytics:** today against a usual day, what will go to waste, and how each limit ends if the pace holds.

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

## Providers

The [README](../README.md#supported-providers) lists the providers and what each one shows.

- **Private:** the endpoint the provider's own app or CLI calls. It can change without notice.
- **Official:** a published API.
- **Enable providers** with `HEADROOM_ENABLED_PROVIDERS`. The default is all seven.
- **Evidence:** the [provider dossiers](providers/README.md) record what is validated.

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

## Connect an AI agent

Headroom has a read-only MCP server, so an agent such as Claude Code, Codex or Cursor can ask about your allowances. Open Settings, then Agents, pick your client, press Create Token and copy the setup. The token is shown once. Revoke it under Connected Agents on the same tab. See [MCP](architecture/api.md#mcp).
