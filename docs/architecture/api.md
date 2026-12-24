# HTTP API

**Status: implemented in `apps/server`. The web client in `apps/web` uses sessions; the app API uses tokens that read, and optionally change Refresh Every.**

Every route lives under `/api`. Instants are epoch milliseconds. All routes except `/api/auth/*`, `/api/setup`, `/healthz`, `/api/app/v1/*` and `/api/mcp` need a Better Auth session. Mutating routes also pass the cross-site guard. Error bodies are `{ "error": "<code>" }`.

## Routes

| Route | Purpose |
| --- | --- |
| `GET /api/overview` | Every account with its latest snapshot, run and action state in one call |
| `GET /api/history?days=7\|30\|90&tz=<minutes>` | Usage history for the Analytics view, see [History](#history) |
| `GET /api/connections` | Light list: state, label, name, staleness, latest run, metric count |
| `GET /api/connections/:id` | One connection with capabilities, snapshot and latest run |
| `PATCH /api/connections/:id` | Set or clear the owner-set display name |
| `POST /api/connections/:id/{refresh,pause,reconnect,actions}` | Owner-triggered operations; actions are gated, see below |
| `PUT /api/connections/:id/auto-reset`, `DELETE /api/connections/:id/auto-reset` | Set or clear the account's auto-reset rule, see [Automations](#automations) |
| `PUT /api/connections/:id/budgets/:metricKey`, `DELETE /api/connections/:id/budgets/:metricKey` | Set or clear the account's budget for one spend metric |
| `DELETE /api/connections/:id` | Disconnect and delete local data |
| `GET /api/providers`, `/api/attempts/...` | Connect flow, see [the connection lifecycle](connections.md) and [Providers](#providers) |
| `GET /api/settings`, `PATCH /api/settings` | Owner preferences |
| `PUT /api/order` | Owner-defined order of providers and of accounts within a provider |
| `GET /api/wallet` | The owner's Wallet entries: costs and top-ups, see [Wallet](#wallet) |
| `PUT /api/wallet/costs/:connectionId`, `DELETE /api/wallet/costs/:connectionId` | Set the cost of one connection, or clear it back to Not set |
| `POST /api/wallet/top-ups`, `PUT /api/wallet/top-ups/:id`, `DELETE /api/wallet/top-ups/:id` | Record a top-up, edit one, or remove one |
| `GET /api/exchange-rates`, `POST /api/exchange-rates/refresh` | The daily reference rates the Wallet converts with; the POST fetches them again now, at most once a minute, and touches no account |
| `GET /api/version` | The running version and a newer release, if any, see [Version](#version-and-usage) |
| `POST /api/usage/view`, `POST /api/usage/action`, `POST /api/usage/error`, `POST /api/feedback` | The page the web app opened, and the owner's feedback message, see [Version](#version-and-usage) |
| `GET /api/tokens`, `POST /api/tokens`, `DELETE /api/tokens/:id` | Session-only device token management, see [API tokens](#api-tokens) |
| `GET /api/app/v1/feed?tz=<minutes>` | Token-only account feed, notices and Wallet summary, see [App feed](#app-feed) |
| `GET /api/app/v1/whoami` | Token-only API version, server version, token name and scopes |
| `POST /api/mcp` | Token-only, any scope: read-only MCP server for AI agents, see [MCP](#mcp) |
| `GET /api/notices/read`, `PUT /api/notices/read` | Session-only: the ids of notices marked read, and marking ids read or unread, see [Notice read state](#notice-read-state) |
| `PUT /api/app/v1/notices/read` | Token-only, any scope: mark notices read or unread, see [Notice read state](#notice-read-state) |
| `PUT /api/app/v1/settings/refresh` | Token-only, `refresh` scope: set Refresh Every, see [API tokens](#api-tokens) |
| `/api/delivery/...` | Notification channels (Telegram, webhook), tests and Telegram chat discovery, see [Delivery](#delivery) |

## Notice read state

The server keeps one set of read notice ids for the owner. A notice id is the same in the dashboard and in the feed. The time zone and the time style change only the text, never the id.

`GET /api/notices/read` (session) returns `{ "ids": [string] }`, sorted. `PUT /api/notices/read` (session) takes `{ "ids": [string], "read": boolean }` and returns the whole set as `{ "ids": [string] }`. `read: true` marks the ids read and `read: false` marks them unread. One call can carry up to 500 ids, each 1 to 300 characters, so "Mark all read" is one call. Any other body is 400 `invalid_body`.

`PUT /api/app/v1/notices/read` (token) takes the same body and returns it unchanged: `{ "ids": [string], "read": boolean }`. Any valid token may call it, including a read-only one, because it changes only Headroom's own read marks and never a provider account. A write removes marks older than 90 days. The change shows in the next feed as `read` on each notice, and it changes the feed's `ETag`.

## API tokens

Settings, Devices lets the owner name, create and revoke a device token; Settings, Agents creates and revokes agent tokens. `POST /api/tokens` accepts only `{ name, refresh?, kind? }`, the name trimmed to 1-40 characters. `refresh: true` adds the `refresh` scope (D44). `kind` is `device` (the default) or `agent`, see [the data model](data-model.md#api-tokens). It returns `{ id, name, key, kind, mcpUrl }` once; `mcpUrl` is `HEADROOM_PUBLIC_URL` plus `/api/mcp`, or null without a public URL, and the dashboard then shows its own origin. `GET /api/tokens` returns `{ tokens, mcpUrl }`, where `mcpUrl` is the same address as in the create answer, so the Agents tab can show it before any token exists; each entry has `id`, `name`, `prefix`, `start`, `createdAt`, `lastUsedAt`, `expiresAt`, `scopes` and `kind`. The last two times can be null. It never returns the key or its hash. `DELETE /api/tokens/:id` returns `{ success: true }`, or 404 `not_found`. These routes require a session; mutations also pass the cross-site guard. Responses use `Cache-Control: no-store`.

The Better Auth API key plugin stores a hash, assigns `{ app: ["read"] }`, or `{ app: ["read", "refresh"] }` when the owner opted in, and has API key sessions disabled. Its HTTP management endpoints are blocked; only the Headroom routes above manage tokens. Tokens have no expiry by default. The plugin checks expiry, revocation and permission on each app request. Its per-key rate limit is off: its window resets only after a quiet minute, so steady polling would lock a valid token out. The address limit on failed guesses still applies.

`/api/app/v1/*` accepts only `Authorization: Bearer <token>`. A session cookie or `x-api-key` cannot authenticate it. GET and HEAD are allowed, except on `/api/app/v1/settings/refresh` and `/api/app/v1/notices/read`, which allow only PUT; other methods return 405 `method_not_allowed` with the matching `Allow`. Missing, invalid, expired, revoked or unscoped keys return 401 `invalid_token`. Ten failed attempts from one client address within a minute block further attempts with 429 `rate_limited` and `Retry-After`. This bounded, in-memory limit resets on server restart and uses the same trusted-proxy policy as sign-in. A token cannot authenticate any session route. A token can change two things. Read marks need no scope beyond `read` (see [Notice read state](#notice-read-state)). Refresh Every needs the `refresh` scope: `PUT /api/app/v1/settings/refresh` takes `{ refreshIntervalMinutes }`, one of the Refresh Every options, saves it and returns it. Any other key or value is 400 `invalid_body`. A valid token without the scope gets 403 `missing_permission`, which does not count as a failed attempt.

`GET /api/app/v1/whoami` returns `{ apiVersion: 1, serverVersion, tokenName, scopes }`, so a client knows whether it may change Refresh Every. Both app responses are validated against the Zod schemas in `packages/view-model/src/app-feed.ts`. Demo Mode hides the real token list and refuses token changes; the static demo returns an empty list with a null `mcpUrl` and the usual demo refusal.

## App feed

`GET /api/app/v1/feed?tz=<minutes>` needs a read token. A session cookie does not grant access. The offset has the same syntax and range as [History](#history): a whole number of minutes east of UTC, from -720 to 840, default 0. An invalid value returns 400 `invalid_tz` after authentication.

The strict `appFeedSchema` in `packages/view-model/src/app-feed.ts` defines the response. Instants are epoch milliseconds. Unknown values are null; a known zero stays zero.

| Field | Content |
| --- | --- |
| `apiVersion`, `serverVersion` | Literal `1` and the server version |
| `generatedAt` | When this representation was built. It stays fixed while its content is unchanged in the route's bounded, per-offset cache |
| `refreshIntervalMs`, `staleAfterMs` | Collection cadence and the age after which the app marks a reading stale |
| `dashboardUrl` | `HEADROOM_PUBLIC_URL`, or null; the app can fall back to its configured source URL |
| `providerOrder`, `accounts` | The same provider and account order as the overview |
| `summary.monthlyPlanTotal` | Wallet monthly price total as `{ minor, currency }`, or null when no cost is entered or a conversion rate is missing |
| `summary.extraSpend` | Spend totals as `{ unit, value }`, sorted by unit. Any unread spend makes that unit's total null |
| `summary.nextLimitBack` | The earliest future reset of an exhausted limit on a ready or partial account, as `{ accountId, metricKey, at }`, or null. Limits with `part: true` do not count |
| `notices` | Validated `notificationEventSchema` events from the delivery derivation, with exact time style, the request offset and Wallet expiry notices. Each adds `read`, true when the owner marked it read. Dashboard links use `dashboardUrl` when set |

Each account carries its internal `id`, provider, display name, plan, display identity, state, reconnect reason, interface, `lastSuccessAt` and `observedAt`. These timestamps let the app show age without changing the feed each second. `failing` is true after two or more failed refreshes in a row; it is optional, so a client treats its absence from an older server as unknown. An account carries no provider account id, workspace id, credential, raw response or run error text.

`limits` contains `key`, `label`, `window`, `windowKind`, `percentLeft`, `unlimited`, `notStarted`, `resetsAt`, `resetWords`, `runsOutAt`, `part` and `interface`. The shared panel and account helpers supply percent left and labels. `runsOutAt` projects a weekly limit at its recent burn rate from the reading time, with the pacing notice's gates but without its one-day lead: it is set whenever the limit runs out before it resets. It stays fixed between collections and is null when no qualifying pace exists or the limit lasts to the reset. The app labels it “if the pace holds”. Cursor Auto and API pools, Claude model-scoped weekly limits such as Weekly Fable, Codex `additional.*` limits and Grok product shares have `part: true`; clients lead with the total, as the dashboard does. A Grok share is a share of the weekly pool, so clients show what is used, never what is left, and no notice reads it as running low. Once a limit's `resetsAt` has passed with no newer reading, its `percentLeft` is null and `resetsAt` stays.

`charges` keeps each metric's unit and interface. Each entry has `key`, `label`, `kind` (`spend`, `balance` or `count`), `value`, `unit`, `cap` (`{ value, unit }` or null), `window`, `unlimited` and `availability`. Provider spending caps use the same mapping and scope rule as notices. An owner budget is a separate concept. `banked` is `{ count, unit, expiries, interface }` or null; its sorted expiries contain no credit ids. Unknown inventory counts stay null.

The Wallet total uses the owner's display currency and the server's stored exchange rates. With no selected currency, the server uses USD because the request has no browser locale. A free or included plan contributes a known zero. Unset account costs stay outside the total. A feed read does not collect from providers or fetch exchange rates.

The route sends `Cache-Control: no-store` and a strong `ETag`, the quoted SHA-256 hash of the exact JSON body. A matching `If-None-Match` returns 304 with the ETag and no body. A list of validators, weak validators and `*` are accepted for GET and HEAD. Content changes, including notice changes, produce a new body and validator. The route keeps up to eight offset representations in process memory; eviction or restart can produce a new `generatedAt`.

`mise run mac:contract` writes `apps/macos/Contract/openapi.json` from the feed and whoami Zod schemas with `z.toJSONSchema()`. The OpenAPI 3.1 document has sorted keys and stable formatting. `mise run check` runs its `--check` mode and fails if the committed file differs. It builds no Swift code.

## MCP

`POST /api/mcp` is a Model Context Protocol server for AI agents ([ADR 0006](../decisions/0006-mcp-server.md)). It takes any app token in `Authorization: Bearer`, through the same guard as the [App feed](#app-feed) but with its own failed-attempt window, so an agent retrying a revoked token cannot lock the Mac app out. A session cookie does not authenticate it, and no tool uses the `refresh` scope. A 401 carries `WWW-Authenticate: Bearer`; Headroom offers no OAuth, so `/.well-known/*` answers 404. Only POST is allowed; other methods return 405 with `Allow: POST`. Responses carry `Cache-Control: no-store`. The official SDK's `createMcpHandler` serves the 2026-07-28 revision and answers 2025-era clients statelessly, so there is no MCP session. A 2026-07-28 tool call answers in one JSON body; the 2025-era fallback answers each request as a short SSE stream. The SDK keeps a stream open only for a `subscriptions/listen` request, and nothing publishes to it.

Settings, Agents shows the setup for Claude Code, Codex and Cursor, and the address and header for any other client. Its Create Token button makes a read-only token named after the client; the snippet shows the token once, in that tab only.

Two tools, both annotated read-only and idempotent, answer in short plain text with relative times:

| Tool | Input | Answer |
| --- | --- | --- |
| `status` | `provider` (optional) | Each account's limits now: each limit named with its window, percent left (percent used for a Grok product share), reset, the pace projection from the feed's `runsOutAt`, charges with caps, banked resets, the monthly plan total and the next limit to come back |
| `history` | `days` 7, 30 or 90 (default 30), `provider` (optional) | Each account's main limit from stored readings: windows, average and highest peak, times at the limit and hours locked, early resets, the Plan fit verdict and the estimated unused plan cost |

Neither tool collects from a provider or changes state. An account on a private interface carries `private API` in its header, and a private metric on an official account carries `(private)`. A limit whose reset time has passed reads `unknown, reset due, not read since`. An account whose latest refresh failed says `refresh failing`. It also says how long ago it was last read, as does one older than twice its refresh interval. `history` leaves out paused and disconnected accounts, as Plan fit does, and says so when no active account has a percentage limit. It always reads the 90 days the reader keeps, so a window that ends inside a shorter span still counts, and judges only windows that end inside `days`. It uses the Analytics model in `@headroom/view-model/analytics` and the [History](#history) reader in the time zone the dashboard asked for last, so it reuses the dashboard's fold. No answer carries an internal id, provider account id, credential or raw response.

Add it to Claude Code with `claude mcp add --transport http headroom https://<host>/api/mcp --header "Authorization: Bearer <token>"`; other clients take the same URL and header.

## History

`GET /api/history?days=7|30|90` (default 90; any other value returns 400 `invalid_days`). `tz` is the owner's offset in whole minutes east of UTC, from -720 to 840 (default 0; the browser sends `-new Date().getTimezoneOffset()`); anything else returns 400 `invalid_tz`. It returns `{ from, to, bucketMs, retentionDays, connections }`, validated and decoded by `historyWireSchema` in `packages/view-model/src/history.ts`, which turns it into a `History`. `from` is now minus `days`, `to` is now, `bucketMs` is one hour, hours start on local boundaries (a bucket starts at `floor((t + tz*60000) / bucketMs) * bucketMs - tz*60000`), and `retentionDays` is the `historyRetentionDays` setting. It lists the same accounts as the overview, in the same order. Each has:

- `coverage`: `{ firstAt, lastAt, readings }` for its snapshots in range. It is null and 0 when there is none. History starts when the account is connected and is bounded by retention, so a long range can stay partly empty.
- `series`: one per `(providerMetricKey, scope)` of `quota_percentage` metrics with a number and availability `available`, sorted by key and scope. The points are the highest used percent of each hour that has a reading, oldest first. On the wire they are `start` (the first point's hour), `steps` (buckets since the point before; the first is 0) and `values`, two arrays of the same length; `encodeHistory` writes this form and `historyWireSchema` reads it back to `points: [hour start, percent][]`. It is about half the size of the tuples. `windows` are the limit windows seen, oldest first: `{ start, end }` from `window_start` and `window_end`, or `start: null` and `end: resets_at`. Ends within 10 minutes of the end that opened a group count as one window (a fixed anchor, so a drifting end cannot chain), and the group keeps its latest reading's start and end.
- `failures`: sync runs in range whose outcome is neither `succeeded` nor `partial`, as `{ at, outcome }`, oldest first. Each is a gap, never a zero.
- `events`: every account event in range, oldest first, with no per-account cap.

A scan over `snapshots` joined to `metrics` (using the `snapshots(connection_id, observed_at)` and `metrics(snapshot_id)` indexes) feeds the hourly maxima and the windows, which are folded in memory. The route keeps that fold (`createHistoryReader` in `packages/core/src/history.ts`), one per time zone offset, up to four. The first request for an offset scans the range. Later requests scan only the snapshots inserted since, by SQLite rowid, so a late insert or a provider-cached reading with an old observation time is still found; a snapshot observed after the range end is left for a later request. Folding a reading twice changes nothing, since an hour keeps its highest value and a window its latest reading. Each account's first hour in the range is read again from the database in one statement, and nothing before the account's first stored reading in the range is shown, so the result equals a fresh read after the range moves and after the retention prune. A new or removed account, or a newest rowid below the one folded, scans in full. Coverage and failures are two small queries. No new index is needed. SQLite is synchronous, so a request blocks the process while it reads: on 13 accounts with 90 days of 15-minute readings, the first scan takes about half a second and a request after a sync about 40 ms.

The route keeps the last eight serialized bodies in process memory. The key is `days`, `tz`, the retention setting, the current hour, the account ids, and the newest snapshot `observed_at`, sync run `started_at` and account event `occurred_at` for those accounts (indexed `MAX` lookups). The same key returns the same body, with the same `from` and `to`. Each cached body is kept only gzipped; a client that accepts gzip gets those bytes, and others get them unzipped as plain JSON.

## Overview

`GET /api/overview` returns `{ connections, providerOrder, refreshIntervalMs, staleAfterMs }`. `providerOrder` lists every provider in the owner's effective order. Connections follow it, then the owner's account position (unpositioned last), then creation time. `GET /api/connections` uses the same order. Each entry holds:

- `id`, `provider`, `scope`, `state`, `reconnectReason`, `interface`, `authMethod`, `createdAt`, `lastSuccessAt`, `stale`.
- `name`: the owner-set display name, or null.
- `identity` and `plan`: the stored label split by `splitLabel` in `packages/core/src/label.ts`. The identity is the text before a trailing ` (<plan>)`. It is null when empty or when it equals the generic fallback label of the provider (for example `Codex`). The plan is null when absent or when it only repeats the product name, as in the Copilot label `<login> (Copilot)`.
- `latestRun`: `{ startedAt, finishedAt, outcome, error, failureStreak }` or null. `outcome` is null while a run is in flight. `failureStreak` counts the most recent finished runs, newest first, that failed in a row (0 to 5; a run in flight is ignored).
- `slowedIntervalMs`: the account's refresh interval when slow-downs raised it above `refreshIntervalMs`, or null ([ADR 0008](../decisions/0008-refresh-auto-calibration.md)). The card shows it as a quiet "Every 30 min" pill.
- `snapshot`: `{ observedAt, metrics, resetCredits }` or null. Metrics and reset credits have the same fields as in the detail route.
- `actions`: `{ enabled, supported }`, where `enabled` is the effective gate.
- `events`: the account's events from the last 7 days, newest first, at most 20. Each is `{ id, connectionId, occurredAt, metricKey, detail }` and `detail` is one of the `accountEventDetailSchema` shapes (`reset_granted`, `early_reset`, `top_up_detected`, `auto_reset`). They carry numbers and ids only. One query reads the events of every account.
- `pace`: the recent burn rate of each percent limit, as `{ metricKey, ratePerHour, from, to }`: percentage points used per hour over the readings from `from` to `to`. A limit with no entry has an unknown pace, never zero. The server measures it from the last 24 hours of stored readings and keeps it until the account gets a new reading. See [Pacing](notifications.md#pacing).
- `automation`: `{ autoReset, budgets }`. `autoReset` is the owner's rule `{ enabled, window, thresholdPercent, minHoursLeft, beforeExpiry, beforeExpiryMinutes }` or null. Null means the default rule (`defaultAutoResetRule`): the limit trigger off, use-before-expiry on at 2 minutes. `budgets` lists `{ metricKey, amount, unit }`, one per spend metric the owner set a budget for.

The response carries no provider account id or workspace id. The detail route is built field by field for the same reason.

## Providers

`GET /api/providers` returns `{ providers }`. Each entry is `{ provider, version, interface, methods, availability }`. `availability` has one `{ method, available, reason, cli }` per method: `reason` is `cli_not_installed` or null, and `cli` names the program a `cli_login` method needs, else null. Clients that predate the field treat every method as usable. See [Method availability](connections.md#method-availability).

`POST /api/attempts` and the reconnect route answer `409 { error: "method_unavailable", method, reason, cli }` when the method cannot start on this host, for example `The codex CLI is not installed on the server`. No attempt is created.

## Setup

`GET /api/setup` returns `{ ownerExists, minimumPasswordLength, minimumUsernameLength, expectedAddress }`. The sign-in page adds `?origin=` with its own origin. When that origin is not trusted, `expectedAddress` is Headroom's public address; otherwise it is null.

## Display name

`PATCH /api/connections/:id` takes `{ "name": string | null }`. The server trims the text. An empty string or null clears the name. More than 40 characters after trimming is `400 invalid_body`. An unknown id is `404`. The response is `{ "name": string | null }`.

## Settings

`GET /api/settings` returns `{ settings }`. `PATCH /api/settings` takes only the keys to change, validates them against `settingsPatchSchema`, merges them into the saved settings and returns the same shape. `providers` and `notifications.kinds` merge entry by entry; `notifications.mutedProviders` is replaced whole. An unknown key or a bad value is `400 invalid_body`.

| Key | Values | Default |
| --- | --- | --- |
| `limitsView` | `used`, `left` | `used` |
| `lowThresholdPercent` | 30, 20, 15 (percent left below which a limit reads "running low") | 30 |
| `refreshIntervalMinutes` | 2, 5, 10, 15, 30 | the option nearest to `HEADROOM_REFRESH_INTERVAL_SECONDS` |
| `timeStyle` | `countdown`, `exact` | `countdown` |
| `clock` | `24h`, `12h` | `24h` |
| `density` | `comfortable`, `compact` | `comfortable` |
| `analyticsView` | `current`, `legacy` (the Rhythm, Forecast and Plan fit reports, D54) | `current` |
| `detailedOrder` | `urgency`, `provider`, `custom` (how the Detailed view sorts by default; provider and custom orders come from the saved display order, `PUT /api/order`, not from settings) | `urgency` |
| `keepInactiveLast` | boolean (the Detailed view keeps paused and disconnected accounts at the bottom) | true |
| `historyRetentionDays` | 30, 90, 180, 365 (how long snapshots and sync runs are kept; the newest of each per connection is always kept) | 90 |
| `accountActions` | boolean | false |
| `usageStats` | boolean (send the anonymous usage pings; `HEADROOM_TELEMETRY=false` overrides it, see [ADR 0007](../decisions/0007-usage-stats.md)) | true |
| `providers` | An object keyed by provider name; each value is `{ "hideZeroBalance": boolean }` (leave every balance figure of the provider out of its panels while it is exactly 0; spend figures stay). Only Claude offers it so far, covering Usage Credits and Cloud Credits; the Settings Providers tab shows the switch only for providers it applies to | `{}` |
| `notifications` | An object, see below | see below |
| `walletCurrency` | One of the Wallet currencies, or null (follow the browser's locale) | null |

`notifications` keys: `includeSessions` is boolean and defaults true. `kinds` is an object with one boolean per notification kind (see the Kinds table in Notifications), all default true; a stored document with the older group switches is migrated into it. `resetLeadDays` is 1, 3 or 7 and defaults to 3 (how many days before a banked reset, or Claude usage credits, expire the notice appears). `mutedProviders` is a list of provider names and defaults to empty; it silences every notice for those providers except a broken sign-in. An invalid or missing key takes its default. See [Notifications](notifications.md).

`PUT /api/order` takes `{ providers, accounts }`: `providers` is a list of provider names and `accounts` maps a provider to a list of connection ids. It needs a session and returns `400 invalid_body` for a duplicate or unknown provider, or a connection id that is duplicated, unknown or on another provider. Partial input is allowed: providers not listed follow the listed ones in default order, and connections not listed follow the listed ones within their provider. All writes happen in one transaction, so a rejected request changes nothing. The response is the full effective order, `{ providers, accounts }`, with `accounts` holding every provider that has connections. A new connection has no position and lands last in its provider; reconnect and disconnect leave the other positions alone.

The scheduler reads `refreshIntervalMinutes` on every tick, so a change applies without a restart. It is the shortest interval: an account that a provider slowed down refreshes less often ([ADR 0008](../decisions/0008-refresh-auto-calibration.md)). The overview reports the owner's setting as `refreshIntervalMs`. It reads `historyRetentionDays` each time it prunes, so that change needs no restart either (D29).

## Version and usage

`GET /api/version` needs a session and returns `{ version, update }`. `update` is `{ version, notesUrl }` when GitHub's latest release is newer than the running server, otherwise null. The server asks GitHub at most once a day and keeps the last answer when a check fails ([ADR 0007](../decisions/0007-usage-stats.md)).

`POST /api/usage/view` takes `{ view }`, one of `overview`, `detailed`, `compare`, `timeline`, `wallet`, `analytics` or `connect`, and answers `204`; the usage stats report it in the next hourly event. `POST /api/usage/action` takes `{ action }`, currently only `update_opened`, and answers `204`. `POST /api/usage/error` takes `{ type, where, stack }`: `where` is `render`, `window` or `promise`, and the stack is at most 16,000 characters. The server keeps the error class and cleaned frames, never the message, and answers `204`. `POST /api/feedback` takes `{ message }`, 1 to 2,000 characters after trimming, and answers `204` once PostHog accepted it, `400 invalid_body`, `429 feedback_too_soon` within 30 seconds of the last message, or `503` with `feedback_unavailable` (the build has no project key) or `feedback_failed`. Both need a session.

## Wallet

Every Wallet route needs a session; the mutating ones also pass the cross-site guard. Each one returns the whole Wallet, `{ costs, topUps }`. `costs` maps a connection id to its cost; a connection missing from it is Not set. `topUps` lists every top-up, newest date first.

- A cost is `{ kind: "paid", price, cycle, renewsOn }`, `{ kind: "free" }` or `{ kind: "included", includedWith }`. `price` is `{ minor, currency }` with a positive integer `minor`. `cycle` is `monthly` or `annual`. `renewsOn` is a `YYYY-MM-DD` day or null. `includedWith` is 1 to 80 characters.
- A top-up is `{ id, connectionId, date, kind, price, credits, note, source, expiresOn, expiryAlertDays }`. A `paid` top-up needs `price`, except a `detected` one, which may stay unpriced; a `free` one has `price: null`. `credits` is a positive number or null. `note` is at most 200 characters or null. `source` is `owner` or `detected`; the server sets it and a client cannot. `expiresOn` is a `YYYY-MM-DD` day or null, `expiryAlertDays` is 7, 14, 30 or null and needs `expiresOn`. The server assigns `id`.

`PUT /api/wallet/costs/:connectionId` and `POST /api/wallet/top-ups` return `400 invalid_body` for a value outside these rules and `404 unknown_connection` for a connection that does not exist. `POST /api/wallet/top-ups` always records an owner entry.

`PUT /api/wallet/top-ups/:id` takes `{ date, kind, price, credits, note, expiresOn, expiryAlertDays }` and replaces those fields; the account and the source stay. It answers with the whole Wallet. `400 invalid_body` covers a value outside the rules, including an owner entry that is `paid` without a price or `free` with one. An unknown id is `404 unknown_top_up`. The two `DELETE` routes succeed when the entry is already gone. The display currency is the `walletCurrency` setting. Demo Mode never calls these routes: its Wallet lives in the browser's memory.

## Automations

Both routes need a session and the cross-site guard. The rules and the ADR behind them are in [ADR 0003](../decisions/0003-owner-automations.md).

`PUT /api/connections/:id/auto-reset` takes `{ enabled, window, thresholdPercent, minHoursLeft, beforeExpiry, beforeExpiryMinutes }`: `window` is `weekly`, `session` or `either`, `thresholdPercent` is 90, 95 or 100, `minHoursLeft` is 1, 3, 6, 12, 24 or 48, `beforeExpiryMinutes` is 2, 5 or 10. It answers `{ autoReset }`. `DELETE` answers `{ autoReset: null }`, which brings back the default rule. Errors: `400 invalid_body`, `404 unknown_connection`, and `409 unsupported_action` when the provider's connector cannot consume a reset credit. A saved rule does nothing while "Allow Account Actions" is off.

`PUT /api/connections/:id/budgets/:metricKey` takes `{ amount }`, a positive number up to 1,000,000,000. The unit is not in the request: the server copies it from that metric in the latest snapshot. It answers `{ budgets }`, every budget of that account. `DELETE` clears one budget and answers the same shape. Errors: `400 invalid_body`, `404 unknown_connection`, and `409 not_a_spend_metric` when the latest snapshot has no metric of kind `spend` with that key, or its unit is not a notification amount unit.

## Account actions gate

Account actions are off by default and run only after the owner switches on "Allow Account Actions" in Settings (`accountActions`) and confirms each action. With the setting off, the action route answers `403 actions_disabled`. The confirm literal, connection state and usable-credit checks still apply. An owner-configured auto-reset rule goes through the same service with `origin: automation` and needs the same setting. See [the data model](data-model.md#actions).

## Delivery

Server-side notification channels; behavior in [notifications](notifications.md#delivery). All routes need a session, and writes pass the cross-site guard. No response carries a bot token, chat id, webhook URL or signing secret, except the webhook secret returned once by create (when the client did not supply one) and rotate. Errors are `{ "error": "<code>" }`, `invalid_body` (400) for a body that fails validation and `not_found` (404) for an unknown channel.

A webhook `secret` is `whsec_` plus base64 of at least 24 bytes (`^whsec_[A-Za-z0-9+/]{32,}={0,2}$`).

`ChannelView`:

```json
{
  "id": "…",
  "type": "telegram",
  "enabled": true,
  "includeIdentity": false,
  "label": "@my_bot · Ops",
  "createdAt": 1790000000000,
  "lastDelivery": { "status": "delivered", "at": 1790000000000, "failure": null }
}
```

`label` is a display summary: `@botusername` and the chat title when known for Telegram, the URL host only for a webhook. `lastDelivery` is the latest attempt on the channel or null. `status` is `notification.delivery.status`, `failure` is `notification.delivery.failure` or null.

| Route | Body | Response |
| --- | --- | --- |
| `GET /api/delivery/channels` | | `{ channels: ChannelView[] }` |
| `POST /api/delivery/channels` | `{ type: "telegram", botToken, chatId, chatTitle?, includeIdentity? }` or `{ type: "webhook", url, secret?, includeIdentity? }` | `201 { channel }`; a webhook without a client `secret` adds a generated `secret`, shown once. With a client `secret`, the response has none |
| `PATCH /api/delivery/channels/:id` | Any of `enabled`, `includeIdentity`, and for Telegram `botToken`, `chatId`, `chatTitle`, for a webhook `url`, `secret` | `{ channel }`. Telegram `chatId` and `chatTitle` change without a token |
| `DELETE /api/delivery/channels/:id` | | `204`, deletes the channel and its delivery records |
| `POST /api/delivery/channels/:id/test` | | `{ ok: true }`, or `502 { error: <failure class> }`. Not recorded as a delivery |
| `POST /api/delivery/channels/:id/secret` | | `{ secret }`; webhook only (`400 unsupported_channel` otherwise). The old secret stops working |
| `POST /api/delivery/telegram/bot` | `{ botToken }` | `{ bot: { username, name } }`. A rejected token is `400 telegram_token_rejected`, another failure `502 { error: <failure class> }` |
| `POST /api/delivery/verify` | `{ type: "telegram", botToken, chatId }`, `{ type: "telegram", channelId, chatId }` or `{ type: "webhook", url, secret }` | `{ ok: true }`, or `502 { error: <failure class> }`. Sends a test and saves nothing. `404` for an unknown `channelId`, `400 unsupported_channel` for a webhook channel |
| `POST /api/delivery/telegram/chats` | `{ botToken }` or `{ channelId }` | `{ bot: { username }, chats: [{ id, title, type }] }` |

Validation: a Telegram `botToken` matches `^\d{5,}:[A-Za-z0-9_-]{30,}$`, a `chatId` is a number or `@name`, `chatTitle` is at most 128 characters, a webhook `url` is `http:` or `https:` without credentials. Creating a channel, changing its token and discovering chats call Telegram `getMe`. A token Telegram refuses is `400 telegram_token_rejected`. A timeout, network error, rate limit or Telegram server error is `502` with the failure class. Chat discovery shows chats that wrote to the bot in the last 24 hours.
