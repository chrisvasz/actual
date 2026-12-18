import Merkle.Hash

/-!
# Theorem 3: `prune` preserves hashes

`prune` only removes subtrees; every node it keeps keeps its hash. In particular the root
hash is unchanged (`hash_prune`, in `Hash.lean`).
-/

namespace Merkle
open Trie

theorem child_prune_node (n : Nat) (h : Hash) (a b c : Trie) (h0 : h ≠ 0) (d : Digit) :
    (prune n (.node h a b c)).child d =
      if d ∈ lastN n (presentKeys (.node h a b c)) then prune n ((Trie.node h a b c).child d)
      else .nil := by
  rw [prune]; simp only [h0, ↓reduceIte]
  cases d <;> rfl

/-- **Theorem 3.** Every node kept by `prune` was in the original trie, with the same hash. -/
theorem prune_kept (n : Nat) (p : Key) (t : Trie) (hp : ((prune n t).nodeAt p).isNode = true) :
    (t.nodeAt p).isNode = true ∧ (prune n t).hashAt p = t.hashAt p := by
  induction p generalizing t with
  | nil =>
    cases t with
    | nil => simp [prune, Trie.isNode] at hp
    | node h a b c => exact ⟨rfl, hash_prune n _⟩
  | cons d ds ih =>
    cases t with
    | nil => simp [prune, Trie.isNode] at hp
    | node h a b c =>
      by_cases h0 : h = 0
      · have e : prune n (.node h a b c) = .node h a b c := by simp [prune, h0]
        rw [e] at hp ⊢
        exact ⟨hp, rfl⟩
      · simp only [Trie.nodeAt_cons, Trie.hashAt_cons, child_prune_node n h a b c h0] at hp ⊢
        split at hp
        · rename_i hk
          simp only [hk, ↓reduceIte]
          exact ih _ hp
        · simp [Trie.isNode] at hp

/-- Corollary: pruning a trie built from `S` keeps the hash invariant at every kept node. -/
theorem prune_fromList_kept (n : Nat) (S : List Stamp) (p : Key)
    (hp : ((prune n (fromList S)).nodeAt p).isNode = true) :
    (prune n (fromList S)).hashAt p = agg S p := by
  rw [(prune_kept n p _ hp).2, hashAt_fromList]

end Merkle
