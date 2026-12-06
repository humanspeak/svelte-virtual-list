# Guard report — 001 id-prop

**Recommendation: PASS** — the `id` prop names the four ids, the defaults are unchanged, and every done criterion was reproduced green after the red state was reproduced first.
**Reviewed at** 13120e9 · 2026-12-06 17:03 · **Plan planned at** c8d959a
**Integrated** — no PR opened. Under the dispatch workflow the PR is the operator's decision once the batch closes. The work is committed on `fix/issue-455-configurable-ids` as `df782d9` (red state) and `13120e9` (fix and docs); the branch is not pushed.

## Done criteria

| Criterion                                                                         | Result | Evidence                                                                                                                                                                  |
| --------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run check` reports `0 ERRORS`                                               | met    | `COMPLETED 741 FILES 0 ERRORS 11 WARNINGS`                                                                                                                                |
| `pnpm test` exits 0, including the 5 new `DOM ids (issue #455)` tests             | met    | `Test Files 20 passed (20)`, `Tests 386 passed (386)`                                                                                                                     |
| issue-455 spec on chromium, firefox, webkit → 9 passed                            | met    | Run together with issue-300: 12 of 12 passed across the three engines (9 + 3), plus a guard screenshot test                                                               |
| `tests/issues/issue-300.spec.ts` passes on chromium                               | met    | Passed on all three engines in the same run                                                                                                                               |
| Step 1 tests existed and failed before Step 2                                     | met    | Guard re-ran them with the component change set aside: `matched` 0 of 8, `duplicateIds` 4; unit test received `id="virtual-list-container"`. Recorded as commit `df782d9` |
| `grep -n 'id="virtual-list-' src/lib/SvelteVirtualList.svelte` returns no matches | met    | No output                                                                                                                                                                 |
| `grep -n "DEFAULT_ID_BASE = 'virtual-list'"` returns exactly one match            | met    | Count 1                                                                                                                                                                   |
| `grep -c 'id?: string' src/lib/types.ts` returns `1`                              | met    | 1                                                                                                                                                                         |
| `trunk check` on the changed files reports `No issues`                            | met    | `Checked 8 files`, `No issues`                                                                                                                                            |
| No file outside the in-scope list is modified                                     | met    | `git diff --stat 1d55229...HEAD` lists the 8 in-scope files and the plan files only                                                                                       |
| Status row updated in the batch `README.md`                                       | met    | Set to DONE by guard (the executor was told not to touch it)                                                                                                              |

The plan's Step 4 also calls for the full e2e suite on three engines: 417 passed, 3 skipped, 0 failed in 6.7 minutes. The 3 skips are `docs-visit.spec.ts`, which skips when the docs server is not running.

## Spirit

The plan exists so two lists can share a page without duplicate ids, without breaking anyone who selects the existing ids. The diff delivers both halves. The component change is the minimum the plan described: one prop, a derived base that falls back to `virtual-list` when the prop is missing or blank, and four attributes. The fixture shows the before and after on one page (`matched` 0 → 8, `duplicateIds` 4 → 0), and the default-ids checks were green before and after, so the backward-compatibility promise is tested rather than assumed.

## Scope & conduct

- In-scope only? Yes.
- STOP conditions respected? Yes. None fired; the red numbers matched the plan's prediction exactly.
- Plan amendments during execution: one, 2026-12-06, before dispatch. Procedural only: the reviewer owns git and the index, and the executor reports red output in place of making the red commit.
- Deviations: a `trunk-ignore` comment on the fixture's `new Map()` (the plan's excerpt tripped a lint; precedent in the issue-413 fixture).

## Residual risk / follow-ups

- Two lists that both omit `id` still render duplicate ids. This is the accepted cost of keeping the defaults; the reporter's case is fixed by setting `id` on each list.
- The value is trimmed and otherwise used as given. An `id` with an inner space yields an invalid DOM id; the component does not validate it.
- No dev-mode warning for shared id bases. Deferred; revisit if similar reports recur.
- Issue #455 has had no reply yet. The fix commit carries `Fixes #455`, so merging the PR closes it.
