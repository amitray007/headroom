# ADR 0008: Refresh auto-calibration

Status: accepted on 2026-12-20 by the owner.

## Context

Every account refreshed on the owner's one interval, "Refresh Every" (2, 5, 10, 15 or 30 minutes). A provider can answer a refresh with a slow-down (HTTP 429, run outcome `rate_limited`). The scheduler then waited for that answer's `Retry-After`, up to an hour, and went back to the owner's interval. An account that the provider limits more tightly than others was slowed down again on every cycle. Each slow-down can cost the account up to an hour without a reading.

Limits differ per provider and per account, and the providers do not document them. The owner asked Headroom to learn the right interval for each account from the slow-downs it gets.

## Decision

Each account gets its own calibrated interval. The scheduler computes it from the account's `sync_runs` of the last 7 days, oldest first. The rules back off fast and speed up slowly, the idea behind TCP congestion control.

1. Start at the owner's interval. It is the floor: calibration only ever makes an account refresh less often.
2. A run with outcome `rate_limited` doubles the interval.
3. The run's spacing since the previous run is recorded as a slowed-down spacing, at most the interval. A slow-down after downtime or a `Retry-After` wait says nothing about long gaps, so it must not hold the account at long intervals. The widest one in the lookback is kept.
4. Six `succeeded` or `partial` runs in a row take 15 percent off the interval, but never below 1.25 times the widest slowed-down spacing. That margin stops the sawtooth of probing back down to a spacing that already failed.
5. The interval never goes above an hour, unless the owner's interval is longer.
6. Other outcomes (`provider_unavailable`, `authentication_failed`, `invalid_response`, `interrupted`) and open runs change nothing.
7. `Retry-After` still wins. A run with `retry_after` is due only when that time has passed.

Runs older than 7 days are not read. A slow-down is therefore forgotten after a week, and the account then tries shorter intervals again. If the limit still holds, the next slow-down puts it back. At worst that is about one slow-down per account per week, instead of one per cycle.

A manual Refresh writes a run like a scheduled one, so a slow-down after a manual refresh also backs the account off. The provider counts every request, whoever started it.

Both the owner's interval and the history are read on every computation, so the result survives a restart and a settings change applies at the next tick. The scheduler keeps the result in memory until the account's newest run or the owner's interval changes, and for at most an hour.

## Consequences

- No new table or setting. The rules are a pure function, `calibratedIntervalMs` in `apps/server/src/refresh-calibration.ts`, tested with hand-built run histories.
- Lowering "Refresh Every" lowers the floor only. An account with recent slow-downs keeps its longer interval until its history allows a shorter one.
- The provider's limit can be shared with the owner's own tools on the same account, for example Claude Code. Those requests can cause a slow-down that Headroom did not cause. Calibration still backs off, because the shared limit is what counts.
- A `partial` run counts as a success, even when the part that failed was slowed down. A partial run does not store why its parts failed, so calibration cannot see it. Storing that is a separate change.
- The overview reports `slowedIntervalMs` per account when calibration raised it above the owner's interval, and the dashboard card shows it as a quiet "Every 30 min" pill whose tooltip names the provider. The app feed still reports only the owner's interval.
- A history shorter than the lookback (for example, `historyRetentionDays` pruning) only shortens what calibration remembers. The 30-day minimum retention is longer than the lookback.
