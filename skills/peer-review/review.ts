// Review comments for a PR: check their anchors against the diff, and build the review's payload.
//
//   bun --config=/dev/null --no-env-file review.ts check <pr.diff> <drafts.json>
//       Prints each draft's anchor with whether GitHub can take an inline comment there (a line inside one of the
//       diff's hunks, on the new side), and warns about any paragraph over 40 words. Exits 1 if an anchor can't
//       take a comment; a long paragraph only warns.
//   bun --config=/dev/null --no-env-file review.ts payload <drafts.json> <head sha> <APPROVE|COMMENT|REQUEST_CHANGES> [body.txt]
//       Prints JSON for the approved review. Follow references/github-cli.md for host and account checks. Supply body.txt
//       for COMMENT and REQUEST_CHANGES. Keep individual findings inline.
//
// drafts.json: [{"path": "src/...", "line": 12, "body": "..."}], paths from the repo root, lines at the PR head.

import { readFileSync } from "node:fs"

export type Draft = { path: string; line: number; body: string }
export type Verdict =
  | "ok"
  | "file not in the diff"
  | "line outside the diff's hunks"

const EVENTS = ["APPROVE", "COMMENT", "REQUEST_CHANGES"] as const
export type ReviewEvent = (typeof EVENTS)[number]

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/

// Git appends a tab after paths containing spaces. In quoted paths, octal
// escapes encode individual bytes, so decode UTF-8 only after unescaping.
function diffPath(header: string): string {
  const path = header.split("\t", 1)[0]
  if (!path.startsWith('"') || !path.endsWith('"')) {
    return path
  }
  const escapes: Record<string, string> = {
    a: "\x07",
    b: "\b",
    t: "\t",
    n: "\n",
    v: "\v",
    f: "\f",
    r: "\r"
  }
  const bytes = Buffer.from(path.slice(1, -1)).toString("latin1")
  const decoded = bytes.replace(
    /\\([0-7]{3}|[abtnvfr"\\])/g,
    (_, code: string) =>
      code.length === 3
        ? String.fromCharCode(Number.parseInt(code, 8))
        : (escapes[code] ?? code)
  )
  return Buffer.from(decoded, "latin1").toString("utf8")
}

/** The new-side lines inside each file's hunks: added lines and context lines. */
export const commentableLines = (diff: string): Map<string, Set<number>> => {
  const lines = new Map<string, Set<number>>()
  let file: Set<number> | undefined
  let n = 0
  let previous = ""
  let inHunk = false

  for (const row of diff.split("\n")) {
    const isHeader =
      !inHunk && row.startsWith("+++ ") && previous.startsWith("--- ")
    previous = row

    if (row.startsWith("diff --git ")) {
      file = undefined
      inHunk = false
    } else if (isHeader) {
      // `+++ /dev/null` is a deleted file: nothing to comment on.
      const path = diffPath(row.slice(4))
      file = path.startsWith("b/") ? new Set() : undefined
      if (file) {
        lines.set(path.slice(2), file)
      }
    } else if (file && HUNK.test(row)) {
      inHunk = true
      n = Number(HUNK.exec(row)?.[1])
    } else if (file && inHunk && (row.startsWith("+") || row.startsWith(" "))) {
      file.add(n)
      n += 1
    }
  }
  return lines
}

export const verdictFor = (
  lines: Map<string, Set<number>>,
  draft: Pick<Draft, "path" | "line">
): Verdict => {
  const file = lines.get(draft.path)
  if (!file) {
    return "file not in the diff"
  }
  return file.has(draft.line) ? "ok" : "line outside the diff's hunks"
}

export const MAX_PARAGRAPH_WORDS = 40

/** The word counts of a comment's paragraphs (blank-line separated) that run over `MAX_PARAGRAPH_WORDS`. */
export const longParagraphs = (body: string): number[] =>
  body
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.split(/\s+/).filter(Boolean).length)
    .filter((words) => words > MAX_PARAGRAPH_WORDS)

const isEvent = (event: string): event is ReviewEvent =>
  (EVENTS as readonly string[]).includes(event)

export const payloadFor = (
  drafts: Draft[],
  head: string,
  event: string,
  body?: string
) => {
  if (!isEvent(event)) {
    throw new Error(`event must be one of ${EVENTS.join(", ")}`)
  }
  const summary = body?.trim()
  if (event !== "APPROVE" && !summary) {
    throw new Error(`${event} requires a non-empty review body`)
  }
  return {
    ...(summary ? { body: summary } : {}),
    commit_id: head,
    event,
    comments: drafts.map(({ path, line, body }) => ({
      path,
      line,
      side: "RIGHT",
      body
    }))
  }
}

const readDrafts = (file: string): Draft[] =>
  JSON.parse(readFileSync(file, "utf8"))

const USAGE =
  "usage: review.ts check <pr.diff> <drafts.json> | payload <drafts.json> <head sha> <event> [body.txt]"

const main = (args: string[]): number => {
  const [command, ...rest] = args

  if (command === "check" && rest.length === 2) {
    const [diffFile, draftsFile] = rest as [string, string]
    const lines = commentableLines(readFileSync(diffFile, "utf8"))
    let bad = 0
    for (const draft of readDrafts(draftsFile)) {
      const verdict = verdictFor(lines, draft)
      if (verdict !== "ok") {
        bad += 1
      }
      const long = longParagraphs(draft.body)
      const warning = long.length
        ? `  (warning: paragraph of ${long.join(", ")} words; keep each under ${MAX_PARAGRAPH_WORDS})`
        : ""
      console.log(`${draft.path}:${draft.line}  ${verdict}${warning}`)
    }
    return bad ? 1 : 0
  }

  if (command === "payload" && (rest.length === 3 || rest.length === 4)) {
    const [draftsFile, head, event, bodyFile] = rest
    const body = bodyFile ? readFileSync(bodyFile, "utf8") : undefined
    console.log(
      JSON.stringify(
        payloadFor(readDrafts(draftsFile), head, event, body),
        null,
        2
      )
    )
    return 0
  }

  console.error(USAGE)
  return 2
}

if (import.meta.main) {
  try {
    process.exit(main(process.argv.slice(2)))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(2)
  }
}
