# Skill mechanics

## Choose how the skill starts

Use automatic discovery for a request people make in ordinary language, or when another skill needs to
invoke this one. Describe the request and outcome in the words people use. Add a boundary if two skills
compete for the same prompt. For example, use agent-writing for AGENTS.md and technical-writing for a README.

Use explicit invocation when I choose the workflow myself, such as reflecting on a conversation.
Describe the result in one line. Preserve an existing invocation policy when editing unrelated instructions.

| Invocation | Claude Code and Copilot frontmatter | Codex `agents/openai.yaml` |
| --- | --- | --- |
| Automatic | Omit `disable-model-invocation` | Omit the restriction |
| Explicit only | `disable-model-invocation: true` | Set `allow_implicit_invocation: false` under `policy` |

For explicit invocation in Codex, the file can be as short as this.

```yaml
policy:
  allow_implicit_invocation: false
```

## Decide what to load

Keep the common decisions in `SKILL.md`. A separate reference helps when a particular branch needs
substantial instructions, such as posting approved comments through a CLI. Link it where the agent chooses
that branch. Share one reference when several skills need the same procedure.

Create another skill only if it makes sense to invoke it on its own. If a workflow depends on an
explicit-only skill, move the shared part into a reference both can read. A menu of explicit skills can
help people choose one without starting it for them.
