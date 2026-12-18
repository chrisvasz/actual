# Merkle trie: a Lean 4 model and proofs

A Lean 4 model of the sync anti-entropy trie in
[`packages/crdt/src/crdt/merkle.ts`](../../../packages/crdt/src/crdt/merkle.ts), with
machine-checked proofs of its hash invariants, of what `diff` guarantees, and of the ways
pruning weakens those guarantees.

```sh
cd formal/lean/merkle
lake build          # Lean v4.37.1 (see lean-toolchain); core Lean only, no Mathlib
```

The build has no `sorry` and no warnings. The theorems use only the standard axioms
(`propext`, `Quot.sound`, `Classical.choice`), and there is no `native_decide`. Every
concrete counterexample is checked by kernel evaluation (`decide`).

| File                   | Contents                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `Merkle/Basic.lean`    | The model: `Trie`, `insertKey`/`insert`, `build`, `prune`, `keyToTimestamp`, `diff`                     |
| `Merkle/Hash.lean`     | Theorems 1 and 2 (hash invariant, order independence), double inserts, the root invariant under pruning |
| `Merkle/Prune.lean`    | Theorem 3 (prune preserves hashes)                                                                      |
| `Merkle/Diff.lean`     | Theorem 4 (`diff` soundness and progress)                                                               |
| `Merkle/Examples.lean` | The `build` bug, the pruning counterexamples and the second-pass recovery, XOR collisions, key length   |

## The model

- **Trie.** `inductive Trie | nil | node (h : Hash) (c0 c1 c2 : Trie)`. Here `nil` is an
  absent child (`undefined`) and `node` is a present JS object. A missing `hash` is read as
  `0`, just as the TS does with `n.hash || 0`.
- **Keys.** `Key := List Digit`, where `Digit` has three constructors (`zero | one | two`).
  It is isomorphic to `Fin 3` but easier to pattern-match on. A key is the minute count in
  base 3, most significant digit first, as `toString(3)` produces it. `toBase3` models
  `toString(3)`.
- **Timestamps** become `Stamp := (key : Key, hash : BitVec 32)`. Murmurhash is not
  modelled: hashes are arbitrary 32-bit vectors combined with XOR.
- **Functions.** Each TS function has a direct transcription, with the TS shown in the
  docstring:
  - `insertKey` and `insert` follow the TS's `Object.assign` structure, including the
    `n || {}` default for a missing child.
  - `prune n` includes the `!trie.hash` early return and `keys.slice(-n)` (see `lastN`).
  - `keyToTimestamp` pads to 16 digits, then computes `parseInt(…, 3) * 1000 * 60`.
  - `diff` is split into `scan` (the inner `for` loop with its two kinds of `break`) and
    `diffPath` (the `while (true)` loop, which returns the accumulated key `k`).
- **Proof helpers.** `ins` is a cleaner, recursive form of `insert`, and
  `insert_eq_ins` proves the two equal. Each proof works on whichever form is easier.
  `fromList S = S.foldl insert emptyTrie` is what `build` was meant to compute.

## Theorems, in plain English

Here `agg S p` is the XOR of the hashes of every stamp in `S` whose key starts with `p`.
"Node at `p`" means the node reached by following the digits of `p`. An absent node has
hash `0`.

1. **Hash invariant** (`hashAt_fromList`). In a trie built by inserting the list `S` into
   the empty trie, the hash of every node, at every path `p`, equals `agg S p`.
   Corollary: the root hash is the XOR of all inserted hashes.
2. **Order independence** (`fromList_perm`, `insert_comm`). Inserting the same stamps in
   any order gives the _same trie_: structurally equal, not just equal hashes.
   - **Double inserts.** `hashAt_insert_insert_self` shows that inserting a stamp twice
     cancels out of every node's hash. It does not restore the trie, though:
     `insert_insert_self_ne` shows the path's nodes remain, now with hash 0.
   - **Can callers double-insert? No.**
     - On the client (`applyMessages` in `loot-core/src/server/sync/index.ts`), every
       merkle insert follows an `INSERT INTO messages_crdt` whose `timestamp` column is
       `UNIQUE`. `compareMessages` drops messages already in the log; it only marks the
       ones that a later write to the same cell supersedes as `old`. Those old messages are
       still inserted, but each one exactly once. If one batch holds the same timestamp
       twice, the second SQL insert throws and the transaction rolls back, so the in-memory
       merkle update never reaches `clock.merkle`.
     - On the server (`sync-simple.js`), `INSERT OR IGNORE` plus the `info.changes > 0`
       guard has the same effect.
   - **What can cancel instead** is two _different_ timestamps whose 32-bit hashes are
     equal, or more generally any set of messages whose hashes XOR to 0. `xor_collision`
     shows a trie holding two such messages is indistinguishable from an empty one under
     `diff`.
3. **Prune preserves hashes** (`prune_kept`, `hash_prune`). Every node that `prune` keeps
   was in the original trie and keeps its hash. In particular, the root hash is
   unchanged. Corollary (`prune_fromList_kept`): every kept node of a pruned built trie
   still satisfies Theorem 1.
4. **`diff`.**
   - (4-none) `diff t1 t2 = none` exactly when the root hashes are equal
     (`diff_eq_none_iff`).
   - (4a) **Left of the path agrees** (`diffPath_left`). This holds for _any_ two tries,
     pruned or not. Let `k` be the returned key. Every node _left of_ `k` (same digits as
     `k` down to some level, then a strictly smaller digit) is present in both tries or in
     neither, and has the same hash in both.
   - (4b) **Progress** (`diffPath_ne`). If the root hashes differ, the nodes at `k` differ
     too. So the returned window really does contain a difference.
   - (4c) **Unpruned soundness at minute level** (`diff_minutes_unpruned`). Take tries
     built from `S1` and `S2` with 16-digit keys. If `diff` returns time `m`, then every
     minute `x` earlier than `m` lies in an aligned block (all keys starting with some
     `q`, a prefix of `x`) whose `agg` is equal in `S1` and `S2`.
   - (4d) **With an idealised hash** (`diff_minutes_separating`). Assume `Separating`:
     whenever a block's XOR is equal, its contents are equal. Then `S1` and `S2` contain
     exactly the same messages in every minute before `m`.
     - (4c) is the strongest statement that holds without assumptions. Equal XOR over a
       block does not imply equal contents, even with a perfect hash: `{a@1, b@2}` and
       `{b@1, a@2}` XOR the same.
     - No 32-bit hash is `Separating` for all sets. Every merkle-sync argument assumes it
       in practice.

## What breaks under pruning

The sync code never compares fresh tries: both sides keep `prune(insert(…prune(insert(…))))`.
Theorem 4a still holds, but a node that is absent from _both_ tries is no longer known to
be empty. It may have been pruned away on both sides, holding different contents.

- **`diff` can skip a differing minute** (`diff_pruned_example`, `pruned_skips_k00`). The
  example has a client and a server that disagree in minute `k00`, and also in `k11`.
  - Unpruned, `diff` returns `k00`, which is exact.
  - After `prune 2`, the `…0` branch has been dropped on both sides. `diff` descends into
    `…1` and returns `k10`, which is later than `k00`. The sync from `k10` does not send
    the `k00` messages.
- **A second pass recovers** (`diff_second_pass`). After the first sync, the `…1` and `…2`
  branches match. The scan under `p` finds nothing, and the "no matching key" case returns
  the _front_ of the current window, `keyToTimestamp(p)`, which is exactly minute `k00`.
  This is the "might take multiple passes" behaviour the code comment describes.
- **The interior hash invariant fails** (`interior_invariant_broken`). Inserting into a
  pruned-off branch re-creates its node from `{}`, so the node's hash covers only the new
  messages, not the ones pruned away. Only the root invariant survives arbitrary
  interleavings of `insert` and `prune` (`Reach.hash_eq_agg`). A re-created node can make
  two tries compare equal on a block whose contents differ, or differ on a block whose
  contents match. The first skips data until a later pass; the second costs extra resends.

So the property that holds for real, pruned tries is: root hashes are exact (Theorem 1 at
the root), `diff` is `none` iff they match, and every node that is present in either trie
left of the returned path agrees (4a). Nothing is promised about minutes in branches that
were pruned on both sides; there, only repeated passes help.

### The TODO at the top of `merkle.ts`

> If nothing matches between two merkle trees, we should fallback to the last window
> instead the front one (use 0 instead of the key)

The model says the current fallback is the right one. When the scan at window `k` finds no
differing key, it returns the **front** of `k` (`k` padded with zeros). The difference must
lie somewhere in `k`'s subtree, so the front is the latest time guaranteed to cover it:

- **"Use 0"** (return the epoch) is also sound, but resends the whole history.
- **Any later point**, such as the start of the last kept child (the "last window"), can
  miss the difference. In `diff_second_pass` the difference is in the pruned `…0` branch,
  before both kept children, so returning their start would skip `k00` on every pass and
  sync would never converge.

If the TODO means returning 0 only when nothing matches at the _root_, that is already
what happens: `keyToTimestamp('') = 0`.

## Bugs found (TS left unchanged, as asked)

1. **`build` always returns an empty trie** (`build_eq_emptyTrie`, which is `rfl`). It
   calls `insert(trie, timestamp)` and discards the result. The doc comment on `insert`
   says it "Mutates `trie`", but `insert` returns a new object. `build` has no callers
   today; the doc comment is wrong either way.
2. **Keys reach 17 digits in late 2051** (`key_2051_len`).
   - The 16 in `keyToTimestamp` is the base-3 length of the minute count, which stays at
     16 digits from about 1997 until minute `3^16`, around November 2051.
   - After that, a `diff` path that reaches a leaf has 17 digits, and
     `'0'.repeat(16 - 17)` throws `RangeError`. The model's truncated subtraction hides
     this.
   - Mixing 16- and 17-digit keys in one trie would also break the lexicographic-equals-
     chronological ordering that `prune` and `diff` rely on.
3. **`prune(trie, 0)` keeps everything.** `keys.slice(-0)` is `slice(0)`. This is modelled
   faithfully in `lastN`. No caller passes `0`.
4. **A hash-0 node is never pruned.** `if (!trie.hash) return trie` skips the whole subtree
   of any node whose hash XORs to 0. Such nodes are rare (a collision, see Theorem 2), but
   when they occur the subtree stays unpruned.

## Model vs TS

- **Hashes.** JS `^` returns a signed int32 while murmurhash returns an unsigned value. But
  every stored hash, including `emptyTrie`'s 0, is produced by `^`, so all comparisons are
  between int32s. That representation is isomorphic to `BitVec 32` under XOR.
  `trie1.hash === trie2.hash` would treat `undefined` and `0` as different, but neither
  `insert` nor `emptyTrie` ever leaves a present node without a hash.
- **Digits.** `Digit` replaces the characters `'0'`, `'1'`, `'2'`. `getKeys` plus
  `sort(localeCompare)` becomes a filter over `[zero, one, two]`.
- **Keys of length over 16.** For these, `keyToTimestamp` pads with nothing instead of
  throwing (see bug 2).
- **Time.** `Math.floor(millis / 60000)` is not modelled: stamps carry their key directly.
  `toBase3` models `Number(m).toString(3)` for `m < 3^64`.
- **Theorem 4c** assumes all keys in the first trie have 16 digits, which holds for real
  timestamps between about 1997 and 2051.

## Open lemmas

None. Every theorem stated above is fully proved. Deliberately left out:

- the multi-pass argument that repeated `diff`/sync rounds eventually converge under
  pruning; the model shows one recovering second pass, not convergence in general;
- any probabilistic statement about murmurhash collisions.
