# pro plugin

See `README.md` for setup and `CONTRIBUTING.md` for the repo layout and development workflow.

- **Installed helpers use TypeScript supported by both Bun and Node.** Keep skill scripts next to their
  `SKILL.md`. Register them in `scripts/run.sh` and invoke them through that launcher. Use Bun for development.
- **Every script has a test** next to it, `<script>.test.ts` (`bun:test`). `bun run test` type-checks `hooks/`,
  `skills/` and `scripts/`, then runs the tests. `bun run lint` runs Biome and markdownlint.
- **Default reviewer models live in `models.json`,** one list per harness; `skills/setup` keeps a user's own. After
  editing it or `agents/`, run `bun run agents`: it writes the Claude list into the agents' frontmatter and
  generates `codex/agents/` and `com.github.copilot/agents/`.
- **Name none of my other repos, products or orgs** anywhere in this repo: skills, agents, hooks, tests, docs or
  commit messages. Examples are invented. A skill learns a repo's specifics from that repo at run time (its
  `AGENTS.md`, `CONTRIBUTING.md`, `package.json`).
- **Every PR to main** includes both plugin versions. After rebasing onto the latest upstream
  `main`, run `bun scripts/bump.ts <upstream-main-sha>` and commit both manifests with the change.
  Repeat after another PR lands. See [CONTRIBUTING.md](CONTRIBUTING.md#before-opening-a-pull-request).
- **Commits:** one Conventional Commits subject line of at most 80 characters, no body and no trailers
  (`commitlint.config.ts`).
- **PR titles read like a commit subject,** also at most 80 characters: the type of the main change and what it
  does. Nothing checks the title. Details go in the description.
- **Branches are `<type>/<name>`:** the Conventional Commits type of the main change, then what it changes in
  lowercase words joined by dashes, such as `fix/comment-anchors`. Rename a worktree's `claude/…` branch before its
  first push: `git branch -m <type>/<name>`.
- **One commit per change that stands on its own.** PRs merge by rebase, so every commit lands on `main`. A rename,
  test or doc that only serves a change goes in that change's commit. A fix to a commit on the branch goes into it,
  also after a push: `git commit --fixup=<commit>`, then
  `GIT_EDITOR=true GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash --no-update-refs origin/main`, then
  `git push --force-with-lease`.
