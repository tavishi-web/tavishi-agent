# Tavishi CLI Reference

Live sources when anything looks stale: `tavishi --help`, `tavishi <command> --help`,
https://tavishiagent.com/docs/reference/cli-commands

### Global Flags

```
tavishi [flags] [command]        (no subcommand = interactive chat)

  --version, -V             Show version
  -z, --oneshot PROMPT      One-shot: print ONLY the final response (for scripts/pipes)
  -m MODEL  --provider P    Model/provider override for this invocation
  -t, --toolsets LIST       Comma-separated toolsets for this invocation
  --resume, -r SESSION      Resume session by ID or title
  --continue, -c [NAME]     Resume by name, or most recent session
  --worktree, -w            Isolated git worktree mode (parallel agents)
  --skills, -s SKILL        Preload skills (comma-separate or repeat)
  --profile, -p NAME        Use a named profile
  --yolo                    Skip dangerous command approval
  --tui / --cli             Force the Ink TUI / classic REPL
  --ignore-rules            Skip AGENTS.md/SOUL.md/memory/skill injection
  --safe-mode               Disable ALL customizations (troubleshooting)
  --pass-session-id         Include session ID in system prompt
```

### Chat

```
tavishi chat [flags]
  -q, --query TEXT          Single query, non-interactive
  --image PATH              Attach a local image to a single query
  -Q, --quiet               Suppress banner, spinner, tool previews
  --checkpoints             Enable filesystem checkpoints (/rollback)
  --max-turns N             Cap tool-calling iterations
  --source TAG              Session source tag (default: cli)
```
(plus the global flags above)

### Configuration

```
tavishi setup [section]      Wizard (model|tts|terminal|gateway|tools|agent)
tavishi model                Interactive model/provider picker
tavishi fallback [add|remove|list]  Fallback provider chain
tavishi config [show|edit|get|set|unset|path|env-path|check|migrate]
tavishi login / logout       OAuth sign-in / clear stored auth
tavishi doctor [--fix]       Check dependencies and config
tavishi status [--full]      Component summary (--full: every section)
```

### Tools & Skills

```
tavishi tools [list|enable NAME|disable NAME]   Per-platform toolsets (curses UI with no args)

tavishi skills list|browse|search QUERY|inspect ID
tavishi skills install ID    Hub identifier OR a direct https://…/SKILL.md URL
tavishi skills config        Enable/disable skills per platform
tavishi skills check|update|uninstall|publish PATH
tavishi skills tap add REPO  Add a GitHub repo as a skill source
tavishi bundles              Skill bundles (one /<name> alias loads several skills)
```

### MCP Servers

```
tavishi mcp add NAME (--url or --command) | remove | list | test NAME
tavishi mcp add NAME --url URL --auth oauth   Remote server with OAuth sign-in
tavishi mcp configure NAME             Toggle tool selection
tavishi mcp-serve                      Run Tavishi as an MCP server (mcp-serve plugin)
```
Details (transport, tool discovery): `references/native-mcp.md`.

### Gateway (Messaging Platforms)

```
tavishi gateway run|install|start|stop|restart|status|setup
```

20+ platforms: Telegram, Discord, Slack, WhatsApp (Baileys + Business Cloud API), iMessage (Photon — `tavishi photon setup`), Signal, Email, SMS, Matrix, Mattermost, Teams, LINE, SimpleX, ntfy, Google Chat, Home Assistant, DingTalk, Feishu, WeCom, Weixin, API Server, Webhooks. Open WebUI connects via the API Server adapter. Most adapters ship under `plugins/platforms/`.
Docs: https://tavishiagent.com/docs/user-guide/messaging/

### Sessions

```
tavishi sessions list|browse|rename ID TITLE|delete ID|export OUT|prune|stats
```

### Cron / Webhooks

```
tavishi cron list|create SCHED|edit ID|pause|resume|run ID|remove|status
    Schedules: '30m', 'every 2h', '0 9 * * *', ISO timestamp
tavishi webhook subscribe NAME|list|remove NAME|test NAME
```
Webhook payloads/routes: `references/webhooks.md`.

### Profiles

```
tavishi profile list|create NAME (--clone|--clone-all|--clone-from)|use|show|delete
tavishi profile rename A B | alias NAME | export NAME | import FILE
tavishi profile migrate-identity A B   Retry a completed rename's session/routing identity migration
```

### Credentials & Pools

```
tavishi auth                 Interactive credential manager
tavishi auth add [PROVIDER]  Add OAuth or API-key credential (nous, openai-codex, qwen-oauth, …)
tavishi auth list|remove P IDX|reset PROVIDER|status
```
Multiple credentials per provider form a pool that rotates automatically and skips exhausted keys.

### Other

```
tavishi desktop / gui        Native desktop app
tavishi dashboard            Web admin panel + embedded chat (--stop / --status)
tavishi proxy                OpenAI-compatible local proxy backed by an OAuth provider
tavishi portal               Quick setup / sign in via Nous Portal
tavishi kanban <verb>        Multi-agent work-queue board
tavishi project              Named multi-folder workspaces (see references/projects-and-folders.md)
tavishi skin list|use|set    Switch/tweak skins (see references/themes.md)
tavishi pets <verb>          Pet mascots (see references/petdex.md)
tavishi memory setup|status|off|reset   Memory provider
tavishi secrets bitwarden|onepassword   External secret stores
tavishi moa                  Mixture-of-Agents slots
tavishi hooks / security / backup / import / checkpoints / console
tavishi logs [-f] [errors]   View agent/error logs
tavishi send                 One-off message through a gateway platform
tavishi pairing / plugins / insights / journey / computer-use
tavishi acp                  ACP server (IDE integration)
tavishi completion bash|zsh|fish
tavishi update / uninstall
```

Plugin- and provider-supplied subcommands (e.g. `tavishi photon setup`) only appear once their plugin is installed/active. Importing from OpenClaw, Claude Code, Codex CLI or Cursor (`tavishi import-agent <agent>`, plus the older `tavishi claw migrate|cleanup`) comes from the `agent-importers` plugin; a fresh `tavishi setup` that finds one of those agents offers to install it.

### Where to Find Things

| Looking for... | Location |
|---|---|
| Config options | `tavishi config edit` · [Configuration docs](https://tavishiagent.com/docs/user-guide/configuration) |
| Tools / toolsets | `tavishi tools list` · [Tools reference](https://tavishiagent.com/docs/reference/tools-reference) |
| Skills catalog | `tavishi skills browse` · [Skills catalog](https://tavishiagent.com/docs/reference/skills-catalog) |
| Provider setup | `tavishi model` · [Providers guide](https://tavishiagent.com/docs/integrations/providers) |
| Env variables | `tavishi config env-path` · [Env vars reference](https://tavishiagent.com/docs/reference/environment-variables) |
| Gateway logs | `~/.tavishi/logs/gateway.log` (or `tavishi logs`) |
| Sessions | `tavishi sessions browse` (reads state.db) |
