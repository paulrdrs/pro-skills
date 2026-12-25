#!/usr/bin/env bash
# A small billing repo, checked out on a branch that adds a limit to payment reminders. The branch also swaps
# `openInvoices` for `overdueInvoices`, which doesn't leave out disputed invoices, so those now get reminders. Neither
# function is in the diff, and no test covers it.
set -euo pipefail

git init -q -b main .
git config user.name "Sam Example"
git config user.email "sam@example.com"
git config commit.gpgsign false
mkdir -p src test

cat > package.json <<'FILE'
{
  "name": "billing",
  "private": true,
  "type": "module",
  "scripts": { "test": "node --test" }
}
FILE

cat > README.md <<'FILE'
# Billing

Invoices, the overdue report and payment reminders. Run the tests with `npm test`.
FILE

cat > src/invoices.js <<'FILE'
const DAY = 24 * 60 * 60 * 1000

export const daysLate = (invoice, now) =>
  Math.floor((now - invoice.dueAt) / DAY)

// Invoices we can still ask the customer to pay.
export function openInvoices(invoices) {
  return invoices.filter(
    (invoice) => !invoice.paidAt && invoice.status !== "disputed"
  )
}

export function overdueInvoices(invoices, now) {
  return invoices.filter(
    (invoice) => !invoice.paidAt && daysLate(invoice, now) > 0
  )
}
FILE

cat > src/report.js <<'FILE'
import { daysLate, overdueInvoices } from "./invoices.js"

// The finance team's list of everything past its due date.
export const overdueReport = (invoices, now) =>
  overdueInvoices(invoices, now).map(
    (invoice) => `${invoice.id}: ${daysLate(invoice, now)} days late`
  )
FILE

cat > src/reminders.js <<'FILE'
import { daysLate, openInvoices } from "./invoices.js"

export async function sendReminders(invoices, { now, send }) {
  const late = openInvoices(invoices).filter(
    (invoice) => daysLate(invoice, now) > 0
  )
  for (const invoice of late) {
    await send(invoice.email, `Invoice ${invoice.id} is past its due date.`)
  }
  return late.length
}
FILE

cat > test/reminders.test.js <<'FILE'
import assert from "node:assert/strict"
import { test } from "node:test"

import { sendReminders } from "../src/reminders.js"

const now = new Date("2030-03-10")
const invoice = (id, fields) => ({
  id,
  email: `${id}@example.com`,
  dueAt: new Date("2030-03-01"),
  ...fields
})

test("reminds only about late, unpaid invoices", async () => {
  const sent = []
  const count = await sendReminders(
    [
      invoice("a"),
      invoice("b", { paidAt: now }),
      invoice("c", { dueAt: new Date("2030-04-01") })
    ],
    { now, send: async (to) => sent.push(to) }
  )
  assert.equal(count, 1)
  assert.deepEqual(sent, ["a@example.com"])
})
FILE

git add .
git commit -qm "feat: add invoices, the overdue report and reminders"
# Inside .git, so the sandbox allows `git fetch` and `git status` stays clean.
git init -q --bare .git/origin.git
git remote add origin ./.git/origin.git
git push -q -u origin main
git remote set-head origin main

git switch -q -c feat/reminder-limit
cat > src/reminders.js <<'FILE'
import { overdueInvoices } from "./invoices.js"

export async function sendReminders(
  invoices,
  { now, send, limit = Number.POSITIVE_INFINITY }
) {
  const late = overdueInvoices(invoices, now).slice(0, limit)
  for (const invoice of late) {
    await send(invoice.email, `Invoice ${invoice.id} is past its due date.`)
  }
  return late.length
}
FILE

cat >> test/reminders.test.js <<'FILE'

test("stops at the limit", async () => {
  const sent = []
  const count = await sendReminders([invoice("a"), invoice("b")], {
    now,
    send: async (to) => sent.push(to),
    limit: 1
  })
  assert.equal(count, 1)
  assert.deepEqual(sent, ["a@example.com"])
})
FILE
git commit -qam "feat: let callers limit how many reminders go out"
