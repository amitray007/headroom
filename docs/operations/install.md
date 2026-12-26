# Install Headroom

Headroom ships as one binary with the web app inside. Pick the way that suits the machine. Every way gives the same program.

Each release carries four archives: `headroom-darwin-arm64.tar.gz`, `headroom-darwin-x64.tar.gz`, `headroom-linux-arm64.tar.gz` and `headroom-linux-x64.tar.gz`. A `SHA256SUMS` file lists their checksums. Windows has no binary yet. Use [Docker](#docker).

## The installer

```sh
curl -fsSL https://headroom.theblank.club/install | sh
```

The script finds your system and CPU, downloads the archive and `SHA256SUMS` from the GitHub release, checks the checksum, and puts `headroom` in `~/.local/bin`. On macOS it also clears the quarantine flag. A checksum mismatch stops the install and changes nothing. Run it again to upgrade.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HEADROOM_VERSION` | latest | Release to install, such as `0.2.0` |
| `HEADROOM_INSTALL_DIR` | `~/.local/bin` | Where `headroom` goes |
| `HEADROOM_DOWNLOAD_BASE` | `https://github.com/amitray007/headroom/releases` | Releases URL prefix. For tests against a local folder |

If `~/.local/bin` is not on your `PATH`, the script prints the line to add for bash, zsh and fish.

Then run:

```sh
headroom --open              # serve on 127.0.0.1 and open the dashboard
headroom service install     # start at login
```

Headroom listens on port 4323, or on the next free port up to 4342, and prints the address it chose. It keeps that port in the data folder, so the address stays the same. If another program holds the saved port, Headroom uses a different one for that run only. Two servers cannot share a data folder: the second one stops with a message. An install that has data from before this rule keeps port 8080 while that port is free. `HEADROOM_PORT` or `--port` fixes the port: Headroom then fails if the port is busy.

## Homebrew

```sh
brew tap amitray007/headroom https://github.com/amitray007/headroom
brew install amitray007/headroom/headroom
headroom --open
brew services start headroom   # start now and at every login
```

This repository is the tap: the formula is `Formula/headroom.rb`. Homebrew finds a tap by itself only when its repository is named `homebrew-*`, so the first command gives the address once. Installing by the full name also trusts that one formula, as [Tap Trust](https://docs.brew.sh/Tap-Trust) requires. `brew services` runs `headroom start` and writes its log to `$(brew --prefix)/var/log/headroom.log`. Update with `brew upgrade headroom`.

## Headroom for Mac

The menu bar app needs macOS 15 Sequoia or later. It carries a Headroom server and sets it up on this Mac, or it reads a server you already run. After the first Mac release is published:

```sh
brew tap amitray007/headroom https://github.com/amitray007/headroom
brew install --cask amitray007/headroom/headroom-mac
open /Applications/Headroom.app
```

Homebrew 6 and later require explicit trust for non-official taps. Installing the fully qualified cask name above trusts that cask only. If Homebrew asks about trust, check the tap address before accepting. See [Tap Trust](https://docs.brew.sh/Tap-Trust).

On first launch the popover offers **Set up on this Mac**. The app puts its server in place, starts it now and at every login, and shows a pairing code. Press **Open in browser** to create the owner account; the browser shows the same code. The same page connects the app, so there is no token to copy. Then it opens the dashboard where you connect your AI accounts. Login Items lists Headroom under the app's name. Settings > Sources > Headroom on this Mac restarts, stops or removes the server. **Keep running when the menu bar app quits** is on by default. Updating the app updates its server.

With a server you already run (the Homebrew route above, the install script, or another computer), choose **I already have a Headroom server**, or **Connect** when it runs on this Mac. Enter the server address; your browser asks you to press **Allow**. **Use a token instead** keeps the old way: create a read-only token in the dashboard's Settings > Devices and paste it. An existing install keeps its own updates. The app keeps all source tokens in one file that only your user can read. The first launch of this version asks for your **login password once** to move them from the Keychain, where earlier versions kept them.

To download the app in a browser instead, open the newest `macos-v` release on [the Mac releases page](https://github.com/amitray007/headroom/releases?q=macos-v&expanded=true) and get `Headroom-<version>.zip`. The repository's "latest release" is always the server, so a Mac release never appears there. A browser keeps the quarantine attribute, so macOS blocks the first launch: move Headroom to Applications, open it once, then choose **Open Anyway** in System Settings > Privacy & Security.

The app has an ad-hoc signature, with no Apple Developer ID or notarization, as chosen in [ADR 0004](../decisions/0004-mac-app.md#build-and-release). The cask's `postflight` runs `/usr/bin/xattr -dr com.apple.quarantine` on `/Applications/Headroom.app`. This removes the downloaded-file quarantine attribute from the app and its contents so Gatekeeper does not block it. It does not add an Apple signature or notarization. Install only from a source you trust. Homebrew checks the ZIP against the cask's SHA-256 checksum before installation.

### Mac updates

Headroom checks GitHub for a newer Mac release 8 seconds after launch and then every 6 hours. It counts only releases tagged `macos-vX.Y.Z`, so a server release never offers a Mac update. In Settings > About, **Check now** runs one check, and turning off **Check automatically** stops the checks.

When a newer version exists, the popover header shows a capsule with its version. Click the capsule to see what's new. **Update now** runs `brew upgrade --cask amitray007/headroom/headroom-mac` and reopens Headroom when it finishes. Nothing installs until you press it. The upgrade runs the cask's `postflight` again, so the new copy has no quarantine attribute either. If the upgrade fails, the card shows the reason, **Try again** and **Copy command**.

To update from Terminal instead:

```sh
brew upgrade --cask amitray007/headroom/headroom-mac
open /Applications/Headroom.app
```

If Headroom cannot find Homebrew, the card offers **Download**. A browser keeps the quarantine attribute on the ZIP, so macOS blocks the first launch. Replace Headroom in Applications with the download and open it once. Then choose **Open Anyway** in System Settings > Privacy & Security. The cask install avoids this step.

To uninstall, quit and run `brew uninstall --cask headroom-mac`. Add `--zap` to remove the client source list, stored tokens, feed caches, notices, display settings, preferences and widget container. The app keeps its files in `~/Library/Application Support/club.theblank.headroom.mac`, apart from the local server's `~/Library/Application Support/Headroom`, so a zap never touches server data or keys. Before the first owner release, the bootstrap cask is disabled.

## Package runners

These run the same binary without a manual download. The npm and PyPI packages are named `headroomhq`.

```sh
npx headroomhq          # or: bunx headroomhq
uvx headroomhq          # or: pipx run headroomhq
```

For a permanent install: `npm i -g headroomhq` or `uv tool install headroomhq`.

## mise

```sh
mise use -g github:amitray007/headroom
```

By default mise installs a release only after it is 24 hours old (`minimum_release_age`). On the day of a release, name the version: `mise use -g github:amitray007/headroom@<version>`.

## Docker

```sh
docker run -d --name headroom -p 8080:8080 \
  -v headroom-data:/var/lib/headroom/data -v headroom-secrets:/etc/headroom \
  ghcr.io/amitray007/headroom:latest
```

Open <http://localhost:8080>. The first start creates the master key and the session secret in the `headroom-secrets` volume. Back up both volumes together. For compose files and a Tailscale setup, see the [README](../../README.md#quick-start) and [Self-hosting on a tailnet](tailscale.md).

## Sign-in CLIs

Codex, Claude and Grok sign in through their official command-line tools. Headroom runs the tool once, for the sign-in only. Install the tool on the machine that runs Headroom: `codex`, `claude` or `grok`. Without it, use Import in the Connect page and paste the credentials file instead. The other providers need no CLI.

A login service starts with the `PATH` from the moment you ran `service install`. Install the CLIs first, or run `headroom service install` again after you add them. [Start at login](#start-at-login) lists what else it keeps.

## Where data lives

| | macOS | Linux |
| --- | --- | --- |
| Database | `~/Library/Application Support/Headroom/data` | `${XDG_DATA_HOME:-~/.local/share}/headroom/data` |
| Master key and session secret | `~/Library/Application Support/Headroom` | `${XDG_CONFIG_HOME:-~/.config}/headroom` |

`headroom paths` prints the exact locations on your machine. Back up the key with the database: without the key, Headroom does not start on that database, and you begin again with an empty one. The environment variables in [Deployment and credential storage](../architecture/deployment.md) move any of these.

## Start at login

```sh
headroom service install     # launchd agent on macOS, systemd user unit on Linux
headroom service status
headroom service uninstall
```

The service keeps the `HEADROOM_` variables and the XDG base folders that are set when you install it, such as `HEADROOM_DATA_DIR` or `HEADROOM_TELEMETRY`, and makes relative folder paths absolute. The command prints the names it saved. To change one, set it and run `headroom service install` again. Values are stored as plain text in the service file.

Run it from the installed binary, not from `bun`. On a headless Linux server also run `loginctl enable-linger $USER`. With Homebrew, use `brew services` instead.

The service survives an upgrade with Homebrew or mise: it starts the link that leads to the newest version. `service install` refuses to run from `npx`, `bunx`, `uvx` or `pipx run`, because their caches are temporary. Install the package first, as in [Package runners](#package-runners).

## Reset a lost password

```sh
headroom reset-password                              # on the machine that runs Headroom
docker exec -it <container> headroom reset-password  # Docker
```

The command asks for the new password twice and does not show it. Type 12 to 128 characters. It then prints your username and signs out every browser. Passkeys, connected accounts, history and app tokens stay. The server can keep running.

A script can pipe the password in: `headroom reset-password < password-file` reads the first line. With `docker exec`, use `-i` instead of `-it`. The command never takes the password as an argument, because other programs can read arguments.

Run it as the user that runs Headroom. If the server uses `HEADROOM_DATA_DIR`, set the same value for this command.

## Update

| Installed with | Update with |
| --- | --- |
| Installer | `headroom update`, or run the installer again |
| Homebrew | `brew upgrade headroom` |
| Mac app cask | `brew upgrade --cask amitray007/headroom/headroom-mac` |
| npm | `npm i -g headroomhq@latest` |
| uv or pipx | `uv tool upgrade headroomhq` or `pipx upgrade headroomhq` |
| mise | `mise upgrade github:amitray007/headroom` |
| Docker | `docker pull ghcr.io/amitray007/headroom:latest`, then recreate the container |

`headroom update` finds how the binary was installed. For the installer it reads the latest GitHub release, downloads the archive, checks it against `SHA256SUMS`, and replaces the file in place. `headroom update --check` only reports. For the other ways it prints the command above.

A running server keeps the old version until it restarts. Restart a login service with `launchctl kickstart -k gui/$(id -u)/club.theblank.headroom` on macOS or `systemctl --user restart headroom` on Linux.

## Compatibility

Headroom for Mac reads servers from version 0.1.15 on. When a server is older, the app names the server's version and links to [Update](#update). When the server is newer than the app can read, the app asks you to update Headroom for Mac.

| Headroom for Mac | Reads servers |
| --- | --- |
| 0.1.1 and later | 0.1.15 and later |

## Uninstall

1. Run `headroom service uninstall`, or `brew services stop headroom`.
2. Remove the binary: `rm ~/.local/bin/headroom`, `brew uninstall headroom`, or the package manager's own command.
3. To delete your data, remove the data and key folders from the table above. This erases every connected account and the history. Skip it if you may come back.

## Maintainers

`release-please.yml` publishes a release and its archives. [homebrew.yml](../../.github/workflows/homebrew.yml) then renders `Formula/headroom.rb` with `scripts/render-formula.ts <version> <SHA256SUMS>` and commits it to `main` as `chore(brew): headroom <version>`, with the workflow's own token. The installer is `site/install.sh`; the site build publishes it at `/install`.

The Mac package calls [macos.yml](../../.github/workflows/macos.yml) with its own version. It publishes `Headroom-<version>.zip` and `SHA256SUMS` on `macos-v<version>`, keeps server releases latest, renders the cask, smoke-tests its install and commits it to `main`. See [Mac releases and rollback](releases.md#headroom-for-mac).
