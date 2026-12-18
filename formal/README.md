# Formal models

Machine-checked models of parts of the sync code. Each folder has its own
README with the model, the theorems in plain English and any findings.

| Model                         | Code                                  | What it covers                                                       |
| ----------------------------- | ------------------------------------- | -------------------------------------------------------------------- |
| [`lean/hlc`](lean/hlc/)       | `packages/crdt/src/crdt/timestamp.ts` | Hybrid logical clock: monotonicity, uniqueness, bounds, string order |
| [`lean/merkle`](lean/merkle/) | `packages/crdt/src/crdt/merkle.ts`    | Merkle trie: hash invariants, `diff` soundness, pruning              |

[`models.json`](models.json) maps each modelled file to its model folder. A
pre-commit check (`bin/check-formal-models.mts`) blocks a commit that stages
a modelled file without staging anything in its model folder. Check the model
and, if it needs no update, commit with `FORMAL_REVIEWED=1`.
