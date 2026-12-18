import Merkle.Basic

/-!
# Hash invariant and order independence

* `hashAt_fromList` — **Theorem 1**: in a trie built by `insert` from `emptyTrie`, the
  hash at every path `p` is the XOR of the hashes of all inserted stamps whose key starts
  with `p` (absent nodes count as `0`).
* `fromList_perm` — **Theorem 2**: inserting the same list of stamps in any order gives
  the *same trie* (structural equality, not just equal hashes).
* `hashAt_insert_insert_self` — inserting a stamp twice cancels at every node (XOR), but
  `insert_insert_self_ne` shows the trie is not restored structurally (hash-0 nodes stay).
* `Reach.hash_eq_agg` — for any interleaving of `insert` and `prune` (what the sync code
  actually does), the *root* hash is still the XOR of everything inserted.
-/

namespace Merkle
open Trie

/-! ## XOR facts -/

theorem xor_right_comm (a b c : Hash) : a ^^^ b ^^^ c = a ^^^ c ^^^ b := by
  rw [BitVec.xor_assoc, BitVec.xor_comm b c, ← BitVec.xor_assoc]

theorem xor_cancel_right (a b : Hash) : a ^^^ b ^^^ b = a := by
  rw [BitVec.xor_assoc, BitVec.xor_self, BitVec.xor_zero]

/-! ## Structural lemmas about `Trie` -/

namespace Trie

@[simp] theorem isNode_setHash (t : Trie) (v : Hash) : (t.setHash v).isNode = true := by
  cases t <;> rfl
@[simp] theorem hash_setHash (t : Trie) (v : Hash) : (t.setHash v).hash = v := by
  cases t <;> rfl
@[simp] theorem child_setHash (t : Trie) (v : Hash) (d : Digit) :
    (t.setHash v).child d = t.child d := by
  cases t <;> cases d <;> rfl
@[simp] theorem hash_setChild (t x : Trie) (c : Digit) : (t.setChild c x).hash = t.hash := by
  cases t <;> cases c <;> rfl
theorem child_setChild (t x : Trie) (c d : Digit) :
    (t.setChild c x).child d = if d = c then x else t.child d := by
  cases t <;> cases c <;> cases d <;> simp [setChild, child]
theorem setChild_setHash (t x : Trie) (v : Hash) (c : Digit) :
    (t.setHash v).setChild c x = (t.setChild c x).setHash v := by
  cases t <;> cases c <;> rfl
@[simp] theorem hash_orEmpty (t : Trie) : t.orEmpty.hash = t.hash := by cases t <;> rfl
@[simp] theorem child_orEmpty (t : Trie) (d : Digit) : t.orEmpty.child d = t.child d := by
  cases t <;> cases d <;> rfl
@[simp] theorem child_nil (d : Digit) : nil.child d = nil := rfl

@[simp] theorem nodeAt_nil' (t : Trie) : t.nodeAt [] = t := rfl
@[simp] theorem nodeAt_cons (t : Trie) (d : Digit) (ds : Key) :
    t.nodeAt (d :: ds) = (t.child d).nodeAt ds := rfl
@[simp] theorem nil_nodeAt (p : Key) : nil.nodeAt p = nil := by
  induction p with
  | nil => rfl
  | cons d ds ih => simpa using ih
@[simp] theorem hashAt_nil' (t : Trie) : t.hashAt [] = t.hash := rfl
@[simp] theorem hashAt_cons (t : Trie) (d : Digit) (ds : Key) :
    t.hashAt (d :: ds) = (t.child d).hashAt ds := rfl

theorem eq_nil_of_isNode_false {t : Trie} (h : t.isNode = false) : t = nil := by
  cases t <;> simp_all [isNode]

/-- Two present nodes with the same hash and children are equal. -/
theorem ext {t u : Trie} (ht : t.isNode = true) (hu : u.isNode = true) (hh : t.hash = u.hash)
    (hc : ∀ d, t.child d = u.child d) : t = u := by
  cases t with
  | nil => simp [isNode] at ht
  | node h a b c =>
    cases u with
    | nil => simp [isNode] at hu
    | node h' a' b' c' =>
      have h0 := hc .zero
      have h1 := hc .one
      have h2 := hc .two
      simp only [hash, child] at hh h0 h1 h2
      simp [hh, h0, h1, h2]

end Trie

/-! ## A cleaner equivalent of `insert`

`ins t k h` XORs `h` into the node and then recurses into child `k[0]`. -/

def ins : Trie → Key → Hash → Trie
  | t, [], h => t.setHash (t.hash ^^^ h)
  | t, c :: cs, h => (t.setChild c (ins (t.child c) cs h)).setHash (t.hash ^^^ h)

@[simp] theorem isNode_ins (t : Trie) (k : Key) (h : Hash) : (ins t k h).isNode = true := by
  cases k <;> simp [ins]
@[simp] theorem hash_ins (t : Trie) (k : Key) (h : Hash) : (ins t k h).hash = t.hash ^^^ h := by
  cases k <;> simp [ins]
@[simp] theorem child_ins_nil (t : Trie) (h : Hash) (d : Digit) :
    (ins t [] h).child d = t.child d := by
  simp [ins]
theorem child_ins_cons (t : Trie) (c : Digit) (cs : Key) (h : Hash) (d : Digit) :
    (ins t (c :: cs) h).child d = if d = c then ins (t.child c) cs h else t.child d := by
  simp [ins, Trie.child_setChild]

theorem ins_orEmpty (t : Trie) (k : Key) (h : Hash) : ins t.orEmpty k h = ins t k h := by
  cases t with
  | node => rfl
  | nil =>
    cases k with
    | nil => rfl
    | cons c cs => cases c <;> rfl

theorem insertKey_setHash (t : Trie) (k : Key) (h v : Hash) :
    insertKey (t.setHash v) k h = (insertKey t k h).setHash v := by
  cases k with
  | nil => rfl
  | cons c cs => simp [insertKey, Trie.setChild_setHash]

theorem insertKey_spec (t : Trie) (k : Key) (h : Hash) :
    (insertKey t k h).setHash (t.hash ^^^ h) = ins t k h := by
  induction k generalizing t with
  | nil => rfl
  | cons c cs ih =>
    simp only [insertKey, ins]
    rw [ih, ins_orEmpty]

/-- The transcribed `insert` equals `ins`. -/
theorem insert_eq_ins (t : Trie) (s : Stamp) : insert t s = ins t s.key s.hash := by
  rw [insert, insertKey_setHash, insertKey_spec]

/-! ## Theorem 2: order independence -/

theorem ins_comm (t : Trie) (k1 k2 : Key) (h1 h2 : Hash) :
    ins (ins t k1 h1) k2 h2 = ins (ins t k2 h2) k1 h1 := by
  induction k1 generalizing t k2 with
  | nil =>
    apply Trie.ext (isNode_ins _ _ _) (isNode_ins _ _ _)
    · simp [xor_right_comm]
    · intro d
      cases k2 with
      | nil => simp
      | cons c cs => simp [child_ins_cons]
  | cons c cs ih =>
    apply Trie.ext (isNode_ins _ _ _) (isNode_ins _ _ _)
    · simp [xor_right_comm]
    · intro d
      cases k2 with
      | nil => simp [child_ins_cons]
      | cons c' cs' =>
        simp only [child_ins_cons]
        by_cases hd : d = c'
        · subst hd
          by_cases hc : d = c
          · subst hc
            simpa using ih (t.child d) cs'
          · simp [hc]
        · by_cases hc : d = c
          · subst hc
            simp [hd]
          · simp [hd, hc]

theorem insert_comm (t : Trie) (a b : Stamp) :
    insert (insert t a) b = insert (insert t b) a := by
  simp only [insert_eq_ins]
  exact ins_comm _ _ _ _ _

theorem foldl_insert_perm {S S' : List Stamp} (hp : S.Perm S') (t : Trie) :
    S.foldl insert t = S'.foldl insert t := by
  induction hp generalizing t with
  | nil => rfl
  | cons x _ ih => exact ih _
  | swap x y l =>
    simp only [List.foldl_cons]
    rw [insert_comm]
  | trans _ _ ih1 ih2 => exact (ih1 _).trans (ih2 _)

/-- **Theorem 2.** Any permutation of the inserted stamps builds the same trie. -/
theorem fromList_perm {S S' : List Stamp} (hp : S.Perm S') : fromList S = fromList S' :=
  foldl_insert_perm hp _

/-! ## Theorem 1: the hash invariant -/

/-- `pre p k`: `p` is a prefix of `k`. -/
def pre : Key → Key → Bool
  | [], _ => true
  | _ :: _, [] => false
  | a :: as, b :: bs => decide (a = b) && pre as bs

@[simp] theorem pre_nil_left (k : Key) : pre [] k = true := by cases k <;> rfl
@[simp] theorem pre_cons_nil (a : Digit) (as : Key) : pre (a :: as) [] = false := rfl
@[simp] theorem pre_cons_cons (a b : Digit) (as bs : Key) :
    pre (a :: as) (b :: bs) = (decide (a = b) && pre as bs) := rfl

theorem pre_length {p k : Key} (h : pre p k = true) : p.length ≤ k.length := by
  induction p generalizing k with
  | nil => simp
  | cons a as ih =>
    cases k with
    | nil => simp at h
    | cons b bs =>
      simp only [pre_cons_cons, Bool.and_eq_true, decide_eq_true_eq] at h
      simpa using ih h.2

/-- What stamp `s` contributes to the node at path `p`. -/
def contrib (p : Key) (s : Stamp) : Hash := if pre p s.key then s.hash else 0

/-- The XOR of the hashes of all stamps in `S` at or below path `p`. -/
def agg (S : List Stamp) (p : Key) : Hash := S.foldl (fun acc s => acc ^^^ contrib p s) 0

theorem hashAt_ins (t : Trie) (k : Key) (h : Hash) (p : Key) :
    (ins t k h).hashAt p = t.hashAt p ^^^ (if pre p k then h else 0) := by
  induction k generalizing t p with
  | nil =>
    cases p with
    | nil => simp
    | cons d ds => simp
  | cons c cs ih =>
    cases p with
    | nil => simp
    | cons d ds =>
      simp only [Trie.hashAt_cons, child_ins_cons, pre_cons_cons]
      by_cases hd : d = c
      · subst hd
        simp [ih]
      · simp [hd]

theorem hashAt_insert (t : Trie) (s : Stamp) (p : Key) :
    (insert t s).hashAt p = t.hashAt p ^^^ contrib p s := by
  rw [insert_eq_ins, hashAt_ins, contrib]

theorem hashAt_foldl (S : List Stamp) (t : Trie) (p : Key) :
    (S.foldl insert t).hashAt p = S.foldl (fun acc s => acc ^^^ contrib p s) (t.hashAt p) := by
  induction S generalizing t with
  | nil => rfl
  | cons s S ih => simp only [List.foldl_cons, ih, hashAt_insert]

theorem hashAt_emptyTrie (p : Key) : emptyTrie.hashAt p = 0 := by
  cases p with
  | nil => rfl
  | cons d ds => cases d <;> simp [emptyTrie, Trie.hashAt, Trie.child, Trie.hash]

/-- **Theorem 1 (hash invariant).** For a trie built by inserting `S` into `emptyTrie`, the
hash at every path is the XOR of the hashes of the stamps at or below that path. -/
theorem hashAt_fromList (S : List Stamp) (p : Key) : (fromList S).hashAt p = agg S p := by
  rw [fromList, hashAt_foldl, hashAt_emptyTrie, agg]

theorem hash_fromList (S : List Stamp) : (fromList S).hash = agg S [] :=
  hashAt_fromList S []

theorem isNode_foldl (S : List Stamp) (t : Trie) (ht : t.isNode = true) :
    (S.foldl insert t).isNode = true := by
  induction S generalizing t with
  | nil => exact ht
  | cons s S ih => exact ih _ (by rw [insert_eq_ins]; exact isNode_ins _ _ _)

theorem isNode_fromList (S : List Stamp) : (fromList S).isNode = true :=
  isNode_foldl S emptyTrie rfl

/-- Nodes of a built trie exist only along prefixes of inserted keys. -/
theorem nodeAt_ins_isNode (t : Trie) (k : Key) (h : Hash) (d : Digit) (ds : Key)
    (hn : ((ins t k h).nodeAt (d :: ds)).isNode = true) :
    (t.nodeAt (d :: ds)).isNode = true ∨ pre (d :: ds) k = true := by
  induction k generalizing t d ds with
  | nil => left; simpa using hn
  | cons c cs ih =>
    simp only [Trie.nodeAt_cons, child_ins_cons] at hn
    by_cases hd : d = c
    · subst hd
      simp only [ite_true] at hn
      cases ds with
      | nil => right; simp
      | cons d' ds' =>
        rcases ih (t.child d) d' ds' hn with h' | h'
        · left; simpa using h'
        · right; simpa using h'
    · left; simpa [hd] using hn

theorem nodeAt_foldl_isNode (S : List Stamp) (t : Trie) (d : Digit) (ds : Key)
    (hn : ((S.foldl insert t).nodeAt (d :: ds)).isNode = true) :
    (t.nodeAt (d :: ds)).isNode = true ∨ ∃ s ∈ S, pre (d :: ds) s.key = true := by
  induction S generalizing t with
  | nil => left; exact hn
  | cons s S ih =>
    rcases ih _ hn with h' | ⟨s', hs', h'⟩
    · rw [insert_eq_ins] at h'
      rcases nodeAt_ins_isNode _ _ _ _ _ h' with h'' | h''
      · left; exact h''
      · right; exact ⟨s, List.mem_cons_self .., h''⟩
    · right; exact ⟨s', List.mem_cons_of_mem _ hs', h'⟩

theorem nodeAt_fromList_isNode (S : List Stamp) (p : Key)
    (hn : ((fromList S).nodeAt p).isNode = true) :
    p = [] ∨ ∃ s ∈ S, pre p s.key = true := by
  cases p with
  | nil => left; rfl
  | cons d ds =>
    right
    rcases nodeAt_foldl_isNode S emptyTrie d ds hn with h | h
    · cases d <;> simp [emptyTrie, Trie.child, Trie.isNode] at h
    · exact h

/-! ## Inserting the same stamp twice -/

/-- XOR cancels: a double insert is invisible at every node's hash. -/
theorem hashAt_insert_insert_self (t : Trie) (s : Stamp) (p : Key) :
    (insert (insert t s) s).hashAt p = t.hashAt p := by
  rw [hashAt_insert, hashAt_insert, xor_cancel_right]

/-- …but it does not restore the trie: the path's nodes remain, now with hash `0`. -/
theorem insert_insert_self_ne :
    insert (insert emptyTrie ⟨[.one], 5⟩) ⟨[.one], 5⟩ ≠ emptyTrie := by decide

/-! ## What the sync code really builds: interleaved `insert` and `prune` -/

/-- Tries reachable from `emptyTrie` by inserting `S` (in order) with `prune`s in between. -/
inductive Reach : List Stamp → Trie → Prop
  | empty : Reach [] emptyTrie
  | insert {S t} (s : Stamp) : Reach S t → Reach (S ++ [s]) (Merkle.insert t s)
  | prune {S t} (n : Nat) : Reach S t → Reach S (Merkle.prune n t)

theorem hash_prune (n : Nat) (t : Trie) : (prune n t).hash = t.hash := by
  cases t with
  | nil => rfl
  | node h a b c =>
    simp only [prune]
    split <;> rfl

/-- Only the **root** hash invariant survives pruning (see `Examples.lean` for an interior
node that goes wrong). -/
theorem Reach.hash_eq_agg {S : List Stamp} {t : Trie} (h : Reach S t) : t.hash = agg S [] := by
  induction h with
  | empty => rfl
  | insert s _ ih =>
    rw [← Trie.hashAt_nil', hashAt_insert, Trie.hashAt_nil', ih, agg, agg, List.foldl_append]
    rfl
  | prune n _ ih => rw [hash_prune, ih]

end Merkle
