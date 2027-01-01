# Automatic updates

Work from the trusted installation. Never run or schedule a checkout's code. Use my
CLI profile, outside any project. If the source, paths or ownership are unclear, skip that client and explain.
Status is read-only. Report what you verified and any client or organization policy that could block it.

## Claude Code and GitHub Copilot CLI

Read only the relevant settings in my `settings.json`. Claude uses `CLAUDE_CONFIG_DIR`
(default `~/.claude`) and Copilot uses `COPILOT_HOME` (default `~/.copilot`).

1. Find `extraKnownMarketplaces["pro-skills"]`. Expect `source.source` to be `github` and
   `source.repo` to be `paulrdrs/pro-skills`. If missing or different, leave it alone and show the
   [install steps](../../README.md#command-line). An absent `autoUpdate` means no explicit choice.
2. Explain when the current client checks for updates to installed plugins from this marketplace.
   - [Claude Code](https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs) waits up to
     ten minutes after the first message in an interactive session. Keep the session open for the
     background check. Once Claude Code installs the update, I can load it with `/reload-plugins`
     or wait for the next session.
   - Copilot checks at the start of an interactive or `-p` session in a trusted folder.
3. On request, edit only that entry's `autoUpdate` boolean, alongside `source`.
   Use `true` for enable and `false` for disable. Preserve other fields, comments and formatting.
   Never change the top-level `autoUpdate` or project settings.
4. Read the value back and check the client still lists the marketplace with
   `claude plugin marketplace list --json` or `copilot plugin marketplace list --json`.
   Report the saved preference separately from an actual update.

## Codex

Use one user job named `pro-skills-codex-update`. Check the scheduler and its definition for status.
Show the target profile, runtime and last exit status if available. A leftover file alone is not an active job.
Never overwrite an unrelated file or job. If another profile already uses the name, stop.
If the matching job is already active with the same copy, report that and leave it alone.

On opt-in, explain the daily GitHub fetch and installation, including running the installed reviewer
linker for existing Pro Skills links. A symlinked `agents` directory stays untouched. Tell me
if I need to refresh shared reviewers manually. Check `codex plugin list -m pro-skills --json` for enabled
`pro@pro-skills` from `https://github.com/paulrdrs/pro-skills.git`. Check my marketplace
in `config.toml` for a pinned ref. Leave pins alone and explain they can prevent updates.

1. Copy the installed [standalone updater](codex-update.ts) to
   `$CODEX_HOME/pro-skills-codex-update.ts` (default home `~/.codex`). Use a private, regular file
   outside the versioned cache. The job runs this copy directly because the launcher lives in
   that cache. The copy stays put across releases. Tell me to rerun setup to refresh it.
   Reuse an identical copy. Ask before replacing a changed copy.
2. Use absolute paths and argument arrays. Run the copy with Bun (`--config=/dev/null --no-env-file`)
   or Node (22.18+ on 22.x or 24.3+). Use my home as working directory. Set canonical
   `CODEX_HOME`, preserve an absolute `XDG_CONFIG_HOME` if set, and use a minimal trusted PATH for
   Codex, Git, the runtime and system utilities. Never copy secrets or project paths into a job.
   Use only trusted absolute tool directories. Validate each path before persisting it.
3. Use the scheduler below. Start it once and verify the exit status, installed version and any
   existing native reviewer link. If setup fails, undo only what you created and report the error.
   Leave unsupported systems on [manual updates](../../README.md#update-chatgptcodex).
   - macOS: write `~/Library/LaunchAgents/pro-skills-codex-update.plist` with that label,
     `ProgramArguments` and `StartInterval` 86400. Validate with `plutil -lint`, bootstrap into
     `gui/<uid>`, kickstart and check with `launchctl print`.
   - Linux with systemd: use matching user `.service` (oneshot) and `.timer` units under
     `$XDG_CONFIG_HOME/systemd/user` (default `~/.config/systemd/user`). Use `OnCalendar=daily`,
     `Persistent=true` and `WantedBy=timers.target`. Use `systemctl --user` to reload, enable
     and start the timer, run the service and verify both. Escape paths for the unit syntax.

To disable, verify the job points to this profile's updater, then boot out the LaunchAgent or
disable and stop the user timer and service. Remove only matching job definitions, reload systemd
if applicable and confirm the job is gone. Leave the inert copy in place. Never uninstall the plugin.
