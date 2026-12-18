import Hlc.Model

/-!
# 4. String order agrees with timestamp order

The sync code stores `timestamp.toString()` and compares those strings with
`<` / `>` (e.g. `timestampStr < existing.timestamp` in `compareMessages`, and
`WHERE excluded.timestamp > messages_pending.timestamp` in SQL). That is only
right if string order matches (millis, counter, node) order.

`toString()` is
```
  new Date(millis).toISOString()                                 -- 24 chars
  ('0000' + counter.toString(16).toUpperCase()).slice(-4)        -- 4 chars
  ('0000000000000000' + node).slice(-16)                         -- 16 chars
```
joined with `-`.

Strings are modelled as lists of UTF-16 code units (`List Nat`), which is
what JS `<` and SQLite's default `BINARY` collation compare. Every character
here is ASCII, where code unit = byte = `Char.toNat`.
-/

namespace Hlc

/-! ## Lexicographic order (JS string `<`) -/

/-- JS `a < b` on strings: compare code units left to right; a proper prefix
is smaller. -/
def LexLt : List Nat → List Nat → Prop
  | [], [] => False
  | [], _ :: _ => True
  | _ :: _, [] => False
  | a :: as, b :: bs => a < b ∨ (a = b ∧ LexLt as bs)

def decLexLt : (a b : List Nat) → Decidable (LexLt a b)
  | [], [] => isFalse id
  | [], _ :: _ => isTrue trivial
  | _ :: _, [] => isFalse id
  | x :: xs, y :: ys =>
    have := decLexLt xs ys
    inferInstanceAs (Decidable (x < y ∨ (x = y ∧ LexLt xs ys)))

instance (a b : List Nat) : Decidable (LexLt a b) := decLexLt a b

theorem lexLt_irrefl : ∀ l : List Nat, ¬ LexLt l l
  | [] => id
  | a :: as => by
    simp only [LexLt, Nat.lt_irrefl, false_or, true_and]
    exact lexLt_irrefl as

theorem lexLt_ne {a b : List Nat} (h : LexLt a b) : a ≠ b := by
  intro heq; subst heq; exact lexLt_irrefl _ h

/-- Comparing `a ++ c` with `b ++ d` when `a` and `b` have the same length:
first `a` vs `b`, then `c` vs `d`. This is why fixed-width fields compose. -/
theorem lexLt_append :
    ∀ {a b : List Nat} (c d : List Nat), a.length = b.length →
      (LexLt (a ++ c) (b ++ d) ↔ LexLt a b ∨ (a = b ∧ LexLt c d))
  | [], [], c, d, _ => by simp [LexLt]
  | [], _ :: _, _, _, h => by simp at h
  | _ :: _, [], _, _, h => by simp at h
  | x :: as, y :: bs, c, d, h => by
    simp only [List.length_cons, Nat.add_right_cancel_iff] at h
    simp only [List.cons_append, LexLt, lexLt_append c d h, List.cons.injEq]
    constructor
    · rintro (h1 | ⟨h1, h2 | ⟨h2, h3⟩⟩)
      · exact .inl (.inl h1)
      · exact .inl (.inr ⟨h1, h2⟩)
      · exact .inr ⟨⟨h1, h2⟩, h3⟩
    · rintro ((h1 | ⟨h1, h2⟩) | ⟨⟨h1, h2⟩, h3⟩)
      · exact .inl h1
      · exact .inr ⟨h1, .inl h2⟩
      · exact .inr ⟨h1, .inr ⟨h2, h3⟩⟩

/-- Mapping every code unit through a strictly increasing function keeps the
order. -/
theorem lexLt_map (f : Nat → Nat) (hf : ∀ x y, x < y → f x < f y) :
    ∀ a b : List Nat, LexLt (a.map f) (b.map f) ↔ LexLt a b
  | [], [] => Iff.rfl
  | [], _ :: _ => Iff.rfl
  | _ :: _, [] => Iff.rfl
  | x :: as, y :: bs => by
    have hlt : f x < f y ↔ x < y := by
      constructor
      · intro h
        rcases Nat.lt_trichotomy x y with h1 | rfl | h1
        · exact h1
        · omega
        · have := hf _ _ h1; omega
      · exact hf x y
    have heq : f x = f y ↔ x = y := by
      constructor
      · intro h
        rcases Nat.lt_trichotomy x y with h1 | h1 | h1
        · have := hf _ _ h1; omega
        · exact h1
        · have := hf _ _ h1; omega
      · intro h; rw [h]
    simp only [List.map_cons, LexLt, hlt, heq, lexLt_map f hf as bs]

/-- If an encoding is order-preserving on a set, it is injective there. -/
theorem enc_eq_iff_of_lt_iff {P : Nat → Prop} (enc : Nat → List Nat)
    (h : ∀ n m, P n → P m → (n < m ↔ LexLt (enc n) (enc m)))
    {n m : Nat} (hn : P n) (hm : P m) : enc n = enc m ↔ n = m := by
  constructor
  · intro he
    rcases Nat.lt_trichotomy n m with h1 | h1 | h1
    · exact absurd he (lexLt_ne ((h n m hn hm).1 h1))
    · exact h1
    · exact absurd he.symm (lexLt_ne ((h m n hm hn).1 h1))
  · intro h; rw [h]

/-! ## Fixed-width digit strings -/

/-- `k` digits of `n` in base `b`, most significant first, as digit values.
For `n < b ^ k` this is `n` left-padded with zeros to width `k`. -/
def digits (b : Nat) : Nat → Nat → List Nat
  | 0, _ => []
  | k + 1, n => (n / b ^ k) :: digits b k (n % b ^ k)

theorem digits_length (b : Nat) : ∀ k n, (digits b k n).length = k
  | 0, _ => rfl
  | k + 1, n => by simp [digits, digits_length b k]

/-- Splitting a number into quotient and remainder by `p` and comparing those
lexicographically is the same as comparing the number. -/
theorem lt_iff_divmod {p : Nat} (hp : 0 < p) (n m : Nat) :
    n < m ↔ n / p < m / p ∨ (n / p = m / p ∧ n % p < m % p) := by
  have hn := Nat.div_add_mod n p
  have hm := Nat.div_add_mod m p
  have hn' := Nat.mod_lt n hp
  have hm' := Nat.mod_lt m hp
  constructor
  · intro h
    rcases Nat.lt_trichotomy (n / p) (m / p) with h1 | h1 | h1
    · exact .inl h1
    · refine .inr ⟨h1, ?_⟩
      rw [h1] at hn
      omega
    · exfalso
      have := Nat.mul_le_mul_left p h1
      rw [Nat.mul_succ] at this
      omega
  · rintro (h1 | ⟨h1, h2⟩)
    · have := Nat.mul_le_mul_left p h1
      rw [Nat.mul_succ] at this
      omega
    · rw [h1] at hn
      omega

/-- Fixed-width base-`b` digits are order-preserving: for numbers that fit
in `k` digits, numeric order = lexicographic order of the digit lists. -/
theorem digits_lt_iff {b : Nat} (hb : 0 < b) :
    ∀ k n m, n < b ^ k → m < b ^ k → (n < m ↔ LexLt (digits b k n) (digits b k m))
  | 0, n, m, hn, hm => by
    rw [Nat.pow_zero] at hn hm
    show n < m ↔ LexLt [] []
    constructor
    · intro h; omega
    · intro h; exact h.elim
  | k + 1, n, m, _, _ => by
    have hp : 0 < b ^ k := Nat.pow_pos hb
    simp only [digits, LexLt]
    rw [← digits_lt_iff hb k (n % b ^ k) (m % b ^ k) (Nat.mod_lt n hp) (Nat.mod_lt m hp)]
    exact lt_iff_divmod hp n m

/-! ## The three fields of `toString()` -/

/-- One uppercase hex digit as its ASCII code: `0`–`9` are 48–57, `A`–`F`
are 65–70. Increasing everywhere, which is the whole reason uppercase hex
sorts correctly (`'9' < 'A'`). -/
def hexChar (d : Nat) : Nat := if d < 10 then 48 + d else 55 + d

theorem hexChar_strictMono : ∀ x y, x < y → hexChar x < hexChar y := by
  intro x y h; unfold hexChar; split <;> split <;> omega

/-- `('0000' + counter.toString(16).toUpperCase()).slice(-4)` for
`counter ≤ 0xFFFF`. `RoundTrip.lean` checks it against a direct
transcription of the JS for every counter value. -/
def hex4 (c : Nat) : List Nat := (digits 16 4 c).map hexChar

theorem hex4_length (c : Nat) : (hex4 c).length = 4 := by
  simp [hex4, digits_length]

theorem hex4_lt_iff {c d : Nat} (hc : c ≤ MAX_COUNTER) (hd : d ≤ MAX_COUNTER) :
    c < d ↔ LexLt (hex4 c) (hex4 d) := by
  unfold hex4
  rw [lexLt_map hexChar hexChar_strictMono]
  exact digits_lt_iff (by decide) 4 c d
    (by unfold MAX_COUNTER at hc; omega) (by unfold MAX_COUNTER at hd; omega)

/-- `('0000000000000000' + node).slice(-16)` on code units: prepend 16 `'0'`s
(48), then keep the last 16. -/
def pad16 (node : List Nat) : List Nat :=
  (List.replicate 16 48 ++ node).drop node.length

theorem pad16_length (node : List Nat) : (pad16 node).length = 16 := by
  simp [pad16]; omega

/-- A node id that is already 16 characters is unchanged by the padding. -/
theorem pad16_of_length (node : List Nat) (h : node.length = 16) :
    pad16 node = node := by
  simp [pad16, h]

/-- A node id as UTF-16 code units (ASCII here, so `Char.toNat`). -/
def nodeUnits (s : String) : List Nat := s.toList.map Char.toNat

/-- Any fixed-width, order-preserving rendering of millis.
`new Date(millis).toISOString()` is assumed to be one with `width = 24` and
`bound = 253402300799999` (9999-12-31T23:59:59.999Z): every field is
zero-padded and they run from most to least significant. That calendar fact
is **assumed, not proved** here (see README). `decimalMillis` below is a
proven instance, which shows the hypotheses can be met. -/
structure MillisEncoding where
  width : Nat
  bound : Nat
  enc : Nat → List Nat
  length_enc : ∀ n, n ≤ bound → (enc n).length = width
  lt_iff : ∀ n m, n ≤ bound → m ≤ bound → (n < m ↔ LexLt (enc n) (enc m))

/-- 15-digit zero-padded decimal millis: a fully proven `MillisEncoding`. -/
def decimalMillis : MillisEncoding where
  width := 15
  bound := 10 ^ 15 - 1
  enc n := (digits 10 15 n).map (48 + ·)
  length_enc n _ := by simp [digits_length]
  lt_iff n m hn hm := by
    rw [lexLt_map (48 + ·) (fun x y h => by omega)]
    exact digits_lt_iff (by decide) 15 n m (by omega) (by omega)

def DASH : Nat := 45 -- '-'

/-- `Timestamp.toString()`, parameterised by the millis rendering. -/
def encode (E : MillisEncoding) (t : Timestamp) : List Nat :=
  E.enc t.millis ++ ([DASH] ++ (hex4 t.counter ++ ([DASH] ++ pad16 (nodeUnits t.node))))

/-- A timestamp `toString()` can render faithfully: millis in range of the
millis encoding, counter in 4 hex digits. -/
structure Encodable (E : MillisEncoding) (t : Timestamp) : Prop where
  millis_le : t.millis ≤ E.bound
  counter_le : t.counter ≤ MAX_COUNTER

/-- The order sync needs: (millis, counter) first, then the *padded* node
string. -/
def EncLt (t u : Timestamp) : Prop :=
  Before t u ∨
    (t.millis = u.millis ∧ t.counter = u.counter ∧
      LexLt (pad16 (nodeUnits t.node)) (pad16 (nodeUnits u.node)))

/-- **Order agreement.** For encodable timestamps, comparing `toString()`
strings with `<` is exactly (millis, counter, padded node) order. -/
theorem encode_lt_iff (E : MillisEncoding) {t u : Timestamp}
    (ht : Encodable E t) (hu : Encodable E u) :
    LexLt (encode E t) (encode E u) ↔ EncLt t u := by
  unfold encode EncLt Before
  rw [lexLt_append _ _ (by rw [E.length_enc _ ht.millis_le, E.length_enc _ hu.millis_le]),
    lexLt_append _ _ rfl,
    lexLt_append _ _ (by rw [hex4_length, hex4_length]),
    lexLt_append _ _ rfl,
    ← E.lt_iff _ _ ht.millis_le hu.millis_le,
    enc_eq_iff_of_lt_iff E.enc E.lt_iff ht.millis_le hu.millis_le,
    ← hex4_lt_iff ht.counter_le hu.counter_le,
    enc_eq_iff_of_lt_iff (P := (· ≤ MAX_COUNTER)) hex4 (fun _ _ => hex4_lt_iff)
      ht.counter_le hu.counter_le]
  simp only [LexLt, Nat.lt_irrefl, false_or, true_and, or_false]
  constructor
  · rintro (h | ⟨h1, h2 | ⟨h2, h3⟩⟩)
    · exact .inl (.inl h)
    · exact .inl (.inr ⟨h1, h2⟩)
    · exact .inr ⟨h1, h2, h3⟩
  · rintro ((h | ⟨h1, h2⟩) | ⟨h1, h2, h3⟩)
    · exact .inl h
    · exact .inr ⟨h1, .inl h2⟩
    · exact .inr ⟨h1, .inr ⟨h2, h3⟩⟩

/-- **Equality agreement.** Two encodable timestamps have the same string iff
millis, counter and *padded* node agree. Note: padded, not raw — see
`RoundTrip.lean`. -/
theorem encode_eq_iff (E : MillisEncoding) {t u : Timestamp}
    (ht : Encodable E t) (hu : Encodable E u) :
    encode E t = encode E u ↔
      t.millis = u.millis ∧ t.counter = u.counter ∧
        pad16 (nodeUnits t.node) = pad16 (nodeUnits u.node) := by
  unfold encode
  constructor
  · intro h
    obtain ⟨h1, h⟩ := List.append_inj h
      (by rw [E.length_enc _ ht.millis_le, E.length_enc _ hu.millis_le])
    obtain ⟨-, h⟩ := List.append_inj h rfl
    obtain ⟨h2, h⟩ := List.append_inj h (by rw [hex4_length, hex4_length])
    obtain ⟨-, h3⟩ := List.append_inj h rfl
    exact ⟨(enc_eq_iff_of_lt_iff E.enc E.lt_iff ht.millis_le hu.millis_le).1 h1,
      (enc_eq_iff_of_lt_iff (P := (· ≤ MAX_COUNTER)) hex4 (fun _ _ => hex4_lt_iff)
        ht.counter_le hu.counter_le).1 h2, h3⟩
  · rintro ⟨h1, h2, h3⟩
    rw [h1, h2, h3]

/-- What sync relies on, for real node ids (exactly 16 characters, as
`makeClientId` produces): string `<` is (millis, counter, node) order, and the
HLC order `Before` implies string `<`. -/
theorem encode_lt_iff_of_node16 (E : MillisEncoding) {t u : Timestamp}
    (ht : Encodable E t) (hu : Encodable E u)
    (hnt : (nodeUnits t.node).length = 16) (hnu : (nodeUnits u.node).length = 16) :
    LexLt (encode E t) (encode E u) ↔
      Before t u ∨
        (t.millis = u.millis ∧ t.counter = u.counter ∧
          LexLt (nodeUnits t.node) (nodeUnits u.node)) := by
  rw [encode_lt_iff E ht hu, EncLt, pad16_of_length _ hnt, pad16_of_length _ hnu]

theorem encode_lt_of_before (E : MillisEncoding) {t u : Timestamp}
    (ht : Encodable E t) (hu : Encodable E u) (h : Before t u) :
    LexLt (encode E t) (encode E u) :=
  (encode_lt_iff E ht hu).2 (.inl h)

end Hlc
