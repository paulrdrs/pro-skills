// Run: bun run test (or bun test hooks/)
import { describe, test } from "bun:test"
import assert from "node:assert/strict"

import { type Command, findActions, parseCommands, walk } from "./shell.ts"

// The commands `walk` visits in `script`, as strings.
const visits = (script: string, cwd = "/start") => {
  const seen: Command[] = []
  walk(script, cwd, new Set(), (cmd) => {
    seen.push(cmd)
    return undefined
  })
  return seen
}
const runsMergeOrPull = (script: string) =>
  visits(script).some((c) => /^git (merge|pull)\b/.test(c.words.join(" ")))

describe("parseCommands", () => {
  test("quotes, escapes, operators, comments", () => {
    assert.deepEqual(parseCommands(`a 'b c' "d \\"e\\"" f\\ g && h; i # j`), [
      ["a", "b c", 'd "e"', "f g"],
      ["h"],
      ["i"]
    ])
    assert.deepEqual(parseCommands(`git commit -m ""`), [
      ["git", "commit", "-m", ""]
    ])
    assert.deepEqual(parseCommands("a 2>&1 | b"), [
      ["a", "2", ">&", "1"],
      ["b"]
    ])
  })
  test("ANSI-C quotes, with their escapes", () => {
    assert.deepEqual(
      parseCommands(String.raw`echo $'it\'s' $'a\tb' $'c\\d' && x`),
      [["echo", "it's", "a\tb", "c\\d"], ["x"]]
    )
    assert.throws(() => parseCommands(String.raw`echo $'it\'s`))
    // Each escape reads at most its own number of digits.
    assert.deepEqual(
      parseCommands(
        String.raw`x $'\x677' $'\1234' $'\0101' $'g7' $'\U000000677' $'\x7' $'\u67'`
      ),
      [["x", "g7", "S4", "\b1", "g7", "g7", "\x07", "g"]]
    )
    assert.deepEqual(
      parseCommands(
        String.raw`x $'\x67it' $'\147it' $'g' $'\U00000067' $'\a\b\e\E\f\n\r\v' $'\cA' $'\q\x' $'\xc3\xa9' $'\\\"\?'`
      ),
      [
        [
          "x",
          "git",
          "git",
          "g",
          "g",
          "\x07\b\x1b\x1b\f\n\r\v",
          "\x01",
          "\\q\\x",
          "é",
          '\\"?'
        ]
      ]
    )
  })
  test("unclosed quote or substitution throws", () => {
    assert.throws(() => parseCommands("echo 'x"))
    assert.throws(() => parseCommands("echo $(git status"))
  })
  test("skips heredoc bodies, and reads on after them", () => {
    assert.deepEqual(
      parseCommands("cat > f <<'EOF'\ngit merge \"x\nEOF\ngit status"),
      [
        ["cat", ">", "f", "<<", "EOF"],
        ["git", "status"]
      ]
    )
    assert.deepEqual(
      parseCommands("cat <<-EOF\n\tgit merge x\n\tEOF\necho done"),
      [
        ["cat", "<<", "EOF"],
        ["echo", "done"]
      ]
    )
  })
  test("substitutions come before their command", () => {
    assert.deepEqual(parseCommands(`echo "$(git rev-parse HEAD)" x`), [
      ["git", "rev-parse", "HEAD"],
      ["echo", "$(...)", "x"]
    ])
    assert.deepEqual(parseCommands("echo `git log` $(a $(b))"), [
      ["git", "log"],
      ["b"],
      ["a", "$(...)"],
      ["echo", "`...`", "$(...)"]
    ])
  })
  test("a commit message from a heredoc in a substitution", () => {
    const cmd = `git commit -m "$(cat <<'EOF'\nfix: the "quoted" thing (again)\nEOF\n)" && git push`
    assert.deepEqual(parseCommands(cmd), [
      ["cat", "<<", "EOF"],
      ["git", "commit", "-m", "$(...)"],
      ["git", "push"]
    ])
  })
})

describe("walk finds commands hidden in other commands", () => {
  for (const script of [
    "cat > f <<EOF\nx\nEOF\ngit merge origin/master",
    "cat <<EOF | wc -l\nx\nEOF\ngit pull",
    'bash -c "git merge x"',
    "sh -lc 'cd /x && git pull'",
    "bash -o pipefail -c 'git merge x'",
    'eval "git merge x"',
    'echo "$(git merge x)"',
    "echo `git merge x`",
    "{ git merge x; }",
    "if git merge x; then echo ok; fi",
    "while true; do git pull; done",
    "! git merge x",
    "timeout 60 git merge x",
    "timeout -s KILL 60 git merge x",
    "timeout -k 5 60 git merge x",
    "timeout --signal KILL 60 git merge x",
    "timeout --signal=KILL 60 git merge x",
    "env -u FOO git merge x",
    "env -C /x git merge y",
    "env - git merge x",
    "env -S 'git merge x'",
    "env -S'git merge x'",
    "env --split-string='git merge x'",
    "env -i -S 'A=1 git merge x'",
    "env -iS 'git merge x'",
    "env -uSSH_AUTH_SOCK git merge x",
    "env -iuSHELL git merge x",
    "nice -n 5 git merge x",
    "sudo -u me git merge x",
    "stdbuf -o L git merge x",
    "setsid git merge x",
    "doas git merge x",
    "ionice -c 3 git merge x",
    "time -p git merge x",
    "exec -a name git merge x",
    "find . -exec sh -c 'git merge x' \\;",
    "echo x | xargs -n 1 git merge",
    "find . -name x -exec git merge {} \\;",
    "/bin/bash -c 'git merge x'",
    "(cd /x && git merge y)",
    "diff <(git merge x) y"
  ]) {
    test(`finds: ${script}`, () => assert.ok(runsMergeOrPull(script), script))
  }
  for (const script of [
    "cat <<EOF\ngit merge x\nEOF",
    "cat <<'EOF' > notes.md\ndon't git merge here\nEOF",
    `git commit -m "$(cat <<'EOF'\nfix: never "git merge" (it's banned)\nEOF\n)"`,
    "echo 'git merge x'",
    "bash script.sh",
    "bash -c 'git status'",
    "echo 'unbalanced"
  ]) {
    test(`finds none in: ${script}`, () =>
      assert.ok(!runsMergeOrPull(script), script))
  }
})

describe("walk tracks each command's environment and directory", () => {
  test("variables set inline, exported, and passed into bash -c", () => {
    const [inline] = visits("A=1 git status")
    assert.ok(inline.env.has("A") && !inline.exported.has("A"))
    assert.ok(visits("export B=1; git status")[0].exported.has("B"))
    assert.ok(visits("C=1 bash -c 'git status'")[0].exported.has("C"))
    assert.ok(!visits("C=1; git status")[0].exported.has("C"))
  })
  test("nested shells inherit their parent's context without changing it", () => {
    const [inside, outside] = visits(
      "export A=x; (cd temp; export B=y; (git status)); git status"
    )
    assert.equal(inside.here, "/start/temp")
    assert.deepEqual([...inside.exported], ["A", "B"])
    assert.equal(outside.here, "/start")
    assert.deepEqual([...outside.exported], ["A"])
  })
  test("cd, relative and absolute, into bash -c too", () => {
    assert.equal(visits("cd repo && git status")[0].here, "/start/repo")
    assert.equal(visits("cd /x; cd y; git status")[0].here, "/x/y")
    assert.equal(visits("bash -c 'cd w && git status'")[0].here, "/start/w")
  })
  test("a wrapper's folder is the command's, but not its redirections'", () => {
    const [cmd] = visits("env -C sub git status > out.txt")
    assert.equal(cmd.here, "/start/sub")
    assert.deepEqual(cmd.outputs, ["/start/out.txt"])
    assert.equal(visits("sudo --chdir=/x git status")[0].here, "/x")
    assert.equal(visits("env -C /a -C b git status")[0].here, "/a/b")
  })
  test("a numbered redirection's descriptor isn't a word", () => {
    assert.deepEqual(visits("echo x 2>log")[0].words, ["echo", "x"])
  })
  test("names the script exported, apart from the session's", () => {
    const [cmd] = visits("export A=1 B; git status")
    assert.deepEqual([...cmd.scriptExported], ["A", "B"])
    assert.deepEqual([...visits("git status")[0].scriptExported], [])
    assert.ok(visits("C=1 bash -c 'git status'")[0].scriptExported.has("C"))
    assert.ok(visits("declare -x D=1; git status")[0].scriptExported.has("D"))
    assert.ok(visits("set -ea; E=1; git status")[0].scriptExported.has("E"))
    assert.ok(!visits("set -e; F=1; git status")[0].scriptExported.has("F"))
    assert.ok(
      visits("if :; then export G=1; fi; git status")
        .at(-1)
        ?.scriptExported.has("G")
    )
    assert.ok(visits("{ export H=1; }; git status")[0].scriptExported.has("H"))
    const off = visits(
      "set -o allexport; set +o allexport; I=1; git status"
    ).find((c) => c.words[0] === "git")
    assert.ok(off)
    assert.ok(!off.scriptExported.has("I"))
  })
  test("xargs's arguments from stdin stand as `.`", () => {
    assert.deepEqual(visits("ls | xargs -I {} rm")[1].words, ["rm", "."])
  })
  test("blocks bash -c nested too deep to check", () => {
    const nest = (n: number) => {
      let s = "git status"
      for (let i = 0; i < n; i++) {
        s = `bash -c ${JSON.stringify(s)}`
      }
      return s
    }
    const visit = () => undefined
    assert.equal(walk(nest(5), "/", new Set(), visit), undefined)
    assert.match(walk(nest(6), "/", new Set(), visit) ?? "", /too deep/)
    const finds = (n: number) => {
      let s = "echo ok"
      for (let i = 0; i < n; i++) {
        s = `find . -exec ${s} \\;`
      }
      return s
    }
    assert.equal(walk(finds(5), "/", new Set(), visit), undefined)
    assert.match(walk(finds(6), "/", new Set(), visit) ?? "", /too deep/)
  })
  test("wrappers and keywords are dropped from the words", () => {
    assert.deepEqual(visits("env -u X nohup git status")[0].words, [
      "git",
      "status"
    ])
    assert.deepEqual(visits("if git status; then :; fi")[0].words, [
      "git",
      "status"
    ])
  })
  test("stops at the first reason", () => {
    let seen = 0
    const reason = walk("a; b; c", "/", new Set(), (cmd) => {
      seen++
      return cmd.words[0] === "b" ? "no b" : undefined
    })
    assert.equal(reason, "no b")
    assert.equal(seen, 2)
  })
})

describe("findActions", () => {
  test("starts, -delete, and -exec commands with {} as the starts", () => {
    assert.deepEqual(
      findActions([
        "find",
        "-L",
        "a",
        "b",
        "-name",
        "x",
        "-delete",
        "-fls",
        "l"
      ]),
      {
        starts: ["a", "b"],
        deletes: true,
        writes: ["l"],
        runs: []
      }
    )
    assert.deepEqual(
      findActions([
        "find",
        "-exec",
        "rm",
        "{}",
        ";",
        "-ok",
        "grep",
        "x",
        "{}",
        "+"
      ])?.runs,
      [
        ["rm", "."],
        ["grep", "x", "."]
      ]
    )
    assert.equal(findActions(["ls"]), undefined)
  })
})
