/-!
# Model of `packages/crdt/src/crdt/merkle.ts`

The TypeScript trie is a JS object with optional children `'0' | '1' | '2'` and an
optional numeric `hash`. We model it as an inductive type in which `nil` stands for an
absent child (`undefined`) and `node h c0 c1 c2` for a present object with hash `h`.

Abstractions (see README for the full list of model-vs-TS differences):
* A timestamp is abstracted to a `Stamp`: its trie key (the minute count written in
  base 3) and its 32-bit hash. `murmurhash` is not modelled.
* Hashes are `BitVec 32` with XOR. In JS, `a ^ b` yields a signed int32, but every stored
  hash is the result of `^` so the representation is consistently int32, which is
  isomorphic to `BitVec 32` under XOR.
* Base-3 digits are a three-constructor type `Digit` rather than `Fin 3` (isomorphic,
  but pattern matching is total and proofs are simpler).
-/

namespace Merkle

abbrev Hash := BitVec 32

inductive Digit where
  | zero
  | one
  | two
  deriving DecidableEq, Repr

namespace Digit
def toNat : Digit → Nat
  | zero => 0
  | one => 1
  | two => 2

instance decForall (P : Digit → Prop) [DecidablePred P] : Decidable (∀ d, P d) :=
  decidable_of_iff (P .zero ∧ P .one ∧ P .two)
    ⟨fun ⟨a, b, c⟩ d => by cases d <;> assumption, fun h => ⟨h _, h _, h _⟩⟩
end Digit

/-- A trie key: base-3 digits, most significant first (what `toString(3)` produces). -/
abbrev Key := List Digit

/-- Abstract timestamp: its key (minute count in base 3) and its hash. -/
structure Stamp where
  key : Key
  hash : Hash
  deriving DecidableEq, Repr

inductive Trie where
  | nil : Trie
  | node (h : Hash) (c0 c1 c2 : Trie) : Trie
  deriving DecidableEq, Repr

namespace Trie

def isNode : Trie → Bool
  | nil => false
  | node .. => true

/-- `trie.hash || 0`. -/
def hash : Trie → Hash
  | nil => 0
  | node h _ _ _ => h

/-- `trie[d]` (absent children are `nil`). -/
def child : Trie → Digit → Trie
  | nil, _ => nil
  | node _ a _ _, .zero => a
  | node _ _ b _, .one => b
  | node _ _ _ c, .two => c

/-- `Object.assign({}, t, { hash: v })`; on an absent node this creates `{ hash: v }`. -/
def setHash : Trie → Hash → Trie
  | nil, v => node v nil nil nil
  | node _ a b c, v => node v a b c

/-- `Object.assign({}, t, { [d]: x })`. -/
def setChild : Trie → Digit → Trie → Trie
  | nil, .zero, x => node 0 x nil nil
  | nil, .one, x => node 0 nil x nil
  | nil, .two, x => node 0 nil nil x
  | node h _ b c, .zero, x => node h x b c
  | node h a _ c, .one, x => node h a x c
  | node h a b _, .two, x => node h a b x

/-- `t || {}`. -/
def orEmpty : Trie → Trie
  | nil => node 0 nil nil nil
  | node h a b c => node h a b c

/-- The node reached by following path `p` (`nil` if it is absent). -/
def nodeAt : Trie → Key → Trie
  | t, [] => t
  | t, d :: ds => (t.child d).nodeAt ds

/-- Hash of the node at path `p`, `0` if absent. -/
def hashAt (t : Trie) (p : Key) : Hash := (t.nodeAt p).hash

end Trie

open Trie

/-- `emptyTrie()` = `{ hash: 0 }`. -/
def emptyTrie : Trie := .node 0 .nil .nil .nil

/-! ## `insert` / `insertKey`, transcribed from the TS -/

/--
```ts
function insertKey(trie, key, hash) {
  if (key.length === 0) return trie;
  const c = key[0];
  const n = trie[c] || {};
  return Object.assign({}, trie, {
    [c]: Object.assign({}, n, insertKey(n, key.slice(1), hash), {
      hash: (n.hash || 0) ^ hash,
    }),
  });
}
```
(`Object.assign({}, n, insertKey(n, …))` equals `insertKey(n, …)`, because `insertKey`
returns a copy of `n` with at most one child replaced.)
-/
def insertKey : Trie → Key → Hash → Trie
  | t, [], _ => t
  | t, c :: cs, h =>
    let n := (t.child c).orEmpty
    t.setChild c ((insertKey n cs h).setHash (n.hash ^^^ h))

/--
```ts
function insert(trie, timestamp) {
  const hash = timestamp.hash();
  const key = Number(Math.floor(timestamp.millis() / 1000 / 60)).toString(3);
  trie = Object.assign({}, trie, { hash: (trie.hash || 0) ^ hash });
  return insertKey(trie, key, hash);
}
```
-/
def insert (t : Trie) (s : Stamp) : Trie :=
  insertKey (t.setHash (t.hash ^^^ s.hash)) s.key s.hash

/--
`build` before the fix:
```ts
export function build(timestamps) {
  const trie = emptyTrie();
  for (const timestamp of timestamps) {
    insert(trie, timestamp);   // result discarded!
  }
  return trie;
}
```
-/
def buildOld (timestamps : List Stamp) : Trie := Id.run do
  let trie := emptyTrie
  for timestamp in timestamps do
    let _discarded := insert trie timestamp
    pure ()
  return trie

/--
`build` after the fix:
```ts
export function build(timestamps) {
  let trie = emptyTrie();
  for (const timestamp of timestamps) {
    trie = insert(trie, timestamp);
  }
  return trie;
}
```
-/
def build (timestamps : List Stamp) : Trie := Id.run do
  let mut trie := emptyTrie
  for timestamp in timestamps do
    trie := insert trie timestamp
  return trie

/-- What `build` was meant to do (and what the sync code does by hand):
fold `insert` over the timestamps starting from `emptyTrie`. -/
def fromList (S : List Stamp) : Trie := S.foldl insert emptyTrie

/-! ## `prune` -/

def allDigits : List Digit := [.zero, .one, .two]

/-- `getKeys(trie)` sorted: the present children, in ascending order. -/
def presentKeys (t : Trie) : List Digit := allDigits.filter (fun d => (t.child d).isNode)

/-- `keys.slice(-n)`. Note the JS quirk: `slice(-0)` is `slice(0)`, i.e. *all* keys. -/
def lastN (n : Nat) (ks : List Digit) : List Digit :=
  if n = 0 then ks else ks.drop (ks.length - n)

/--
```ts
export function prune(trie, n = 2) {
  if (!trie.hash) return trie;
  const keys = getKeys(trie); keys.sort(...);
  const next = { hash: trie.hash };
  for (const k of keys.slice(-n)) next[k] = prune(trie[k], n);
  return next;
}
```
-/
def prune (n : Nat) : Trie → Trie
  | .nil => .nil
  | .node h a b c =>
    if h = 0 then .node h a b c
    else
      let ks := lastN n (presentKeys (.node h a b c))
      .node h (if .zero ∈ ks then prune n a else .nil)
        (if .one ∈ ks then prune n b else .nil)
        (if .two ∈ ks then prune n c else .nil)

/-! ## `keyToTimestamp` and `diff` -/

/-- `parseInt(digits, 3)`. -/
def ofDigits : Key → Nat
  | [] => 0
  | d :: ds => d.toNat * 3 ^ ds.length + ofDigits ds

/--
```ts
export function keyToTimestamp(key) {
  const fullkey = key + '0'.repeat(16 - key.length);
  return parseInt(fullkey, 3) * 1000 * 60;
}
```
Discrepancy: for `key.length > 16` JS throws `RangeError` (negative repeat count); here
the truncated subtraction pads with nothing. See README ("year 2051").
-/
def keyToTimestamp (k : Key) : Nat :=
  ofDigits (k ++ List.replicate (16 - k.length) .zero) * 1000 * 60

/-- The inner `for` loop of `diff`, over boolean facts per digit:
`p1 d` = `node1[d]` present, `p2 d` = `node2[d]` present, `ne d` = their hashes differ. -/
def scanB (p1 p2 ne : Digit → Bool) : List Digit → Option Digit
  | [] => none
  | k :: ks =>
    if !p1 k || !p2 k then none          -- `if (!next1 || !next2) break;`
    else if ne k then some k             -- `if (next1.hash !== next2.hash) { diffkey = key; break; }`
    else scanB p1 p2 ne ks

/-- The sorted union of the keys of two nodes. -/
def unionB (p1 p2 : Digit → Bool) : List Digit := allDigits.filter (fun d => p1 d || p2 d)

def scan (n1 n2 : Trie) : List Digit → Option Digit :=
  scanB (fun d => (n1.child d).isNode) (fun d => (n2.child d).isNode)
    (fun d => decide ((n1.child d).hash ≠ (n2.child d).hash))

def unionKeys (n1 n2 : Trie) : List Digit :=
  unionB (fun d => (n1.child d).isNode) (fun d => (n2.child d).isNode)

/-- The `while (true)` loop of `diff`: the key `k` it accumulates before returning. -/
def diffPath : Trie → Trie → Key
  | .nil, _ => []
  | .node h a b c, n2 =>
    match scan (.node h a b c) n2 (unionKeys (.node h a b c) n2) with
    | none => []
    | some .zero => .zero :: diffPath a (n2.child .zero)
    | some .one => .one :: diffPath b (n2.child .one)
    | some .two => .two :: diffPath c (n2.child .two)

/-- `diff(trie1, trie2)`: `none` is JS `null`. -/
def diff (t1 t2 : Trie) : Option Nat :=
  if t1.hash = t2.hash then none else some (keyToTimestamp (diffPath t1 t2))

/-! ## The key of a minute count: `Number(minutes).toString(3)` -/

def Digit.ofNat3 (r : Nat) : Digit :=
  if r = 0 then .zero else if r = 1 then .one else .two

def toBase3Aux : Nat → Nat → Key → Key
  | 0, _, acc => acc
  | fuel + 1, m, acc =>
    if m = 0 then acc else toBase3Aux fuel (m / 3) (Digit.ofNat3 (m % 3) :: acc)

/-- `m.toString(3)` (exact for `m < 3^64`). -/
def toBase3 (m : Nat) : Key := if m = 0 then [.zero] else toBase3Aux 64 m []

end Merkle
