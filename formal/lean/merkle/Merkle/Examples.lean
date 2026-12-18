import Merkle.Diff

/-!
# Bugs and counterexamples, checked by evaluation (`decide`)

All keys below are realistic 16-digit keys: a shared 14-digit prefix `p` followed by two
varying digits, so that `keyToTimestamp`'s 16-digit padding behaves as in production.
-/

namespace Merkle
open Trie

/-! ## Bug (fixed): `build` returned an empty trie -/

/-- The old `build` discarded each `insert` result, so it returned `emptyTrie` whatever it
was given. -/
theorem buildOld_eq_emptyTrie (S : List Stamp) : buildOld S = emptyTrie := rfl

theorem buildOld_ne_fromList : buildOld [⟨[.one], 5⟩] ≠ fromList [⟨[.one], 5⟩] := by decide

/-- The fixed `build` is `fromList`, so Theorems 1 and 2 apply to it. -/
theorem build_eq_fromList (S : List Stamp) : build S = fromList S := by
  simp [build, fromList]

/-! ## Pruning makes `diff` skip a differing minute -/

/-- A shared 14-digit prefix. -/
def p : Key := List.replicate 14 .two

def k00 : Key := p ++ [.zero, .zero]
def k10 : Key := p ++ [.one, .zero]
def k11 : Key := p ++ [.one, .one]
def k20 : Key := p ++ [.two, .zero]
def k01 : Key := p ++ [.zero, .one]

/-- Client: messages in minutes `k00`, `k10`, `k20`. -/
def S1 : List Stamp := [⟨k00, 1⟩, ⟨k10, 2⟩, ⟨k20, 4⟩]
/-- Server: a *different* message in minute `k00`, plus an extra one in `k11`. -/
def S2 : List Stamp := [⟨k00, 8⟩, ⟨k10, 2⟩, ⟨k11, 16⟩, ⟨k20, 4⟩]

def t1 : Trie := prune 2 (fromList S1)
def t2 : Trie := prune 2 (fromList S2)

/-- Unpruned, `diff` finds the earliest differing minute exactly. -/
theorem diff_unpruned_example :
    diff (fromList S1) (fromList S2) = some (ofDigits k00 * 1000 * 60) := by decide

/-- Pruned (`n = 2` drops the `…0` branch under `p` on both sides), `diff` descends into the
`…1` branch and returns minute `k10`… -/
theorem diff_pruned_example : diff t1 t2 = some (ofDigits k10 * 1000 * 60) := by decide

/-- …which is later than minute `k00`, where the two sets differ. A sync from that time
does not send the `k00` messages. -/
theorem pruned_skips_k00 :
    ofDigits k00 * 1000 * 60 < ofDigits k10 * 1000 * 60 ∧
      S1.filter (fun s => decide (s.key = k00)) ≠ S2.filter (fun s => decide (s.key = k00)) := by
  decide

/-! ### The second pass recovers, through the "nothing matches" fallback

After the first sync the client has also received `k11` from the server (`k10` and `k20` it
already had; the server already had everything the client sent from `k10` on). -/

def t1' : Trie := prune 2 (insert t1 ⟨k11, 16⟩)
def t2' : Trie := t2

/-- Now both `…1` and `…2` match under `p`, the `…0` branch is pruned on both sides, and the
scan finds nothing: `diff` returns the *front* of the window `p`, which is minute `k00`. -/
theorem diff_second_pass : diff t1' t2' = some (ofDigits k00 * 1000 * 60) := by decide

/-! ## Inserting into a pruned trie breaks the interior hash invariant

The re-created `…0` child holds only the new message, not the pruned-off `k00`. -/

def tI : Trie := insert (prune 2 (fromList S1)) ⟨k01, 32⟩

theorem interior_invariant_broken :
    tI.hashAt (p ++ [.zero]) = 32 ∧ agg (S1 ++ [⟨k01, 32⟩]) (p ++ [.zero]) = 33 := by decide

/-- The root hash is still right (`Reach.hash_eq_agg`). -/
theorem tI_root : tI.hash = agg (S1 ++ [⟨k01, 32⟩]) [] :=
  Reach.hash_eq_agg (.insert _ (.prune 2 (by
    show Reach ([] ++ [_] ++ [_] ++ [_]) _
    exact .insert _ (.insert _ (.insert _ .empty)))))

/-! ## XOR cancellation between *different* timestamps

Two distinct timestamps with equal 32-bit hashes (or any set whose hashes XOR to 0) are
invisible: a trie holding them looks identical to an empty one. -/

theorem xor_collision : diff (fromList [⟨k00, 5⟩, ⟨k20, 5⟩]) emptyTrie = none := by decide

/-! ## Key length: 16 digits until 2051 -/

/-- A minute in December 2026 (≈ 29.5 million minutes since 1970) has a 16-digit key. -/
theorem key_2026_len : (toBase3 29_500_000).length = 16 := by decide

/-- From minute `3^16` (≈ November 2051) keys have 17 digits. `keyToTimestamp` of a
17-digit key calls `'0'.repeat(-1)` in JS, which throws `RangeError`. -/
theorem key_2051_len : (toBase3 (3 ^ 16)).length = 17 := by decide

/-- Model sanity: `toBase3` and `ofDigits` agree on a realistic minute. -/
theorem toBase3_roundtrip : ofDigits (toBase3 29_500_000) = 29_500_000 := by decide

end Merkle
