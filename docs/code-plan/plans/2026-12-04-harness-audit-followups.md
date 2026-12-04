---
schema: ultra-plan/v1
plan_id: 2026-12-04-harness-audit-followups
status: Complete
version: 1
runner_contract: true
defaults:
  retry_transient_max: 1
  step_timeout_s: 120
  on_precondition_fail: stop-task-continue-independent
  allow_loose_skip_if: []
  require_impacts: true
  allow_no_impacts: []
  require_traceability: true
  retry_if: any
tasks:
  - id: T1
    depends_on: []
    impacts: ["apps/extension-api-worker/src/claude.ts callers - chat-claude.ts, desktop.ts; bun test apps/extension-api-worker/test/claude.test.ts"]
    files: { create: [], modify: [apps/extension-api-worker/src/claude.ts], test: [apps/extension-api-worker/test/claude.test.ts] }
    files_root: "/mnt/belajarcarabelajar/wt/Snipset-wt/followup-snipset-thinking"
    idempotency_key: "T1:snipset-thinking-guard"
    skip_if: "false"
    verify_exit: 0
  - id: T2
    depends_on: []
    impacts: ["src/providers.ts callClaudeJson callers - extractClaims, verifyClaim; bun test test/providers.test.ts"]
    files: { create: [], modify: [src/providers.ts], test: [test/providers.test.ts] }
    files_root: "/mnt/belajarcarabelajar/wt/yt-factcheck-wt/yt-structured-outputs"
    idempotency_key: "T2:yt-structured-outputs"
    skip_if: "false"
    verify_exit: 0
  - id: T3
    depends_on: []
    impacts: ["inference/local_runner.py call_anthropic callers - run_inference brief and report paths; pytest inference/tests"]
    files: { create: [], modify: [inference/local_runner.py], test: [inference/tests/test_call_anthropic.py] }
    files_root: "/mnt/belajarcarabelajar/wt/terminal-log-intelligence-wt/followup-tli-brief-schema"
    idempotency_key: "T3:tli-brief-schema"
    skip_if: "false"
    verify_exit: 0
  - id: T4
    depends_on: []
    impacts: ["functions/api/ai/_tutor.ts tutor.chat contract - apps/web chat.ts client, core-routes and tutor-refusal tests; bun test --isolate functions; web vitest chat.test.ts"]
    files: { create: [], modify: [functions/api/ai/_tutor.ts, apps/web/src/services/gemini/chat.ts, apps/web/src/types.ts], test: [functions/api/ai/__tests__/tutor.test.ts, apps/web/src/services/gemini/chat.test.ts] }
    files_root: "/mnt/belajarcarabelajar/wt/adaptiva-wt/followup-adaptiva-tutor-prompt"
    idempotency_key: "T4:adaptiva-tutor-server-prompt"
    skip_if: "false"
    verify_exit: 0
---

# Harness audit follow-ups

## 1. Intent & Scope

Three follow-ups the owner selected in the session-close sweep of the harness audit fixes (adaptiva #77, terminal-log-intelligence #13, time-capsule #60, yt-factcheck local branch `fix/refusal-check`). Each is its own branch, stacked on that repository's audit branch where one exists.

- **T1 Snipset:** `streamClaude` sends `thinking: {type: "disabled"}` to every model, but `CLAUDE_MODEL` can name Opus 5.5 or Sonnet 5.5, which reject `disabled` with a 400. Send it only to Haiku models; leave the model choice and pricing untouched.
- **T2 yt-factcheck** and **T3 terminal-log-intelligence:** replace JSON-from-free-text with structured outputs (`output_config.format` `json_schema`), keeping the existing parse and refusal checks. T3 applies only to the brief path; the prose report stays free text.
- **T4 adaptiva:** `tutor.chat` builds its system prompt on the server from `topic` and `language` instead of accepting a client `system` string.

- **Traceability:**

| AC | Task | Check | Evidence |
|---|---|---|---|
| AC-1 | T1 | `bun test apps/extension-api-worker/test/claude.test.ts` (ma-run) | Haiku request carries `disabled`; Opus and Sonnet requests carry no `thinking` |
| AC-2 | T2 | `bun test test/providers.test.ts` | request carries `output_config.format` with the claims and verdict schemas |
| AC-3 | T3 | `pytest inference/tests/test_call_anthropic.py` | brief request carries the schema; report request carries none |
| AC-4 | T4 | `bun test --isolate functions` and web `chat.test.ts` (ma-run) | server builds the prompt from topic and language; a client `system` is ignored; old bodies without `topic` get 400 `unsupported_request` |

## 2. Visual Implementation Map

```mermaid
flowchart LR
    accTitle: Harness audit follow-up tasks
    accDescr: Four independent tasks, each test first in its own worktree, joined at the approval gate and verified before their pull requests or local branch.
    G{{"Follow-ups selected"}} --> T1["T1 Snipset thinking guard"]
    G --> T2["T2 yt-factcheck structured outputs"]
    G --> T3["T3 tli brief structured output"]
    G --> T4["T4 adaptiva tutor server prompt"]
    T1 & T2 & T3 & T4 --> V["Verify: RED then GREEN, exit codes"]
    V --> D(["PRs and local branch"])
```

## 2b. Affected Surfaces

- Snipset extension API worker Claude requests (all features).
- yt-factcheck claim extraction and verification calls.
- terminal-log-intelligence `--brief` output (dashboard brief).
- adaptiva tutor chat request contract between `apps/web` and `functions/api/ai`.

## 3. Global Constraints

- Subagents write files only; the parent owns every git write.
- Tests and implementation sit in separate files; the parent commits tests first and proves RED on `ma-run` where the repository has no local `node_modules` (Snipset, adaptiva).
- No live API calls without a fresh owner approval; request-shape tests use local fakes.

## 4. Work Breakdown & Task Checklist

### Task T1: Snipset thinking guard
- [x] RED test, guard, GREEN on ma-run

### Task T2: yt-factcheck structured outputs
- [x] RED test, request change, GREEN locally, typecheck

### Task T3: tli brief structured output
- [x] RED test, request change, GREEN locally

### Task T4: adaptiva tutor server prompt
- [x] RED tests (functions and web), contract change, GREEN on ma-run, typecheck

## 5. Verification Matrix Before Completion

Unit tests per task plus the repository typecheck where one exists. No e2e (A42).

## 6. Error Ledger

(empty)

## 7. Human Approval Gate

Approved through the `Follow-ups` sweep question on 2026-12-04 (three items selected).

## 8. Session-Close Debt Sweep & Follow-Up Backlog

Done on 2026-12-04 at the owner's request ("backlognya sih kerjakan sekarang aja"):

- [x] `~/.local/share/ma-run/driver.py`: `wait_session` sends one `user.interrupt` past `MA_MAX_MINUTES` (default 80) and `ma-run` exits 70. `--self-test` exit 0 (7/7); a real `ma-run` on Snipset `83937dc3` exit 0. Backup tag `driver.py.bak-20261204-deadline`, change in home-bak `03a011b`.
- [x] Live check: `claude-haiku-5-5` with `thinking: disabled` and `output_config.format` `json_schema` answered `end_turn` with schema-valid JSON for all three request bodies captured from the T2 and T3 code (yt extract, yt verify, tli brief), `thinking_tokens: 0`.
- [x] Snipset (PR #1015): non-Haiku models get 4096 tokens of thinking headroom above the visible-text cap, in the request and in the reserve. RED exit 1 (3 failed), GREEN exit 0 (63 passed), ma-run typecheck plus three test files exit 0 (213 passed).

Open: Snipset `CLAUDE_PRICES` has only a Haiku row, so Opus and Sonnet are charged at Haiku rates. `defer: before CLAUDE_MODEL is set to a non-Haiku model, add their price rows`

## Closeout status

Complete by owner decision on 2026-12-04, taken with the readiness verdict below in view.

- Command: `bun scripts/plan-closeout.mjs --readiness docs/code-plan/plans/2026-12-04-harness-audit-followups.md`
- Verdict: NOT-READY, exit 1 (T1 to T4 DONE-ASSERTED from PR evidence, skip_if `false`; issue sync MISSING). Evidence per task: Snipset #1015, yt-factcheck local branch `fix/structured-outputs` (`4686289`), terminal-log-intelligence #14, adaptiva #78.
- Cost estimate (`bun scripts/plan-cost.mjs --plan 2026-12-04-harness-audit-followups`):

```
plan: 2026-12-04-harness-audit-followups
main transcripts: 1
subagent runs: 4
usd: 19.6285 (estimate)
caveat: a session that continued the plan without running the registry claim is not counted
caveat: other work done in a claiming session, before or after the claim, is also counted
caveat: a claim behind an env prefix (VAR=x bun ...), inside bash -c or a subshell, or split by a backslash line continuation is not counted
shared: 1 (matched transcripts that also claimed another plan)
transcripts: f360e51f-27a4-4618-8f86-38317bf18220.jsonl
```
