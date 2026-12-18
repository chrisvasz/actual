# Formal models

Machine-checked models of parts of the sync code: Lean 4 proofs and a TLA+
specification checked with TLC. Each folder has its own README with the
model, what it proves or checks in plain English, and any findings.

| Model                         | Code                                                                                | What it covers                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [`lean/hlc`](lean/hlc/)       | `packages/crdt/src/crdt/timestamp.ts`                                               | Hybrid logical clock: monotonicity, uniqueness, bounds, string order                     |
| [`lean/merkle`](lean/merkle/) | `packages/crdt/src/crdt/merkle.ts`                                                  | Merkle trie: hash invariants, `diff` soundness, pruning                                  |
| [`tla/sync`](tla/sync/)       | `loot-core/src/server/sync/index.ts`, `sync-server/src/sync-simple.js`, `merkle.ts` | Multi-client sync, checked with TLC: convergence, `diff` skips, non-canonical timestamps |

[`models.json`](models.json) maps each modelled file to its model folders. A
pre-commit check (`bin/check-formal-models.mts`) blocks a commit that stages
a modelled file without staging anything in each of its model folders. Check
the model and, if it needs no update, commit with `FORMAL_REVIEWED=1`.
