# Install T3 Code

T3 Code runs coding agents on your computer (or server) and lets you control them from the desktop app, web app, or mobile app. Install T3 Code on the machine where your agents will run first.

## Requirements

You need at least one installed, authenticated coding agent (provider) before starting a thread. You can launch T3 Code first and set up providers from the [Welcome page](./welcome-page.md) or **Settings → Providers**.

## Command line

This fork does not publish a standalone `t3` executable or npm package. The upstream install script and `npx t3` install official T3 Code, not this fork, and `t3 update` only points you to this fork's releases. Use the [Linux server](#linux-server), the [`t3` command](#the-t3-command) that comes with the desktop app, or [build a server from source](#build-a-server-from-source).

| Task                          | Command                                                                 |
| ----------------------------- | ----------------------------------------------------------------------- |
| Start server and open web app | `t3` (or `t3 ./my-project`)                                             |
| Start server without browser  | `t3 serve`                                                              |
| Set up remote access          | `t3 up` ([Remote access](./remote-access.md))                           |
| Run in the background         | `t3 service install` ([Background service](./background-service.md))    |
| Reclaim database space        | `t3 doctor` ([Details](./background-service.md#reclaim-database-space)) |

If `t3` reports a server is already running, connect with `t3 pair` or pass a separate `--base-dir`. Run `t3 --help` for all commands.

### Linux server

Run this as the user who runs your agents, not as root:

```bash
git clone --depth 1 https://github.com/Bl4ckBl1zZ/t3code && bash t3code/scripts/t3-fork.sh install
```

It builds the newest release of this fork, which takes a few minutes, and runs it in the background on port 3773, open to your local network. You need Linux with systemd on x64 or ARM64, `git`, `curl`, and about 5 GB of free disk space. With Rust's `cargo` installed, the server also shows CPU and memory use per process. You can delete the cloned folder afterwards.

| Task                               | Command                                                |
| ---------------------------------- | ------------------------------------------------------ |
| Connect a device on your network   | `t3 pair`                                              |
| Connect your devices from anywhere | `t3 connect`, then `t3 service restart`                |
| Update now                         | `t3 update`                                            |
| Start, stop, restart, or check     | `t3 service start`, `stop`, `restart`, or `status`     |
| Remove it (keeps `~/.t3`)          | `bash ~/.local/share/t3code-fork/t3-fork.sh uninstall` |

- **Updates** are checked every hour and installed only while no agent is running. If a new version does not start, the old version and its database come back, and that version is skipped until you run `t3 update`.
- **Logs** are in `~/.local/share/t3code-fork`: `server.log` and `update.log`.
- `t3 up`, `t3 service install`, and `t3 connect --for` are blocked here because they install official T3 Code.
- If official T3 Code already runs in the background, remove it first with `t3 service uninstall`. Your threads are kept.

### Build a server from source

To run a server without the desktop app or automatic updates, for example on an Intel Mac, build it from source with `vp`, which provides the Node version it needs ([development runbook](../operations/00_development.md#first-checkout)).:

```bash
git clone https://github.com/Bl4ckBl1zZ/t3code
cd t3code && vp i && vp run build:desktop
node apps/server/dist/bin.mjs
```

Update a server run this way with `git pull` and a rebuild.

## Desktop app

Download the newest `fork-v*` release from this fork's [GitHub Releases](https://github.com/Bl4ckBl1zZ/t3code/releases):

| Platform               | Download                       |
| ---------------------- | ------------------------------ |
| macOS (Apple Silicon)  | `T3-Code-<version>-arm64.dmg`  |
| Windows (x64 or ARM64) | `T3-Code-<version>-<arch>.exe` |

- The Windows installer is unsigned, so SmartScreen warns the first time you run it.
- Installed builds update themselves from this fork's releases.
- There are no Linux or Intel Mac desktop builds of this fork; the winget, Scoop, Homebrew, AUR, Nix, and `.deb` packages install official T3 Code.

### The `t3` command

The desktop app bundles `t3` and sets it up on first launch (manage anytime under **Settings → About → t3 command**). Use **Add to PATH** if needed, then open a new terminal.

- **Open a folder in the running desktop app**: Run `t3 app` (or `t3 app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Connections** to run agents and projects inside WSL (install provider CLIs inside that distro). This fork's Windows builds do not include the server runtime T3 Code installs there, so the WSL option reports that the build lacks WSL support.

## Mobile app

This fork's iPhone and iPad app is distributed through TestFlight by the fork's maintainer. There is no Android build of this fork; the App Store and Google Play apps are official T3 Code. The mobile app connects to a server on another machine via [remote access](./remote-access.md).

- If the mobile app crashes on launch, open **Settings → Diagnostics** on the next launch to copy recent startup crash reports and share them with the fork's maintainer. Read the report over first; error messages can quote values from the app.

## Providers

Open **Settings → Providers**, select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**. The mobile app lists each account once for all your environments: tap one, then an environment, to turn it on, sign in, or change its settings and environment variables. **Add provider** adds another account or provider to the environments you choose. If Codex, Claude or Antigravity is missing on an environment, you can install it there as you sign in. The same page updates a provider that is behind, or shows the command to run when T3 Code can't update that installation.

| Provider           | Install and authenticate                                                                                                                | Guide                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**          | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**         | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**     | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**    | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**       | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**           | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**             | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**      | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**             | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **GitHub Copilot** | Install the [Copilot CLI](./providers-copilot.md) (`npm install -g @github/copilot`), then sign in from the Welcome page or Settings.   | [GitHub Copilot](./providers-copilot.md)  |
| **ACP Registry**   | Add other agents in **Settings → Providers → Add provider → More agents**.                                                              | [ACP](./providers-acp.md)                 |

- **Command**: If a CLI isn't on the server's `PATH` (common with version managers), set **Command** in the provider's settings.
- **Updates**: Select an outdated provider and click **Update** (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during T3 Code's readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
T3CODE_CODEX_PROBE_TIMEOUT_MS=60000 T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000 t3 serve
```

| Provider       | Environment variable                   |
| -------------- | -------------------------------------- |
| Codex          | `T3CODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude         | `T3CODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build     | `T3CODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity    | `T3CODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro           | `T3CODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx             | `T3CODE_FX_PROBE_TIMEOUT_MS`           |
| Pi             | `T3CODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code      | `T3CODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode       | `T3CODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| GitHub Copilot | `T3CODE_COPILOT_PROBE_TIMEOUT_MS`      |
| ACP Registry   | `T3CODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [User guide index](./README.md): overview of how T3 Code works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Updating T3 Code](./updating.md): keep apps, servers, and providers up to date.
