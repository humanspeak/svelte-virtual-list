# Guard log — 001 id-prop

## Checkpoint 1 — 2026-12-06 16:35 — PLAN AMENDED

5c9dbfa · pre-flight, no executor work yet

- Baseline: `origin/main` moved `c8d959a` → `1d55229` (PR #456). `git diff --stat c8d959a..origin/main` over the plan's in-scope files is empty, so the baseline stands. The branch was fast-forwarded to `1d55229`.
- Amendment: added a dated revision note. The plan told the executor to commit twice, update the batch README and work on a named branch; under dispatch the reviewer owns git and the index. The note also requires the executor to paste the verbatim Step 1 red output in its report, in place of the red commit.
- Action: plan amended before dispatch (procedural only; no change to scope, steps or done criteria). Executor: Opus subagent, working in the main tree.

## Checkpoint 2 — 2026-12-06 17:03 — ON TRACK

13120e9 · final close-out (red state committed at df782d9, fix at 13120e9)

- Diff matches the plan exactly: one destructured prop, two declarations and four attribute changes in `src/lib/SvelteVirtualList.svelte`; the type in `src/lib/types.ts`; 5 unit tests; the fixture and spec; three doc edits. `git diff --stat 1d55229...HEAD` lists only in-scope files plus the plan files.
- Red reproduced by guard with the component change set aside (`git stash` of that one file, restored after): unit test `derives the four ids from the id prop` failed with `Received: id="virtual-list-container"`; fixture spec on chromium failed with `matched` 0 of 8 and `duplicateIds` 4; the default-ids test passed.
- Green reproduced by guard: `pnpm run check` 0 errors; `pnpm test` 386 of 386; issue-455 and issue-300 specs on chromium, firefox and webkit 12 of 12; full e2e on three engines 417 passed, 3 skipped (`docs-visit.spec.ts`, which skips without the docs server).
- Tests assert real behavior: the unit tests locate elements by `data-testid` and compare the `id` attribute; the fixture locates custom-id parts by `data-testid`, so its check does not depend on the id under test.
- Deviation, accepted: the executor added a `trunk-ignore(eslint/svelte/prefer-svelte-reactivity)` comment above the plan's `new Map()` in the fixture. The plan's code triggered that lint; the same ignore exists in `src/routes/tests/issues/issue-413/+page.svelte`. This is a plan defect in an excerpt, fixed in scope.
- Deviation, accepted: the executor ran `pnpm run test:only <file>`, which the plan lists as a one-file command but which runs all 20 unit files. Harmless; noted for future plans.
- No tampering: plan, README and guard files untouched by the executor.
- Action: PASS. Snapshot committed as two commits to preserve red-then-green history. README row set to DONE and batch retired by guard. No PR opened; that is the operator's next decision under the dispatch workflow.
