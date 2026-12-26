# Configure Headroom

The `headroom` commands, the environment variables, and running from a checkout. [Install](install.md) covers each install method, where data lives, updates and uninstalling.

## Commands

The binary keeps per-user state: on macOS under `~/Library/Application Support/Headroom/`, on Linux data in `${XDG_DATA_HOME:-~/.local/share}/headroom/` and the key and secret in `${XDG_CONFIG_HOME:-~/.config}/headroom/`. Codex, Claude and Grok sign in through their official CLI: install it on the same machine, or use Import. See [Install](install.md).

```sh
headroom --open          # serve on 127.0.0.1 (port 4323 or the next free one) and open the dashboard
headroom --help          # commands, flags and the resolved file locations
headroom paths           # print the data, key and secret locations
headroom update          # install the newest release (--check only reports)
headroom service install # run at login (launchd on macOS, a systemd user unit on Linux)
headroom service status  # installed and running?
headroom service uninstall
headroom reset-password  # lost your password? set a new one
```

`service install` must run from the compiled binary, not `bun`. On a headless Linux server also run `loginctl enable-linger $USER`. Back up the key with the database.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `HEADROOM_PUBLIC_URL` | none | The address you open Headroom at. Required behind a proxy; passkeys and cookies use it |
| `HEADROOM_ENABLED_PROVIDERS` | all seven | Comma list: `codex`, `claude`, `grok`, `antigravity`, `copilot`, `cursor`, `vercel_ai_gateway` |
| `HEADROOM_HOST` | `127.0.0.1` | Listen address. The container image sets `0.0.0.0` |
| `HEADROOM_PORT` | `4323`, or the next free port up to `4342` | HTTP port. Set, it is exact and Headroom fails if the port is busy (`--port` overrides). Unset, the binary keeps the first port it used and returns to it after a clash; an install that already has data keeps `8080`. The container image sets `8080` |
| `HEADROOM_DATA_DIR` | macOS `~/Library/Application Support/Headroom/data`, Linux `~/.local/share/headroom/data` | Where the database lives |
| `HEADROOM_MASTER_KEY_FILE` | next to the data on macOS, `~/.config/headroom/headroom.key` on Linux | The key that seals credentials. Keep it out of the data folder |
| `HEADROOM_AUTH_SECRET_FILE` | same folder as the key, `headroom.auth-secret` | Session signing secret |
| `HEADROOM_CODEX_BIN`, `HEADROOM_CLAUDE_BIN`, `HEADROOM_GROK_BIN` | resolved on `PATH` | Absolute path of a sign-in CLI. Sign-in runs it with a private `HOME`, so a version-manager shim that finds the CLI through `HOME` fails; point this at the real binary |

Every variable is listed in [Deployment and credential storage](../architecture/deployment.md).

## Docker on a Tailscale tailnet

Headroom publishes no port. A Tailscale container serves it over HTTPS to your own devices only.

```sh
git clone https://github.com/amitray007/headroom.git && cd headroom/deploy
cp .env.example .env   # set TS_AUTHKEY and HEADROOM_PUBLIC_URL
docker compose up -d --build
```

Open `https://<TS_HOSTNAME>.<tailnet>.ts.net` and create the owner account. The full guide, including Dokploy and moving an existing instance, is in [Self-hosting on a tailnet](tailscale.md).

## From source

Requires [mise](https://mise.jdx.dev), which installs the pinned Bun.

```sh
mise install && mise run install
mise run start         # builds the web app and the binary, then serves on :4323
```

Open <http://localhost:4323>. In the checkout, `mise` sets data to `.data/` and the two secret files to `.state/`. Back up `.state/headroom.key` with `.data/headroom.db`: without the key, Headroom does not start on that database, and you begin again with an empty one.
