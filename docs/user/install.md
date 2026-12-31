# Install T3 Code

[Download the desktop app](#desktop-app) or [set up a Linux server](#linux-server) on the computer with your code. For local use, choose **Skip for now** at T3 Connect sign-in. On the Welcome page choose **Set up** for one [provider](#providers), install it if needed and sign in. Choose **Start**, open a folder and select [New thread](./thread-sidebar.md#start-a-thread).

## Command line

This fork does not publish a standalone `t3` executable or npm package. The upstream install script and `npx t3` install official T3 Code, and `t3 update` only points you to this fork's releases. Use the [Linux server](#linux-server), the [`t3` command](#the-t3-command) from the desktop app, or [build a server from source](#build-a-server-from-source).

Run `t3` to open the web app, `t3 serve` for a headless server or [`t3 up`](./remote-access.md) for remote access. If a server already owns this data directory, use `t3 pair` to connect. See the [CLI reference](./cli.md).

### Linux server

Run this as the user who runs your agents, not as root:

```bash
git clone --depth 1 https://github.com/Bl4ckBl1zZ/t3code && bash t3code/scripts/t3-fork.sh install
```

It builds this fork's newest release, which takes a few minutes, and runs it in the background on port 3773, open to your local network. You need Linux with systemd on x64 or ARM64, `git`, `curl` and about 5 GB of free disk space. With Rust's `cargo` installed, the server also shows CPU and memory use per process. You can delete the cloned folder afterwards.

| Task                               | Command                                                |
| ---------------------------------- | ------------------------------------------------------ |
| Connect a device on your network   | `t3 pair`                                              |
| Connect your devices from anywhere | `t3 connect`, then `t3 service restart`                |
| Update now                         | `t3 update`                                            |
| Start, stop, restart or check      | `t3 service start`, `stop`, `restart` or `status`      |
| Remove it (keeps `~/.t3`)          | `bash ~/.local/share/t3code-fork/t3-fork.sh uninstall` |

- **Updates** are checked hourly and installed only while no agent is running. If a new version does not start, the old version and its database come back, and that version is skipped until you run `t3 update`.
- **Logs** are `server.log` and `update.log` in `~/.local/share/t3code-fork`.
- `t3 up`, `t3 service install` and `t3 connect --for` are blocked here because they install official T3 Code.
- If official T3 Code already runs in the background, remove it first with `t3 service uninstall`. Your threads are kept.

### Build a server from source

For a server without the desktop app or automatic updates, for example on an Intel Mac, [set up Node and Vite+](../operations/00_development.md#first-checkout), then run:

```sh
git clone https://github.com/Bl4ckBl1zZ/t3code
cd t3code && vp i && vp run build:desktop
node apps/server/dist/bin.mjs
```

Update it with `git pull` and a rebuild.

## Desktop app

Download the newest `fork-v*` release from this fork's [GitHub Releases](https://github.com/Bl4ckBl1zZ/t3code/releases):

| Platform               | Download                       |
| ---------------------- | ------------------------------ |
| macOS (Apple Silicon)  | `T3-Code-<version>-arm64.dmg`  |
| Windows (x64 or ARM64) | `T3-Code-<version>-<arch>.exe` |

- The Windows installer is unsigned, so SmartScreen warns the first time you run it.
- Installed builds update themselves from this fork's releases.
- There are no Linux or Intel Mac desktop builds of this fork. The winget, Scoop, Homebrew, AUR, Nix and `.deb` packages install official T3 Code.

### The `t3` command

The desktop app bundles `t3` and sets it up on first launch (manage anytime under **Settings → About → t3 command**). Use **Add to PATH** if needed, then open a new terminal.

- **Open a folder in the running desktop app**: Run `t3 app` (or `t3 app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro). This fork's Windows builds do not include the server runtime T3 Code installs there, so the WSL option reports that the build lacks WSL support.

## Mobile app

This fork's iPhone and iPad app is distributed through TestFlight by the fork's maintainer. There is no Android build of this fork; the App Store and Google Play apps are official T3 Code. The mobile app connects to a server on another machine via [remote access](./remote-access.md).

- On the Welcome page, **Phone → Set up** walks you through it: install from your TestFlight invite, sign in to T3 Connect on both devices and allow this computer. Use **Set up T3 Connect** if this computer is not shared yet, or **Check T3 Connect** if the app cannot reach it.
- If the mobile app crashes on launch, open **Settings → Diagnostics** on the next launch to copy recent startup crash reports for the fork's maintainer. Read them first; error messages can quote values from the app.

## Providers

In **Settings → Providers**, select the machine running your agents. Choose **Add provider** for another account. If the service can't find a working CLI, set **Command** to its absolute path on that machine.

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

### Provider check timeouts

If a working CLI times out, set `T3CODE_CODEX_PROBE_TIMEOUT_MS=60000` on the server or in [`service.env`](./background-service.md#configure-the-service-environment) and restart. Replace `CODEX` with `CLAUDE`, `CURSOR` (Grok Build), `ANTIGRAVITY`, `KIRO`, `FX`, `PI`, `MUSE`, `OPENCODE`, `COPILOT` or `ACP_REGISTRY`.

## Import projects and conversations

Open **Settings → Projects → Import projects and their threads** on the right environment, or **Settings → About → Welcome page → Open**. Choose **Review all** for Claude Code, Codex and Pi sessions active in the last 30 days. Enable Pi under **Add more agents** first. For your home, Downloads or temp directory, add the folder as a project first.

Repeat for more than 100 conversations or 4 GiB per project. Import skips duplicates and inactive sessions older than 30 days. It also skips sessions over 4 GiB, 100,000 records or 32 MiB of retained history. Imported threads keep the first prompt and recent messages (200 total), omitting attachments and tool activity. For an old T3 database, see [V1 recovery](./updating.md#recover-v1-threads).
