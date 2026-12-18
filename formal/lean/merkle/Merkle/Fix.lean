import Merkle.Examples

/-!
# A fix for `diff` under pruning: the remainder check

At a node, `rem = hash ^ (hash of each present child)` is the XOR of everything the node
covers that its present children do not show: messages under pruned-off children, and
messages a re-created child missed. `diff2` is `diff` with one extra rule: **before
descending from a node, compare `rem` on both sides; if it differs, stop and return the
front of the current window.**

To reason about real (pruned) tries we track, as ghost state, which messages each node's
hash accounts for. A `GTrie` is a trie with a list `hid` at every node: the messages the
node's hash covers that no child covers. `gins`/`gprune` mirror `insert`/`prune`, and
`erase` forgets the ghost lists (`erase_gins`, `erase_gprune`). `Reach.ghost` shows every
trie reachable by any interleaving of `insert` and `prune` has a well-formed ghost whose
lists, flattened, are exactly the inserted messages.

Main result (`diff2_minutes_sound`): for any two reachable tries, under the idealised-hash
assumption `Sep` (equal XOR implies equal contents, for the lists the trie compares), every
minute before the time `diff2` returns holds the same messages on both sides. That is
exactly what `diff` gets wrong in `Examples.diff_pruned_example`.
-/

namespace Merkle
open Trie

/-! ## The fixed diff -/

def Trie.rem (t : Trie) : Hash :=
  t.hash ^^^ (t.child .zero).hash ^^^ (t.child .one).hash ^^^ (t.child .two).hash

def diffPath2 : Trie → Trie → Key
  | .nil, _ => []
  | .node h a b c, n2 =>
    if (Trie.node h a b c).rem = n2.rem then
      match scan (.node h a b c) n2 (unionKeys (.node h a b c) n2) with
      | none => []
      | some .zero => .zero :: diffPath2 a (n2.child .zero)
      | some .one => .one :: diffPath2 b (n2.child .one)
      | some .two => .two :: diffPath2 c (n2.child .two)
    else []

def diff2 (t1 t2 : Trie) : Option Nat :=
  if t1.hash = t2.hash then none else some (keyToTimestamp (diffPath2 t1 t2))

theorem diffPath2_node (t1 t2 : Trie) (h1 : t1.isNode = true) :
    diffPath2 t1 t2 =
      if t1.rem = t2.rem then
        (match scan t1 t2 (unionKeys t1 t2) with
          | none => []
          | some d => d :: diffPath2 (t1.child d) (t2.child d))
      else [] := by
  cases t1 with
  | nil => simp [Trie.isNode] at h1
  | node h a b c =>
    rw [diffPath2]
    by_cases hr : (Trie.node h a b c).rem = t2.rem
    · simp only [hr, ↓reduceIte]
      split <;> simp_all [Trie.child]
    · simp only [hr, ↓reduceIte]

theorem diff2_eq_none_iff (t1 t2 : Trie) : diff2 t1 t2 = none ↔ t1.hash = t2.hash := by
  unfold diff2; split <;> simp_all

/-- Progress: if the roots differ, the node at the returned path differs. -/
theorem diffPath2_ne (t1 t2 : Trie) (hne : t1.hash ≠ t2.hash) :
    t1.hashAt (diffPath2 t1 t2) ≠ t2.hashAt (diffPath2 t1 t2) := by
  induction t1 generalizing t2 with
  | nil => simpa [diffPath2] using hne
  | node h a b c iha ihb ihc =>
    rw [diffPath2_node _ _ rfl]
    by_cases hr : (Trie.node h a b c).rem = t2.rem
    · simp only [hr, ↓reduceIte]
      cases hs : scan (.node h a b c) t2 (unionKeys (.node h a b c) t2) with
      | none => simpa using hne
      | some e =>
        have hd := (scan_spec _ _ e e hs).1.2.2
        simp only [Trie.hashAt_cons]
        cases e
        · exact iha _ hd
        · exact ihb _ hd
        · exact ihc _ hd
    · simpa [hr] using hne

theorem diffPath2_isNode (t1 t2 : Trie) (h1 : t1.isNode = true) :
    (t1.nodeAt (diffPath2 t1 t2)).isNode = true := by
  induction t1 generalizing t2 with
  | nil => simp [Trie.isNode] at h1
  | node h a b c iha ihb ihc =>
    rw [diffPath2_node _ _ rfl]
    by_cases hr : (Trie.node h a b c).rem = t2.rem
    · simp only [hr, ↓reduceIte]
      cases hs : scan (.node h a b c) t2 (unionKeys (.node h a b c) t2) with
      | none => exact h1
      | some e =>
        have hd := (scan_spec _ _ e e hs).1.1
        simp only [Trie.nodeAt_cons]
        cases e
        · exact iha _ hd
        · exact ihb _ hd
        · exact ihc _ hd
    · simpa [hr] using h1

/-! ## Ghost tries -/

/-- XOR of a list of stamps' hashes. -/
def xs : List Stamp → Hash
  | [] => 0
  | s :: L => s.hash ^^^ xs L

@[simp] theorem xs_nil : xs [] = 0 := rfl
@[simp] theorem xs_cons (s : Stamp) (L : List Stamp) : xs (s :: L) = s.hash ^^^ xs L := rfl
@[simp] theorem Trie.hash_node' (h : Hash) (a b c : Trie) : (Trie.node h a b c).hash = h := rfl
@[simp] theorem Trie.hash_nil' : Trie.nil.hash = 0 := rfl

theorem xs_append (A B : List Stamp) : xs (A ++ B) = xs A ^^^ xs B := by
  induction A with
  | nil => simp [xs]
  | cons s A ih => simp [xs, ih, BitVec.xor_assoc]

inductive GTrie where
  | nil : GTrie
  | node (h : Hash) (hid : List Stamp) (c0 c1 c2 : GTrie) : GTrie

namespace GTrie

def erase : GTrie → Trie
  | nil => .nil
  | node h _ a b c => .node h a.erase b.erase c.erase

def hid : GTrie → List Stamp
  | nil => []
  | node _ H _ _ _ => H

def child : GTrie → Digit → GTrie
  | nil, _ => nil
  | node _ _ a _ _, .zero => a
  | node _ _ _ b _, .one => b
  | node _ _ _ _ c, .two => c

/-- All ghost messages in the subtree. -/
def flat : GTrie → List Stamp
  | nil => []
  | node _ H a b c => H ++ a.flat ++ b.flat ++ c.flat

def sub : GTrie → Key → GTrie
  | g, [] => g
  | g, d :: ds => (g.child d).sub ds

theorem erase_child (g : GTrie) (d : Digit) : g.erase.child d = (g.child d).erase := by
  cases g <;> cases d <;> rfl

theorem eq_nil_of_erase {g : GTrie} (h : g.erase.isNode = false) : g = nil := by
  cases g <;> simp_all [erase, Trie.isNode]

@[simp] theorem erase_nil : (nil : GTrie).erase = .nil := rfl
@[simp] theorem erase_node (h : Hash) (H : List Stamp) (a b c : GTrie) :
    (node h H a b c).erase = .node h a.erase b.erase c.erase := rfl
@[simp] theorem hid_nil : (nil : GTrie).hid = [] := rfl
@[simp] theorem hid_node (h : Hash) (H : List Stamp) (a b c : GTrie) :
    (node h H a b c).hid = H := rfl
@[simp] theorem child_nil (d : Digit) : (nil : GTrie).child d = nil := by cases d <;> rfl
@[simp] theorem child_node_zero (h : Hash) (H : List Stamp) (a b c : GTrie) :
    (node h H a b c).child .zero = a := rfl
@[simp] theorem child_node_one (h : Hash) (H : List Stamp) (a b c : GTrie) :
    (node h H a b c).child .one = b := rfl
@[simp] theorem child_node_two (h : Hash) (H : List Stamp) (a b c : GTrie) :
    (node h H a b c).child .two = c := rfl
@[simp] theorem flat_nil : (nil : GTrie).flat = [] := rfl
@[simp] theorem flat_node (h : Hash) (H : List Stamp) (a b c : GTrie) :
    (node h H a b c).flat = H ++ a.flat ++ b.flat ++ c.flat := rfl

end GTrie

open GTrie

/-- Ghost `insert` (`k` is the rest of `s.key`): the stamp goes into the leaf's ghost list. -/
def gins : GTrie → Key → Stamp → GTrie
  | g, [], s =>
    .node (g.erase.hash ^^^ s.hash) (s :: g.hid) (g.child .zero) (g.child .one) (g.child .two)
  | g, d :: ds, s =>
    .node (g.erase.hash ^^^ s.hash) g.hid
      (if d = .zero then gins (g.child .zero) ds s else g.child .zero)
      (if d = .one then gins (g.child .one) ds s else g.child .one)
      (if d = .two then gins (g.child .two) ds s else g.child .two)

/-- Ghost `prune`: a dropped child's messages move into the parent's ghost list. -/
def gprune (n : Nat) : GTrie → GTrie
  | .nil => .nil
  | .node h H a b c =>
    if h = 0 then .node h H a b c
    else
      let ks := lastN n (presentKeys (GTrie.node h H a b c).erase)
      .node h
        (H ++ (if .zero ∈ ks then [] else a.flat) ++ (if .one ∈ ks then [] else b.flat) ++
          (if .two ∈ ks then [] else c.flat))
        (if .zero ∈ ks then gprune n a else .nil)
        (if .one ∈ ks then gprune n b else .nil)
        (if .two ∈ ks then gprune n c else .nil)

theorem child_gins_cons (g : GTrie) (d : Digit) (ds : Key) (s : Stamp) (d' : Digit) :
    (gins g (d :: ds) s).child d' = if d' = d then gins (g.child d) ds s else g.child d' := by
  cases d <;> cases d' <;> simp [gins]

theorem erase_gins (g : GTrie) (k : Key) (s : Stamp) :
    (gins g k s).erase = ins g.erase k s.hash := by
  induction k generalizing g with
  | nil =>
    apply Trie.ext rfl (isNode_ins _ _ _)
    · simp [gins]
    · intro d
      rw [child_ins_nil, GTrie.erase_child, GTrie.erase_child]
      cases d <;> rfl
  | cons d ds ih =>
    apply Trie.ext rfl (isNode_ins _ _ _)
    · simp [gins]
    · intro d'
      rw [GTrie.erase_child, child_gins_cons, child_ins_cons]
      by_cases h : d' = d
      · simp [h, ih, GTrie.erase_child]
      · simp [h, GTrie.erase_child]

theorem erase_gprune (n : Nat) (g : GTrie) : (gprune n g).erase = prune n g.erase := by
  induction g with
  | nil => rfl
  | node h H a b c iha ihb ihc =>
    by_cases h0 : h = 0
    · simp [gprune, prune, h0]
    · simp only [gprune, h0, ↓reduceIte, GTrie.erase_node]
      rw [prune]
      simp only [h0, ↓reduceIte]
      congr 1 <;> split <;> simp_all

/-! ## Well-formedness: each node's hash is its ghost list XOR its children's hashes -/

def WF : Key → GTrie → Prop
  | _, .nil => True
  | p, .node h H a b c =>
    h = xs H ^^^ a.erase.hash ^^^ b.erase.hash ^^^ c.erase.hash ∧
      (∀ s ∈ H, pre p s.key = true) ∧
      WF (p ++ [.zero]) a ∧ WF (p ++ [.one]) b ∧ WF (p ++ [.two]) c

theorem hash_eq_xs_flat (p : Key) (g : GTrie) (hw : WF p g) : g.erase.hash = xs g.flat := by
  induction g generalizing p with
  | nil => rfl
  | node h H a b c iha ihb ihc =>
    obtain ⟨hh, _, wa, wb, wc⟩ := hw
    simp only [GTrie.erase_node, Trie.hash_node', GTrie.flat_node, xs_append]
    rw [hh, iha _ wa, ihb _ wb, ihc _ wc]
    try ac_rfl

theorem pre_append_left (p q k : Key) (h : pre (p ++ q) k = true) : pre p k = true := by
  induction p generalizing k with
  | nil => simp
  | cons a as ih =>
    cases k with
    | nil => simp at h
    | cons b bs =>
      simp only [List.cons_append, pre_cons_cons, Bool.and_eq_true, decide_eq_true_eq] at h ⊢
      exact ⟨h.1, ih _ h.2⟩

theorem pre_self_append (p q : Key) : pre p (p ++ q) = true := by
  induction p with
  | nil => simp
  | cons a as ih => simpa using ih

theorem pre_digit_unique (p : Key) (d d' : Digit) (k : Key) (h : pre (p ++ [d]) k = true)
    (h' : pre (p ++ [d']) k = true) : d = d' := by
  induction p generalizing k with
  | nil =>
    cases k with
    | nil => simp at h
    | cons b bs =>
      simp only [List.nil_append, pre_cons_cons, Bool.and_eq_true, decide_eq_true_eq] at h h'
      exact h.1.trans h'.1.symm
  | cons a as ih =>
    cases k with
    | nil => simp at h
    | cons b bs =>
      simp only [List.cons_append, pre_cons_cons, Bool.and_eq_true] at h h'
      exact ih _ h.2 h'.2

theorem flat_pre (p : Key) (g : GTrie) (hw : WF p g) : ∀ s ∈ g.flat, pre p s.key = true := by
  induction g generalizing p with
  | nil => simp
  | node h H a b c iha ihb ihc =>
    obtain ⟨_, hH, wa, wb, wc⟩ := hw
    intro s hs
    simp only [GTrie.flat_node, List.mem_append] at hs
    rcases hs with ((hs | hs) | hs) | hs
    · exact hH s hs
    · exact pre_append_left _ _ _ (iha _ wa s hs)
    · exact pre_append_left _ _ _ (ihb _ wb s hs)
    · exact pre_append_left _ _ _ (ihc _ wc s hs)

theorem WF_gins (g : GTrie) (k : Key) (s : Stamp) (p : Key) (hw : WF p g)
    (hk : s.key = p ++ k) : WF p (gins g k s) := by
  induction k generalizing g p with
  | nil =>
    cases g with
    | nil =>
      refine ⟨?_, ?_, trivial, trivial, trivial⟩
      · simp [xs]
      · intro s' hs'
        simp at hs'
        subst hs'
        rw [hk]; exact pre_self_append _ _
    | node h H a b c =>
      obtain ⟨hh, hH, wa, wb, wc⟩ := hw
      refine ⟨?_, ?_, wa, wb, wc⟩
      · simp only [GTrie.erase_node, Trie.hash_node', GTrie.hid_node, GTrie.child_node_zero, GTrie.child_node_one, GTrie.child_node_two, xs_cons]
        rw [hh]; ac_rfl
      · intro s' hs'
        simp only [List.mem_cons] at hs'
        rcases hs' with rfl | hs'
        · rw [hk]; exact pre_self_append _ _
        · exact hH s' hs'
  | cons d ds ih =>
    have hk' : ∀ d', d' = d → s.key = (p ++ [d']) ++ ds := by
      intro d' hd; subst hd; simp [hk]
    have hch : ∀ d', (if d' = d then (gins (g.child d) ds s).erase.hash else (g.child d').erase.hash)
        = (g.child d').erase.hash ^^^ (if d' = d then s.hash else 0) := by
      intro d'
      by_cases hd : d' = d
      · subst hd; simp [erase_gins]
      · simp [hd]
    cases g with
    | nil =>
      cases d <;>
        refine ⟨?_, by simp, ?_, ?_, ?_⟩ <;>
        simp [WF, erase_gins] <;>
        first
          | exact ih GTrie.nil _ trivial (hk' _ rfl)
          | rfl
    | node h H a b c =>
      obtain ⟨hh, hH, wa, wb, wc⟩ := hw
      cases d
      · refine ⟨?_, hH, ih a _ wa (hk' _ rfl), wb, wc⟩
        simp only [GTrie.erase_node, Trie.hash_node', GTrie.hid_node, GTrie.child_node_zero, GTrie.child_node_one, GTrie.child_node_two, ↓reduceIte, reduceCtorEq]
        rw [erase_gins, hash_ins, hh]
        ac_rfl
      · refine ⟨?_, hH, wa, ih b _ wb (hk' _ rfl), wc⟩
        simp only [GTrie.erase_node, Trie.hash_node', GTrie.hid_node, GTrie.child_node_zero, GTrie.child_node_one, GTrie.child_node_two, ↓reduceIte, reduceCtorEq]
        rw [erase_gins, hash_ins, hh]
        ac_rfl
      · refine ⟨?_, hH, wa, wb, ih c _ wc (hk' _ rfl)⟩
        simp only [GTrie.erase_node, Trie.hash_node', GTrie.hid_node, GTrie.child_node_zero, GTrie.child_node_one, GTrie.child_node_two, ↓reduceIte, reduceCtorEq]
        rw [erase_gins, hash_ins, hh]
        ac_rfl

theorem count_flat_gins (g : GTrie) (k : Key) (s m : Stamp) :
    (gins g k s).flat.count m = g.flat.count m + (if s == m then 1 else 0) := by
  induction k generalizing g with
  | nil =>
    cases g <;> simp [gins, List.count_append, List.count_cons] <;>
      omega
  | cons d ds ih =>
    cases g <;> cases d <;>
      simp [gins, List.count_append, ih] <;> omega

theorem count_flat_gprune (n : Nat) (g : GTrie) (m : Stamp) :
    (gprune n g).flat.count m = g.flat.count m := by
  induction g with
  | nil => rfl
  | node h H a b c iha ihb ihc =>
    by_cases h0 : h = 0
    · simp [gprune, h0]
    · simp only [gprune, h0, ↓reduceIte, GTrie.flat_node, List.count_append]
      split <;> split <;> split <;> simp_all <;> omega

theorem WF_gprune (n : Nat) (p : Key) (g : GTrie) (hw : WF p g) : WF p (gprune n g) := by
  induction g generalizing p with
  | nil => trivial
  | node h H a b c iha ihb ihc =>
    by_cases h0 : h = 0
    · simpa [gprune, h0] using hw
    · obtain ⟨hh, hH, wa, wb, wc⟩ := hw
      have ea := hash_eq_xs_flat _ a wa
      have eb := hash_eq_xs_flat _ b wb
      have ec := hash_eq_xs_flat _ c wc
      have fa := flat_pre _ a wa
      have fb := flat_pre _ b wb
      have fc := flat_pre _ c wc
      simp only [gprune, h0, ↓reduceIte]
      refine ⟨?_, ?_, ?_, ?_, ?_⟩
      · rw [hh]
        split <;> split <;> split <;>
          simp [xs_append, erase_gprune, hash_prune, ea, eb, ec] <;>
          ac_rfl
      · intro s hs
        simp only [List.mem_append] at hs
        rcases hs with ((hs | hs) | hs) | hs
        · exact hH s hs
        · split at hs
          · simp at hs
          · exact pre_append_left _ _ _ (fa s hs)
        · split at hs
          · simp at hs
          · exact pre_append_left _ _ _ (fb s hs)
        · split at hs
          · simp at hs
          · exact pre_append_left _ _ _ (fc s hs)
      · split
        · exact iha _ wa
        · trivial
      · split
        · exact ihb _ wb
        · trivial
      · split
        · exact ihc _ wc
        · trivial

/-- Every reachable trie has a well-formed ghost whose lists are the inserted messages. -/
theorem Reach.ghost {S : List Stamp} {t : Trie} (r : Reach S t) :
    ∃ g : GTrie, WF [] g ∧ g.erase = t ∧ ∀ m, g.flat.count m = S.count m := by
  induction r with
  | empty =>
    exact ⟨.node 0 [] .nil .nil .nil, ⟨by simp [xs], by simp, trivial,
      trivial, trivial⟩, rfl, fun m => by simp⟩
  | @insert S t s _ ih =>
    obtain ⟨g, hw, he, hc⟩ := ih
    refine ⟨gins g s.key s, WF_gins g s.key s [] hw rfl, ?_, fun m => ?_⟩
    · rw [erase_gins, he, insert_eq_ins]
    · rw [count_flat_gins, hc, List.count_append]
      simp [List.count_cons]
  | @prune S t n _ ih =>
    obtain ⟨g, hw, he, hc⟩ := ih
    exact ⟨gprune n g, WF_gprune n [] g hw, by rw [erase_gprune, he],
      fun m => by rw [count_flat_gprune, hc]⟩

/-! ## Soundness of `diff2` -/

def SameCounts (A B : List Stamp) : Prop := ∀ m, A.count m = B.count m

/-- Idealised hash, restricted to what `diff2` compares: at every aligned position, equal
XOR of the ghost lists means equal lists, and equal XOR of whole subtrees means equal
subtrees. Satisfiable (unlike "XOR is injective on all lists"); it is the no-collision
assumption. -/
def Sep (g1 g2 : GTrie) : Prop :=
  ∀ q, (xs (g1.sub q).hid = xs (g2.sub q).hid → SameCounts (g1.sub q).hid (g2.sub q).hid) ∧
    (xs (g1.sub q).flat = xs (g2.sub q).flat → SameCounts (g1.sub q).flat (g2.sub q).flat)

theorem Sep.child {g1 g2 : GTrie} (h : Sep g1 g2) (d : Digit) : Sep (g1.child d) (g2.child d) :=
  fun q => h (d :: q)

theorem rem_erase (p : Key) (h : Hash) (H : List Stamp) (a b c : GTrie)
    (hw : WF p (.node h H a b c)) : (GTrie.node h H a b c).erase.rem = xs H := by
  obtain ⟨hh, _⟩ := hw
  simp only [Trie.rem, GTrie.erase_node, Trie.child, Trie.hash_node']
  rw [hh]
  calc xs H ^^^ a.erase.hash ^^^ b.erase.hash ^^^ c.erase.hash ^^^ a.erase.hash ^^^
        b.erase.hash ^^^ c.erase.hash
      = xs H ^^^ (a.erase.hash ^^^ a.erase.hash) ^^^ (b.erase.hash ^^^ b.erase.hash) ^^^
        (c.erase.hash ^^^ c.erase.hash) := by ac_rfl
    _ = xs H := by simp

theorem count_zero_of_pre (L : List Stamp) (r : Key) (m : Stamp)
    (hL : ∀ s ∈ L, pre r s.key = true) (hm : pre r m.key = false) : L.count m = 0 := by
  rw [List.count_eq_zero]
  intro hmem
  have := hL m hmem
  simp_all

/-- A message under child `d` is counted only in the node's own list and in child `d`. -/
theorem count_flat_node (p : Key) (h : Hash) (H : List Stamp) (a b c : GTrie)
    (hw : WF p (.node h H a b c)) (d : Digit) (m : Stamp) (hm : pre (p ++ [d]) m.key = true) :
    (GTrie.node h H a b c).flat.count m =
      H.count m + ((GTrie.node h H a b c).child d).flat.count m := by
  obtain ⟨_, _, wa, wb, wc⟩ := hw
  have z : ∀ (d' : Digit) (g : GTrie), WF (p ++ [d']) g → d' ≠ d → g.flat.count m = 0 := by
    intro d' g hg hne
    apply count_zero_of_pre _ (p ++ [d']) m (flat_pre _ g hg)
    cases hx : pre (p ++ [d']) m.key
    · rfl
    · exact absurd (pre_digit_unique p d d' m.key hm hx).symm hne
  simp only [GTrie.flat_node, List.count_append]
  cases d <;> simp only [GTrie.child_node_zero, GTrie.child_node_one, GTrie.child_node_two]
  · rw [z .one b wb (by decide), z .two c wc (by decide)]; omega
  · rw [z .zero a wa (by decide), z .two c wc (by decide)]; omega
  · rw [z .zero a wa (by decide), z .one b wb (by decide)]; omega

theorem diffPath2_left_ghost (g1 g2 : GTrie) (p : Key) (hw1 : WF p g1) (hw2 : WF p g2)
    (hs : Sep g1 g2) (q : Key) (hq : LeftOf q (diffPath2 g1.erase g2.erase)) (m : Stamp)
    (hx : pre (p ++ q) m.key = true) : g1.flat.count m = g2.flat.count m := by
  induction g1 generalizing g2 p q with
  | nil => simp [diffPath2] at hq; cases hq
  | node h H a b c iha ihb ihc =>
    rw [diffPath2_node _ _ rfl] at hq
    by_cases hr : (GTrie.node h H a b c).erase.rem = g2.erase.rem
    · simp only [hr, ↓reduceIte] at hq
      cases hsc : scan (GTrie.node h H a b c).erase g2.erase
          (unionKeys (GTrie.node h H a b c).erase g2.erase) with
      | none => rw [hsc] at hq; cases hq
      | some e =>
        rw [hsc] at hq
        have he := (scan_spec _ _ e e hsc).1.2.1
        cases g2 with
        | nil => simp [Trie.child, Trie.isNode] at he
        | node h2 H2 a2 b2 c2 =>
          rw [rem_erase _ _ _ _ _ _ hw1, rem_erase _ _ _ _ _ _ hw2] at hr
          have hH : SameCounts H H2 := (hs []).1 hr
          cases hq with
          | @here d _ _ hlt =>
            rw [count_flat_node _ _ _ _ _ _ hw1 d m hx, count_flat_node _ _ _ _ _ _ hw2 d m hx]
            have hc := (scan_spec _ _ e d hsc).2 hlt
            rw [GTrie.erase_child, GTrie.erase_child] at hc
            obtain ⟨hn, hh⟩ := hc
            rw [hH m]
            congr 1
            cases hn1 : ((GTrie.node h H a b c).child d).erase.isNode with
            | false =>
              rw [hn1] at hn
              rw [eq_nil_of_erase hn1, eq_nil_of_erase hn.symm]
            | true =>
              rw [hn1] at hn
              have w1 : WF (p ++ [d]) ((GTrie.node h H a b c).child d) := by
                obtain ⟨_, _, wa, wb, wc⟩ := hw1; cases d <;> assumption
              have w2 : WF (p ++ [d]) ((GTrie.node h2 H2 a2 b2 c2).child d) := by
                obtain ⟨_, _, wa, wb, wc⟩ := hw2; cases d <;> assumption
              rw [hash_eq_xs_flat _ _ w1, hash_eq_xs_flat _ _ w2] at hh
              exact (hs [d]).2 hh m
          | @there _ q' _ hq' =>
            have hx' : pre ((p ++ [e]) ++ q') m.key = true := by simpa using hx
            have hxe : pre (p ++ [e]) m.key = true := pre_append_left _ _ _ hx'
            rw [count_flat_node _ _ _ _ _ _ hw1 e m hxe, count_flat_node _ _ _ _ _ _ hw2 e m hxe,
              hH m]
            congr 1
            obtain ⟨_, _, wa, wb, wc⟩ := hw1
            obtain ⟨_, _, wa2, wb2, wc2⟩ := hw2
            cases e
            · exact iha a2 _ wa wa2 (hs.child .zero) q' hq' hx'
            · exact ihb b2 _ wb wb2 (hs.child .one) q' hq' hx'
            · exact ihc c2 _ wc wc2 (hs.child .two) q' hq' hx'
    · simp only [hr, ↓reduceIte] at hq; cases hq

/-- Nodes of a reachable trie exist only along prefixes of inserted keys. -/
theorem Reach.nodeAt_isNode {S : List Stamp} {t : Trie} (r : Reach S t) (p : Key)
    (hn : (t.nodeAt p).isNode = true) : p = [] ∨ ∃ s ∈ S, pre p s.key = true := by
  induction r generalizing p with
  | empty =>
    cases p with
    | nil => left; rfl
    | cons d ds => cases d <;> simp [emptyTrie, Trie.child, Trie.isNode] at hn
  | @insert S t s _ ih =>
    cases p with
    | nil => left; rfl
    | cons d ds =>
      rw [insert_eq_ins] at hn
      rcases nodeAt_ins_isNode _ _ _ _ _ hn with h | h
      · rcases ih _ h with h' | ⟨s', hs', h'⟩
        · cases h'
        · right; exact ⟨s', List.mem_append_left _ hs', h'⟩
      · right; exact ⟨s, by simp, h⟩
  | prune n _ ih => exact ih p (prune_kept n p _ hn).1

theorem isNode_prune (n : Nat) (t : Trie) (ht : t.isNode = true) : (prune n t).isNode = true := by
  cases t with
  | nil => simp [Trie.isNode] at ht
  | node h a b c =>
    rw [prune]
    split <;> rfl

theorem Reach.isNode {S : List Stamp} {t : Trie} (r : Reach S t) : t.isNode = true := by
  induction r with
  | empty => rfl
  | insert s _ _ => rw [insert_eq_ins]; exact isNode_ins _ _ _
  | prune n _ ih => exact isNode_prune n _ ih

/-- **Soundness of `diff2` for real (pruned) tries.** Take any two tries built by any
interleaving of `insert` and `prune` from message lists `S1` and `S2` with 16-digit keys.
They have ghost decompositions `g1`, `g2` such that, if the hash separates the lists the
trie compares (`Sep`), then every message in a minute before the time `diff2` returns
occurs equally often in `S1` and `S2`. -/
theorem diff2_minutes_sound {S1 S2 : List Stamp} {t1 t2 : Trie} (r1 : Reach S1 t1)
    (r2 : Reach S2 t2) (hlen : ∀ s ∈ S1, s.key.length = 16) :
    ∃ g1 g2 : GTrie, g1.erase = t1 ∧ g2.erase = t2 ∧
      (∀ m, g1.flat.count m = S1.count m) ∧ (∀ m, g2.flat.count m = S2.count m) ∧
      (Sep g1 g2 → ∀ ms, diff2 t1 t2 = some ms → ∀ m : Stamp, m.key.length = 16 →
        ofDigits m.key * 1000 * 60 < ms → S1.count m = S2.count m) := by
  obtain ⟨g1, hw1, he1, hc1⟩ := r1.ghost
  obtain ⟨g2, hw2, he2, hc2⟩ := r2.ghost
  refine ⟨g1, g2, he1, he2, hc1, hc2, fun hsep ms hd m hx hlt => ?_⟩
  unfold diff2 at hd
  split at hd
  · cases hd
  · cases hd
    generalize hk : diffPath2 t1 t2 = k at hlt
    have hkl : k.length ≤ 16 := by
      have hn := diffPath2_isNode t1 t2 r1.isNode
      rw [hk] at hn
      rcases r1.nodeAt_isNode k hn with rfl | ⟨s, hs, hp⟩
      · simp
      · exact (hlen s hs) ▸ pre_length hp
    have hpadlen : (k ++ List.replicate (16 - k.length) Digit.zero).length = 16 := by
      simp; omega
    have hlt' : ofDigits m.key < ofDigits (k ++ List.replicate (16 - k.length) .zero) := by
      unfold keyToTimestamp at hlt; omega
    have hlex := lexLt_of_ofDigits_lt _ _ (by rw [hx, hpadlen]) hlt'
    obtain ⟨q, hq, hp⟩ := lt_pad_left k m.key _ hlex
    rw [← hc1, ← hc2]
    subst he1 he2
    exact diffPath2_left_ghost g1 g2 [] hw1 hw2 hsep q (hk ▸ hq) m (by simpa using hp)

/-! ## On the counterexample -/

/-- Where `diff` returned `k10` and skipped `k00`, `diff2` returns minute `k00`. -/
theorem diff2_pruned_example : diff2 t1 t2 = some (ofDigits k00 * 1000 * 60) := by decide

/-- On the unpruned tries it agrees with `diff`. -/
theorem diff2_unpruned_example :
    diff2 (fromList S1) (fromList S2) = diff (fromList S1) (fromList S2) := by decide

end Merkle
