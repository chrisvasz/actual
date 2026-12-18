import Merkle.Prune

/-!
# Theorem 4: what `diff` guarantees

Pure trie facts (any two tries, pruned or not):
* `diff_eq_none_iff` — `diff = none` iff the root hashes are equal.
* `diffPath_left` — every node strictly *left of* the returned path (a sibling with a
  smaller digit at some level) has the same presence and the same hash in both tries.
* `diffPath_ne` — if the roots differ, the node at the returned path differs too.

Meaning for unpruned tries (built by `fromList`), where hashes are XOR-aggregates:
* `diff_sound_unpruned` — the XOR over every left-of-path block agrees.
* `diff_minutes_unpruned` — for every 16-digit minute `x` earlier than the returned time,
  some aligned block containing `x` has equal XOR in both message sets.
* `diff_minutes_separating` — under an idealised-hash assumption (`Separating`: equal XOR
  of a block implies equal contents), the two sets agree on every earlier minute.

Under pruning, `diffPath_left` still holds, but a node absent from *both* tries is no
longer known to be empty, so it says nothing about pruned-off blocks. `Examples.lean`
shows `diff` skipping a differing minute.
-/

namespace Merkle
open Trie

theorem diff_eq_none_iff (t1 t2 : Trie) : diff t1 t2 = none ↔ t1.hash = t2.hash := by
  unfold diff; split <;> simp_all

/-! ## The scan over child keys, by exhaustion over the nine booleans -/

def dfun (a b c : Bool) : Digit → Bool
  | .zero => a
  | .one => b
  | .two => c

theorem dfun_eta (p : Digit → Bool) : dfun (p .zero) (p .one) (p .two) = p := by
  funext x; cases x <;> rfl

theorem scanB_tab : ∀ (a0 a1 a2 b0 b1 b2 n0 n1 n2 : Bool) (e d : Digit),
    scanB (dfun a0 a1 a2) (dfun b0 b1 b2) (dfun n0 n1 n2)
        (unionB (dfun a0 a1 a2) (dfun b0 b1 b2)) = some e →
      (dfun a0 a1 a2 e = true ∧ dfun b0 b1 b2 e = true ∧ dfun n0 n1 n2 e = true) ∧
      (d.toNat < e.toNat →
        dfun a0 a1 a2 d = dfun b0 b1 b2 d ∧ (dfun a0 a1 a2 d = true → dfun n0 n1 n2 d = false)) := by
  decide

theorem scanB_spec (p1 p2 ne : Digit → Bool) (e d : Digit)
    (hs : scanB p1 p2 ne (unionB p1 p2) = some e) :
    (p1 e = true ∧ p2 e = true ∧ ne e = true) ∧
      (d.toNat < e.toNat → p1 d = p2 d ∧ (p1 d = true → ne d = false)) := by
  have key := scanB_tab (p1 .zero) (p1 .one) (p1 .two) (p2 .zero) (p2 .one) (p2 .two)
    (ne .zero) (ne .one) (ne .two) e d
  rw [dfun_eta p1, dfun_eta p2, dfun_eta ne] at key
  exact key hs

/-- If the scan picks `e`: `e` is present in both with different hashes, and every smaller
digit is present in both or in neither, with equal hashes. -/
theorem scan_spec (t1 t2 : Trie) (e d : Digit)
    (hs : scan t1 t2 (unionKeys t1 t2) = some e) :
    ((t1.child e).isNode = true ∧ (t2.child e).isNode = true ∧
        (t1.child e).hash ≠ (t2.child e).hash) ∧
      (d.toNat < e.toNat → (t1.child d).isNode = (t2.child d).isNode ∧
        (t1.child d).hash = (t2.child d).hash) := by
  have h := scanB_spec (fun d => (t1.child d).isNode) (fun d => (t2.child d).isNode)
    (fun d => decide ((t1.child d).hash ≠ (t2.child d).hash)) e d hs
  obtain ⟨⟨h1, h2, h3⟩, h4⟩ := h
  refine ⟨⟨h1, h2, of_decide_eq_true h3⟩, fun hlt => ?_⟩
  obtain ⟨hp, hn⟩ := h4 hlt
  refine ⟨hp, ?_⟩
  cases hc : (t1.child d).isNode with
  | true =>
    have := hn hc
    simpa using this
  | false =>
    have hc2 : (t2.child d).isNode = false := by simp_all
    rw [eq_nil_of_isNode_false hc, eq_nil_of_isNode_false hc2]

/-! ## `diffPath` -/

theorem diffPath_node (t1 t2 : Trie) (h1 : t1.isNode = true) :
    diffPath t1 t2 = match scan t1 t2 (unionKeys t1 t2) with
      | none => []
      | some d => d :: diffPath (t1.child d) (t2.child d) := by
  cases t1 with
  | nil => simp [Trie.isNode] at h1
  | node h a b c =>
    rw [diffPath]
    split <;> simp_all [Trie.child]

/-- `q` is a sibling to the left of path `k`: same digits as `k` up to some level, then a
strictly smaller digit. -/
inductive LeftOf : Key → Key → Prop
  | here {d e : Digit} {rest : Key} : d.toNat < e.toNat → LeftOf [d] (e :: rest)
  | there {c : Digit} {q k : Key} : LeftOf q k → LeftOf (c :: q) (c :: k)

/-- **Theorem 4a (pure).** Every node left of the diff path is the same in both tries:
present in both or neither, with equal hashes (`0` when absent). -/
theorem diffPath_left (t1 t2 : Trie) (q : Key) (hq : LeftOf q (diffPath t1 t2)) :
    (t1.nodeAt q).isNode = (t2.nodeAt q).isNode ∧ t1.hashAt q = t2.hashAt q := by
  induction t1 generalizing t2 q with
  | nil => simp [diffPath] at hq; cases hq
  | node h a b c iha ihb ihc =>
    rw [diffPath_node _ _ rfl] at hq
    cases hs : scan (.node h a b c) t2 (unionKeys (.node h a b c) t2) with
    | none => rw [hs] at hq; cases hq
    | some e =>
      rw [hs] at hq
      cases hq with
      | @here d _ _ hlt =>
        have := (scan_spec _ _ e d hs).2 hlt
        simpa [Trie.hashAt] using this
      | @there _ q' _ hq' =>
        simp only [Trie.nodeAt_cons, Trie.hashAt_cons]
        cases e
        · exact iha _ _ hq'
        · exact ihb _ _ hq'
        · exact ihc _ _ hq'

/-- **Theorem 4b (pure).** If the roots differ, so do the nodes at the returned path. -/
theorem diffPath_ne (t1 t2 : Trie) (hne : t1.hash ≠ t2.hash) :
    t1.hashAt (diffPath t1 t2) ≠ t2.hashAt (diffPath t1 t2) := by
  induction t1 generalizing t2 with
  | nil => simpa [diffPath] using hne
  | node h a b c iha ihb ihc =>
    rw [diffPath_node _ _ rfl]
    cases hs : scan (.node h a b c) t2 (unionKeys (.node h a b c) t2) with
    | none => simpa using hne
    | some e =>
      have hd := (scan_spec _ _ e e hs).1.2.2
      simp only [Trie.hashAt_cons]
      cases e
      · exact iha _ hd
      · exact ihb _ hd
      · exact ihc _ hd

/-- The returned path leads to a node that exists in the first trie. -/
theorem diffPath_isNode (t1 t2 : Trie) (h1 : t1.isNode = true) :
    (t1.nodeAt (diffPath t1 t2)).isNode = true := by
  induction t1 generalizing t2 with
  | nil => simp [Trie.isNode] at h1
  | node h a b c iha ihb ihc =>
    rw [diffPath_node _ _ rfl]
    cases hs : scan (.node h a b c) t2 (unionKeys (.node h a b c) t2) with
    | none => exact h1
    | some e =>
      have hd := (scan_spec _ _ e e hs).1.1
      simp only [Trie.nodeAt_cons]
      cases e
      · exact iha _ hd
      · exact ihb _ hd
      · exact ihc _ hd

/-! ## Meaning for unpruned tries -/

theorem diff_sound_unpruned (S1 S2 : List Stamp) (q : Key)
    (hq : LeftOf q (diffPath (fromList S1) (fromList S2))) : agg S1 q = agg S2 q := by
  have := (diffPath_left _ _ q hq).2
  rwa [hashAt_fromList, hashAt_fromList] at this

theorem diff_progress_unpruned (S1 S2 : List Stamp) (hne : agg S1 [] ≠ agg S2 []) :
    agg S1 (diffPath (fromList S1) (fromList S2)) ≠ agg S2 (diffPath (fromList S1) (fromList S2)) := by
  have := diffPath_ne (fromList S1) (fromList S2) (by rwa [hash_fromList, hash_fromList])
  rwa [hashAt_fromList, hashAt_fromList] at this

/-! ### From padded keys to minutes -/

/-- Lexicographic `<` on digit lists (used on equal lengths). -/
def lexLt : Key → Key → Prop
  | [], _ => False
  | _ :: _, [] => False
  | a :: as, b :: bs => a.toNat < b.toNat ∨ (a = b ∧ lexLt as bs)

theorem Digit.toNat_le_two (d : Digit) : d.toNat ≤ 2 := by cases d <;> decide

theorem ofDigits_lt (x : Key) : ofDigits x < 3 ^ x.length := by
  induction x with
  | nil => simp [ofDigits]
  | cons d ds ih =>
    simp only [ofDigits, List.length_cons, Nat.pow_succ]
    cases d <;> simp [Digit.toNat] <;> omega

theorem lexLt_of_ofDigits_lt (x y : Key) (hl : x.length = y.length)
    (h : ofDigits x < ofDigits y) : lexLt x y := by
  induction x generalizing y with
  | nil => cases y <;> simp_all [ofDigits]
  | cons a as ih =>
    cases y with
    | nil => simp at hl
    | cons b bs =>
      simp only [List.length_cons, Nat.add_right_cancel_iff] at hl
      simp only [ofDigits, hl] at h
      have h1 := ofDigits_lt as
      have h2 := ofDigits_lt bs
      rw [hl] at h1
      simp only [lexLt]
      cases a <;> cases b <;> simp [Digit.toNat] at h ⊢ <;>
        first | omega | exact ih bs hl (by omega)

theorem not_lexLt_zeros (x : Key) (m : Nat) : ¬ lexLt x (List.replicate m .zero) := by
  induction x generalizing m with
  | nil => simp [lexLt]
  | cons a as ih =>
    cases m with
    | zero => simp [lexLt]
    | succ m =>
      simp only [List.replicate_succ, lexLt, Digit.toNat, Nat.not_lt_zero, false_or, not_and]
      intro _; exact ih m

/-- A key below `k` padded with zeros lies in a block left of `k`. -/
theorem lt_pad_left (k x : Key) (m : Nat) (h : lexLt x (k ++ List.replicate m .zero)) :
    ∃ q, LeftOf q k ∧ pre q x = true := by
  induction k generalizing x with
  | nil => exact absurd h (not_lexLt_zeros x m)
  | cons e k ih =>
    cases x with
    | nil => simp [lexLt] at h
    | cons y x =>
      simp only [List.cons_append, lexLt] at h
      rcases h with hlt | ⟨rfl, h⟩
      · exact ⟨[y], LeftOf.here hlt, by simp⟩
      · obtain ⟨q, hq, hp⟩ := ih x h
        exact ⟨y :: q, LeftOf.there hq, by simpa using hp⟩

/-- **Theorem 4c.** On unpruned tries whose keys are all 16 digits, if `diff` returns `ms`
then every minute `x` earlier than `ms` lies in an aligned block (`pre q x`) whose XOR is the
same in both message sets. -/
theorem diff_minutes_unpruned (S1 S2 : List Stamp) (hlen : ∀ s ∈ S1, s.key.length = 16)
    (ms : Nat) (hd : diff (fromList S1) (fromList S2) = some ms)
    (x : Key) (hx : x.length = 16) (hlt : ofDigits x * 1000 * 60 < ms) :
    ∃ q, pre q x = true ∧ agg S1 q = agg S2 q := by
  unfold diff at hd
  split at hd
  · cases hd
  · cases hd
    generalize hk : diffPath (fromList S1) (fromList S2) = k at hlt
    have hkl : k.length ≤ 16 := by
      have hn := diffPath_isNode (fromList S1) (fromList S2) (isNode_fromList S1)
      rw [hk] at hn
      rcases nodeAt_fromList_isNode S1 k hn with rfl | ⟨s, hs, hp⟩
      · simp
      · exact (hlen s hs) ▸ pre_length hp
    have hpadlen : (k ++ List.replicate (16 - k.length) Digit.zero).length = 16 := by
      simp; omega
    have hlt' : ofDigits x < ofDigits (k ++ List.replicate (16 - k.length) .zero) := by
      unfold keyToTimestamp at hlt; omega
    have hlex := lexLt_of_ofDigits_lt _ _ (by rw [hx, hpadlen]) hlt'
    obtain ⟨q, hq, hp⟩ := lt_pad_left k x _ hlex
    exact ⟨q, hp, diff_sound_unpruned S1 S2 q (hk ▸ hq)⟩

/-- Idealised hash: whenever two sets have equal XOR over a block, the block's contents agree.
No 32-bit hash satisfies this for all sets; it is the "no collision" assumption that every
merkle-sync argument relies on. -/
def Separating (S1 S2 : List Stamp) : Prop :=
  ∀ q, agg S1 q = agg S2 q →
    (S1.filter (fun s => pre q s.key)).Perm (S2.filter (fun s => pre q s.key))

theorem filter_minute (S : List Stamp) (q x : Key) (hq : pre q x = true) :
    (S.filter (fun s => pre q s.key)).filter (fun s => decide (s.key = x)) =
      S.filter (fun s => decide (s.key = x)) := by
  rw [List.filter_filter]
  apply List.filter_congr
  intro s _
  by_cases h : s.key = x <;> simp [h, hq]

/-- **Theorem 4d.** With an idealised hash, unpruned `diff` is sound: the two message sets
agree (as multisets) on every minute before the returned time. -/
theorem diff_minutes_separating (S1 S2 : List Stamp) (hsep : Separating S1 S2)
    (hlen : ∀ s ∈ S1, s.key.length = 16)
    (ms : Nat) (hd : diff (fromList S1) (fromList S2) = some ms)
    (x : Key) (hx : x.length = 16) (hlt : ofDigits x * 1000 * 60 < ms) :
    (S1.filter (fun s => decide (s.key = x))).Perm (S2.filter (fun s => decide (s.key = x))) := by
  obtain ⟨q, hp, heq⟩ := diff_minutes_unpruned S1 S2 hlen ms hd x hx hlt
  have := (hsep q heq).filter (fun s => decide (s.key = x))
  rwa [filter_minute S1 q x hp, filter_minute S2 q x hp] at this

end Merkle
