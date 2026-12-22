---
type: implementation-plan
title: "VaultView: pair the lines of a modified diff block by similarity"
description: "Replace position-based pairing inside modified blocks with a similarity alignment (weighted LCS over word-overlap scores), JetBrains-style."
tags: [Plan, Software, Diff]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: pair the lines of a modified diff block by similarity

## Objective

`parseUnifiedDiff` (`frontend/src/lib/diff-model.ts`, `flush()`) pairs `removed[i]` with `added[i]` inside a modified block. When a line is inserted above an edited line, unrelated lines end up side by side, and their word highlights mislead. Two corpus cases show it:

- `code-ts-refactor`: `export function loadConfig` is paired with the new helper's first line instead of with `export function readConfig`.
- `insert-above-edit`: `First paragraph.` is paired with the inserted sentence instead of with its revision.

This is gap 2 of [the diff-viewer test coverage plan](2026-12-22-diff-viewer-test-coverage.md), recorded there as an `it.todo`.

Goal: similar lines line up side by side, and inserted or dropped lines get filler on the other side, as in JetBrains IDEs.

## Design

All changes are in `diff-model.ts`.

1. **Score a pair.** `lineSimilarity` takes the `diffWordsWithSpace(old, new)` parts.
   - Score = `2 × shared non-whitespace chars / (non-whitespace chars of old + new)`, from 0 to 1.
   - Identical texts score 1. Two different whitespace-only lines score 0.
   - The parts are kept for the chosen pair, so word segments don't run the diff a second time (`segmentsFrom`). `wordSegments` keeps its export and its behaviour.
2. **Align.** A weighted LCS runs over `removed × added`.
   - `dp[i][j] = max(dp[i-1][j], dp[i][j-1], dp[i-1][j-1] + s)`. The diagonal is allowed only when `s ≥ 0.5` (`SIMILARITY_THRESHOLD`).
   - The backtrack prefers the diagonal on ties.
   - The result is an ordered list of anchor pairs that never cross, so both sides keep their order.
3. **Between anchors**, leftover old and new lines pair by position, as before. Only the surplus on the longer side gets filler.
   - So an unrelated one-for-one rewrite (`a` → `A`, `if (!parsed.name) …` → `requireName(parsed);`) stays on one row instead of splitting into a deleted row and an added row.
   - A weak match such as `status: draft` → `status: published` still pairs.
4. **Cost guard.** A block with more than 2,500 line pairs (`MAX_ALIGN_CELLS`, which is 50×50) falls back to positional pairing.

Every row still belongs to its one block, and each side's lines are emitted once and in order. So both columns still rebuild both files, and block ids stay contiguous.

Expected results on the corpus:

| Case | Modified rows (old / new) |
| --- | --- |
| insert-above-edit | `—` / inserted sentence; `First paragraph.` / `First paragraph, revised.` |
| code-ts-refactor, block 1 | four `—` / helper lines, then `loadConfig` / `readConfig` |
| delete-and-edit | `2` / `—`, `3` / `—`, `4` / `2` |
| code-json-edit | `port` / `port`, `debug` / `—`, `tags` / `tags`, `—` / `theme` |

## Out of scope

- Moving lines between blocks, or detecting moved lines.
- Character-level (rather than word-level) highlighting.

## Steps

1. This plan.
2. Alignment in `diff-model.ts`.
3. Tests:
   - The `it.todo` becomes a real test, and shape tests are added for `code-ts-refactor` and `code-json-edit`.
   - Hand-written parser cases: insert above an edit, a 1:1 rewrite, order without crossings, the fallback above the cap, and a time budget.
   - The `diff-view.test.tsx` filler test pinned the old pairing and is updated to the new one.
4. Update the `code-ts-refactor` screenshot baselines (`bun run test:e2e:update`) and check them by eye.
5. Docs: `TASKS.md` Phase 3j, `DESIGN.md`, and the coverage plan's open-items note.

## Verification

- `bun run test`: the former todo passes and every corpus invariant still passes.
- `bun run typecheck` is clean.
- `bun run test:e2e` passes after the baselines are updated. Only the two `code-ts-refactor` PNGs change.

## Results (2026-12-22)

- Implemented as designed in `diff-model.ts`. The new pieces are `lineSimilarity`, `alignBlock`, `segmentsFrom`, `SIMILARITY_THRESHOLD = 0.5` and `MAX_ALIGN_CELLS = 2500`. The four corpus cases pair as the table above shows.
- Test results:
  - The `it.todo` is now a passing test, and there are no todos left.
  - 8 new parser tests and 2 new corpus shape tests were added.
  - `diff-view.test.tsx`'s filler test now expects `2/—, 3/—, 4/2`.
  - `bun run test`: 579 pass, 0 fail. Typecheck is clean. `bun run test:e2e`: 10 pass.
- The insert-above-edit revision only adds words (`, revised`), so its left line has no changed segment. The test asserts that.
- Screenshots:
  - The old baselines **passed** against the new rendering, because `maxDiffPixelRatio: 0.01` in `playwright.config.ts` tolerates a few moved rows on this mostly empty capture. Plain `--update-snapshots` only rewrites failing shots, so the baselines were refreshed with `bun e2e/run.ts --update-snapshots=all -g screenshots`.
  - Only the two `code-ts-refactor` PNGs changed, and both were checked by eye.
  - Side by side: `loadConfig` is beside `readConfig`, and the helper lines are against filler.
  - Unified: the helper lines no longer get word highlights.
