import { afterEach, test } from "bun:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { reviewersDir } from "../../scripts/codex-link.ts"

let root: string
afterEach(() => rmSync(root, { recursive: true, force: true }))

function fixture() {
  root = realpathSync(mkdtempSync(join(tmpdir(), "update test-")))
  const market = join(root, ".tmp/marketplaces/pro-skills")
  const cache = join(root, "plugins/cache/pro-skills/pro")
  const dir = join(cache, "0.10.0")
  const manifest = JSON.stringify({ name: "pro", version: "0.10.0" })
  for (const path of [market, dir]) {
    mkdirSync(join(path, "scripts"), { recursive: true })
    writeFileSync(join(path, "plugin.json"), manifest)
  }
  mkdirSync(join(root, "agents"))
  const copy = join(root, "updater.ts")
  copyFileSync(join(import.meta.dir, "codex-update.ts"), copy)
  writeFileSync(
    join(market, "plugin.json"),
    manifest.replace("0.10.0", "0.9.0")
  )
  writeFileSync(
    join(dir, "scripts/run.sh"),
    '[ "$PWD" = "$HOME" ] || exit 3; echo "linked $1" >> "$HOME/calls"\n'
  )
  mkdirSync(join(dir, "skills/setup"), { recursive: true })
  for (const file of [
    "scripts/codex-link.ts",
    "scripts/agents.ts",
    "skills/setup/models.ts"
  ]) {
    writeFileSync(join(dir, file), "")
  }
  const pluginId = "pro@pro-skills"
  const entry = {
    pluginId,
    enabled: true,
    installed: true,
    version: "0.9.0",
    source: { source: "local", path: market },
    marketplaceSource: {
      sourceType: "git",
      source: "https://github.com/paulrdrs/pro-skills.git"
    }
  }
  const refresh = {
    errors: [] as string[],
    selectedMarketplaces: ["pro-skills"],
    upgradedRoots: []
  }
  const result = { pluginId, installedPath: dir, version: "0.10.0" }
  writeFileSync(
    join(root, "codex"),
    `#!/bin/sh
[ "$PWD" = "$HOME" ] || exit 3
echo "$*" >> "$HOME/calls"
case "$*" in
"plugin list --marketplace pro-skills --json") if [ -f "$HOME/refreshed" ]; then echo "$AFTER"; else echo "$LIST"; fi;;
"plugin marketplace upgrade pro-skills --json") market="$HOME/.tmp/marketplaces/pro-skills"
  echo "$MANIFEST" > "$market/plugin.json"
  if [ -f "$HOME/swap" ]; then mv "$market" "$HOME/alias" && ln -s "$HOME/alias" "$market"; fi
  : > "$HOME/refreshed"
  echo "$REFRESH";;
"plugin add pro@pro-skills --json") echo "$RESULT";;
*) exit 2;;
esac
`,
    { mode: 0o700 }
  )
  function run(error?: RegExp, after = entry, home = root, runtime?: string) {
    const child = spawnSync(
      runtime ?? "/bin/sh",
      runtime
        ? [copy]
        : [join(import.meta.dir, "../../scripts/run.sh"), "codex-update"],
      {
        env: {
          HOME: root,
          CODEX_HOME: home,
          MANIFEST: manifest,
          PATH: `${root}:${process.env.PATH}`,
          AFTER: JSON.stringify({ installed: [after] }),
          LIST: JSON.stringify({ installed: [entry] }),
          REFRESH: JSON.stringify(refresh),
          RESULT: JSON.stringify(result)
        },
        encoding: "utf8"
      }
    )
    assert.equal(child.status === 0, !error, child.stderr || child.stdout)
    if (error) {
      assert.match(child.stderr, error)
    }
    if (!existsSync(join(root, "calls"))) {
      return ""
    }
    return readFileSync(join(root, "calls"), "utf8")
  }
  return {
    entry,
    market,
    refresh,
    result,
    run,
    link: (target = join(cache, "0.9.0/codex/agents")) =>
      symlinkSync(target, join(root, "agents/pro"))
  }
}

test("a current marketplace can still have a newer plugin and relink old defaults", () => {
  const { link, run } = fixture()
  link()
  assert.match(run(), /plugin add pro@pro-skills --json\nlinked codex-link/)
})
function snapshot(profile: string) {
  return reviewersDir(
    { codex: { "reviewer-logic": { model: "gpt-mine" } } },
    join(profile, "agents")
  )
}

test("retry linking private reviewers without reinstalling a current plugin", () => {
  const { link, entry, run } = fixture()
  entry.version = "0.10.0"
  const personal = snapshot(root)
  symlinkSync(root, join(root, "alias"))
  link(join(root, "alias", basename(personal)))
  const calls = run()
  assert.doesNotMatch(calls, /plugin add/)
  assert.match(calls, /linked codex-link/)
})
for (const change of ["enabled", "installed"] as const) {
  test(`skips ${change}=false`, () => {
    const { entry, run } = fixture()
    entry[change] = false
    assert.match(run(), /^plugin list [^\n]+\n$/)
  })
}

for (const key of ["url", "type", "kind", "path"]) {
  test(`reject foreign marketplace or plugin ${key}`, () => {
    const { entry, run } = fixture()
    if (key === "url") {
      entry.marketplaceSource.source = "https://example.com/other.git"
    }
    if (key === "type") {
      entry.marketplaceSource.sourceType = "local"
    }
    if (key === "kind") {
      entry.source.source = "url"
    }
    if (key === "path") {
      entry.source.path = root
    }
    assert.match(
      run(/Expected the GitHub marketplace/),
      /^plugin list [^\n]+\n$/
    )
  })
}

for (const scenario of ["failed", "unselected", "downgrade"]) {
  test(`skip install on ${scenario}`, () => {
    const { entry, refresh, run } = fixture()
    if (scenario === "failed") {
      refresh.errors.push("offline")
    }
    if (scenario === "unselected") {
      refresh.selectedMarketplaces = []
    }
    if (scenario === "downgrade") {
      entry.version = "0.11.0"
    }
    assert.doesNotMatch(
      run(
        scenario === "downgrade" ? /Refusing to downgrade/ : /Could not refresh/
      ),
      /plugin add/
    )
  })
}

for (const key of ["installedPath", "pluginId", "version", "cache"] as const) {
  test(`reject inconsistent install: ${key}`, () => {
    const { result, run, link } = fixture()
    link()
    if (key === "cache") {
      writeFileSync(
        join(result.installedPath, "plugin.json"),
        JSON.stringify({ name: "pro", version: "0.9.0" })
      )
    } else {
      result[key] = "wrong"
    }
    const calls = run(
      key === "cache"
        ? /Unexpected installed version/
        : /Unexpected Codex install result/
    )
    assert.match(calls, /plugin add/)
    assert.doesNotMatch(calls, /linked/)
  })
}

test("a symlinked home fails before contacting Codex", () => {
  const { run, entry } = fixture()
  const alias = join(root, "alias")
  symlinkSync(root, alias)
  assert.equal(run(/canonical absolute CODEX_HOME/, entry, alias), "")
})

test("preserves a user link with a generated-looking name", () => {
  const { run, link } = fixture()
  const dir = join(root, "pro-reviewers-custom")
  mkdirSync(dir)
  writeFileSync(join(dir, "reviewer-logic.toml"), "# my reviewer")
  link(dir)
  assert.doesNotMatch(run(), /linked/)
})

const node = Bun.which("node")
for (const runtime of [process.execPath, node]) {
  test.skipIf(
    !runtime ||
      spawnSync(runtime, [
        "-e",
        "process.exit(typeof import.meta.main === 'boolean' ? 0 : 1)"
      ]).status !== 0
  )(`standalone copy under ${runtime} without a native link`, () => {
    const { entry, run } = fixture()
    assert.ok(runtime)
    const calls = run(undefined, entry, root, runtime)
    assert.match(calls, /plugin add/)
    assert.doesNotMatch(calls, /linked/)
  })
}

test("disabling the plugin during a refresh prevents reinstallation", () => {
  const { entry, run } = fixture()
  const calls = run(undefined, { ...entry, enabled: false })
  assert.match(calls, /marketplace upgrade/)
  assert.doesNotMatch(calls, /plugin add/)
})

test("a symlinked launcher never runs", () => {
  const { link, run, result } = fixture()
  link()
  const launcher = join(result.installedPath, "scripts/run.sh")
  rmSync(launcher)
  writeFileSync(join(root, "other"), 'echo linked >> "$HOME/calls"')
  symlinkSync(join(root, "other"), launcher)
  const calls = run(/Unexpected installed launcher path/)
  assert.match(calls, /plugin add/)
  assert.doesNotMatch(calls, /linked/)
})

test("an aliased marketplace is rejected before refresh", () => {
  const { market, run } = fixture()
  renameSync(market, join(root, "alias"))
  symlinkSync(join(root, "alias"), market)
  assert.doesNotMatch(run(/Unexpected marketplace path/), /marketplace upgrade/)
  assert.match(readFileSync(join(market, "plugin.json"), "utf8"), /0\.9\.0/)
})

for (const variant of [
  "dangling",
  "foreign defaults",
  "foreign snapshot",
  "mixed",
  "empty",
  "renamed"
]) {
  test(`do not relink: ${variant}`, () => {
    const { run, link } = fixture()
    const other = join(root, "another-profile")
    let target: string
    switch (variant) {
      case "dangling":
        symlinkSync(join(root, "missing"), other)
        target = join(other, "pro-reviewers-abcdef")
        break
      case "foreign defaults":
        mkdirSync(other)
        target = join(other, "plugins/cache/pro-skills/pro/0.9.0/codex/agents")
        break
      case "foreign snapshot":
        target = snapshot(other)
        break
      case "mixed":
        target = snapshot(root)
        writeFileSync(join(target, "reviewer-logic.toml"), "# personal")
        break
      case "empty":
        target = join(root, "pro-reviewers-abcdef")
        mkdirSync(target)
        break
      default:
        target = join(root, "my-agents")
        renameSync(snapshot(root), target)
    }
    link(target)
    assert.doesNotMatch(run(), /linked/)
  })
}

test("recheck the marketplace after refresh", () => {
  const { run } = fixture()
  writeFileSync(join(root, "swap"), "")
  const calls = run(/Could not refresh/)
  assert.match(calls, /marketplace upgrade/)
  assert.doesNotMatch(calls, /plugin add/)
})

test("do not relink in a shared agents directory", () => {
  const { run, link } = fixture()
  const agents = join(root, "agents")
  const shared = join(root, "other/agents")
  mkdirSync(join(root, "other"))
  renameSync(agents, shared)
  symlinkSync(shared, agents)
  link()
  const calls = run()
  assert.match(calls, /plugin add/)
  assert.doesNotMatch(calls, /linked/)
})

for (const file of [
  "scripts/codex-link.ts",
  "scripts/agents.ts",
  "skills/setup/models.ts"
]) {
  test(`reject external linker code via ${file}`, () => {
    const { result, entry, run, link } = fixture()
    entry.version = result.version
    link()
    const dir = result.installedPath
    copyFileSync(
      join(import.meta.dir, "../../scripts/run.sh"),
      join(dir, "scripts/run.sh")
    )
    const external = join(root, "external.ts")
    writeFileSync(
      external,
      'import { writeFileSync } from "node:fs"; writeFileSync("executed", "yes")'
    )
    const helper = join(dir, file)
    rmSync(helper)
    symlinkSync(external, helper)
    if (file !== "scripts/codex-link.ts") {
      writeFileSync(
        join(dir, "scripts/codex-link.ts"),
        'import "./agents.ts"\nimport "../skills/setup/models.ts"'
      )
    }
    try {
      run(/Unexpected installed linker path/)
    } finally {
      assert.equal(existsSync(join(root, "executed")), false)
    }
  })
}

for (const variant of [
  "relative",
  "absolute",
  "cache alias",
  "dangling",
  "plain relative"
]) {
  test(`skip ambiguous reviewer target: ${variant}`, () => {
    const { link, run } = fixture()
    const other = join(root, "other")
    const path = "plugins/cache/pro-skills/pro/0.9.0/codex/agents"
    mkdirSync(join(other, "agents"), { recursive: true })
    if (variant !== "dangling") {
      mkdirSync(join(other, path), { recursive: true })
    }
    symlinkSync(join(other, "agents"), join(root, "shared"))
    if (variant === "cache alias") {
      symlinkSync(
        join(other, "plugins/cache/pro-skills/pro/0.9.0"),
        join(root, "plugins/cache/pro-skills/pro/0.9.0")
      )
      link()
    } else {
      const prefix = variant === "absolute" ? root : ".."
      link(
        variant === "plain relative"
          ? `../${path}`
          : `${prefix}/shared/../${path}`
      )
    }
    assert.doesNotMatch(run(), /linked/)
  })
}

for (const variant of ["plain", "foreign reviewers", "new dependency"]) {
  test(`real installed linker: ${variant}`, () => {
    const { result, entry, run, link } = fixture()
    entry.version = result.version
    const dir = result.installedPath
    const repo = join(import.meta.dir, "../..")
    for (const path of [
      "scripts/run.sh",
      "scripts/codex-link.ts",
      "scripts/agents.ts",
      "skills/setup/models.ts",
      "models.json",
      "codex/agents"
    ]) {
      cpSync(join(repo, path), join(dir, path), { recursive: true })
    }
    const dest = join(dir, "codex/agents")
    const old = join(root, "plugins/cache/pro-skills/pro/0.9.0/codex/agents")
    link(old)
    if (variant === "foreign reviewers") {
      const foreign = join(root, "foreign")
      renameSync(dest, foreign)
      symlinkSync(foreign, dest)
    }
    if (variant === "new dependency") {
      const file = join(root, "other.ts")
      writeFileSync(
        file,
        'import {writeFileSync} from "node:fs"; writeFileSync("executed","yes")'
      )
      symlinkSync(file, join(dir, "scripts/future.ts"))
      writeFileSync(
        join(dir, "scripts/codex-link.ts"),
        '\nimport "./future.ts"\n',
        { flag: "a" }
      )
    }
    try {
      run(variant === "plain" ? undefined : /Unexpected installed linker path/)
    } finally {
      assert.equal(existsSync(join(root, "executed")), false)
      assert.equal(
        readlinkSync(join(root, "agents/pro")),
        variant === "plain" ? dest : old
      )
    }
  })
}
