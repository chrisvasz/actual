import Hlc.Encoding

/-!
# The `parse` / `toString` round-trip gap

`Timestamp.parse` accepts any node id of at most 16 characters and keeps it
as-is, while `toString()` left-pads it to 16 with `'0'`. So
`toString(parse(s)) ≠ s` is possible, and two *different* node ids can give
the *same* string.

This file
* proves the general collision (`node` vs `"0" ++ node`), and that padding
  changes the order of short node ids (kernel-checked, no `#eval` trust);
* transcribes `parse` closely enough to run concrete counterexamples with
  `#guard`;
* checks `hex4` against a direct transcription of the JS counter rendering
  for all 65536 counter values.
-/

namespace Hlc

/-! ## Padding facts -/

theorem pad16_eq (a : List Nat) (h : a.length ≤ 16) :
    pad16 a = List.replicate (16 - a.length) 48 ++ a := by
  unfold pad16
  rw [List.drop_append_of_le_length (by rw [List.length_replicate]; exact h),
    List.drop_replicate]

/-- A leading `'0'` on a short node id is invisible after padding. -/
theorem pad16_zero_cons (a : List Nat) (h : a.length < 16) :
    pad16 (48 :: a) = pad16 a := by
  rw [pad16_eq _ (by simp; omega), pad16_eq _ (by omega)]
  have : 16 - a.length = (16 - (a.length + 1)) + 1 := by omega
  rw [this, List.replicate_succ', List.append_assoc]
  simp

theorem nodeUnits_zero_append (s : String) :
    nodeUnits ("0" ++ s) = 48 :: nodeUnits s := by
  simp [nodeUnits]

/-- **Collision.** For any node id shorter than 16 characters, the timestamps
with node `s` and with node `"0" ++ s` are different values but have the same
`toString()`. So string equality (what sync uses to spot duplicates, and what
the merkle hash is computed from) is coarser than timestamp equality. -/
theorem toString_collision (E : MillisEncoding) (m c : Nat) (s : String)
    (hs : (nodeUnits s).length < 16) :
    (⟨m, c, s⟩ : Timestamp) ≠ ⟨m, c, "0" ++ s⟩ ∧
      encode E ⟨m, c, s⟩ = encode E ⟨m, c, "0" ++ s⟩ := by
  refine ⟨?_, ?_⟩
  · intro h
    have h' := congrArg (fun t : Timestamp => (nodeUnits t.node).length) h
    simp only [nodeUnits_zero_append, List.length_cons] at h'
    omega
  · simp only [encode, nodeUnits_zero_append, pad16_zero_cons _ hs]

/-- **Padding reorders short node ids.** As raw strings `"ab" < "b"`, but
after padding `"000…0b" < "000…ab"`. The code always compares padded strings,
so the order it uses is consistent; it is just not raw-node order. -/
theorem pad16_reorders :
    LexLt [97, 98] [98] ∧ LexLt (pad16 [98]) (pad16 [97, 98]) := by
  decide

/-! ## A runnable transcription of `parse` and `toString` -/

/-- `parseInt(c, 16)` for one character, either case. -/
def hexVal? (c : Char) : Option Nat :=
  if '0' ≤ c ∧ c ≤ '9' then some (c.toNat - 48)
  else if 'a' ≤ c ∧ c ≤ 'f' then some (c.toNat - 87)
  else if 'A' ≤ c ∧ c ≤ 'F' then some (c.toNat - 55)
  else none

/-- `parseInt(s, 16)`, simplified: here every character must be a hex digit,
while JS stops at the first non-hex one (`parseInt('12zz', 16) = 0x12`). So
this is stricter than JS; every gap shown with it is also a gap in JS. -/
def parseHex? (s : String) : Option Nat :=
  if s.isEmpty then none
  else s.toList.foldlM (fun acc c => (hexVal? c).map (acc * 16 + ·)) 0

/-- `Timestamp.parse` over `decimalMillis` strings. The millis field is
decimal, which has no `-`, so there are 3 fields instead of the 5 the TS splits
an ISO date into. The checks are the TS ones: millis parses, counter parses
and is `≤ MAX_COUNTER`, node is at most 16 characters. -/
def parse (s : String) : Option Timestamp :=
  match s.splitOn "-" with
  | [m, c, n] =>
    match m.toNat?, parseHex? c with
    | some millis, some counter =>
      if counter ≤ MAX_COUNTER ∧ n.length ≤ 16 then some ⟨millis, counter, n⟩
      else none
    | _, _ => none
  | _ => none

/-- `toString()` over `decimalMillis`, as a `String`. -/
def toStr (t : Timestamp) : String :=
  String.ofList ((encode decimalMillis t).map Char.ofNat)

/- Canonical strings round-trip. -/
#guard toStr ⟨1429914222123, 0x1000, "0123456789ABCDEF"⟩ ==
  "001429914222123-1000-0123456789ABCDEF"
#guard parse "001429914222123-1000-0123456789ABCDEF" ==
  some ⟨1429914222123, 0x1000, "0123456789ABCDEF"⟩

/- Counterexample 1 (the one the task asks about): a short node id parses,
and `toString` pads it, so `toString (parse s) ≠ s`. -/
#guard (parse "001429914222123-0000-abc").map toStr ==
  some "001429914222123-0000-0000000000000abc"

/- Counterexample 2: two different parsed values, one string. -/
#guard parse "001429914222123-0000-abc" != parse "001429914222123-0000-0000000000000abc"
#guard (parse "001429914222123-0000-abc").map toStr ==
  (parse "001429914222123-0000-0000000000000abc").map toStr

/- Counterexample 3: the counter width is not checked either. `-1-` parses as
counter 1 and comes back as `-0001-`. On *raw* strings this breaks order
outright, not just among ties: `"…-1-…" > "…-0002-…"`. -/
#guard (parse "001429914222123-1-0123456789abcdef").map toStr ==
  some "001429914222123-0001-0123456789abcdef"
#guard decide ("001429914222123-1-x" > "001429914222123-0002-x")

/- Counterexample 4: lowercase hex counters parse and come back uppercase. -/
#guard (parse "001429914222123-00ff-0123456789abcdef").map toStr ==
  some "001429914222123-00FF-0123456789abcdef"

/-! ## `hex4` matches the JS counter rendering -/

/-- `('0000' + counter.toString(16).toUpperCase()).slice(-4)`, transcribed:
`Nat.toDigits 16` is `toString(16)` (lowercase), then uppercase, prepend four
`'0'`s, keep the last four. -/
def jsHex4 (c : Nat) : List Nat :=
  let s := (Nat.toDigits 16 c).map Char.toUpper
  ((List.replicate 4 '0' ++ s).drop s.length).map Char.toNat

/- Checked by evaluation for every counter `toString()` can see
(`0 … 0xFFFF`, by `send_bounds` / `recv_bounds`). -/
#guard (List.range (MAX_COUNTER + 1)).all fun c => jsHex4 c == hex4 c

end Hlc
