# GitHub CLI fallback

Use only for operations the connected tools cannot perform. Check `gh auth status --hostname "$host"`
for the target account first. Never print tokens. If needed, offer the [installation instructions](https://cli.github.com/)
and have the user run `gh auth login --hostname <host> --web`.

Run from the trusted scratchpad. In each shell, set `host` (including `github.com`), `account` (login),
`repo` (`owner/repo`) and `n` (PR number) from the verified target. Stop on any missing or mismatched
value. Keep that target with the drafts. Never infer it from the shell's default host.

## Read

```sh
login=$(gh api --hostname "${host:?}" user --jq .login) && test "$login" = "${account:?}" &&
  gh pr view "${n:?}" --repo "$host/${repo:?}" --json title,author,isDraft,baseRefName,baseRefOid,headRefOid,body,commits,files &&
  gh pr diff "$n" --repo "$host/$repo" --color never > pr.diff
```

## Post and verify

After the approval and anchor checks in the skill, set `base_sha` and `head_sha` to the approved revisions.
Recheck the account and both revisions before sending the prepared review once.

```sh
login=$(gh api --hostname "${host:?}" user --jq .login) && test "$login" = "${account:?}" &&
  revisions=$(gh pr view "${n:?}" --repo "$host/${repo:?}" --json baseRefOid,headRefOid --jq '.baseRefOid + " " + .headRefOid') &&
  test "$revisions" = "${base_sha:?} ${head_sha:?}" &&
  gh api --hostname "$host" -X POST "repos/$repo/pulls/$n/reviews" --input review.json --jq '{id,state,html_url}'
```

Set `id` to the returned numeric review ID. If the result was uncertain, list reviews on the same host
and account first to locate the submission. Never retry while the outcome is uncertain.

```sh
login=$(gh api --hostname "${host:?}" user --jq .login) && test "$login" = "${account:?}" &&
  gh api --hostname "$host" --paginate "repos/${repo:?}/pulls/${n:?}/reviews/${id:?}/comments" --jq '.[] | {path,line,original_line,body}'
```
