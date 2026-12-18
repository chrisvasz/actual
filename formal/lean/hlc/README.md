# Lean 4 model of the hybrid logical clock

A machine-checked model of the HLC in
[`packages/crdt/src/crdt/timestamp.ts`](../../../packages/crdt/src/crdt/timestamp.ts),
and proofs of the properties the sync code depends on.

```bash
cd formal/lean/hlc
lake build          # core Lean 4 only, no Mathlib; pinned in lean-toolchain
```

The build has no `sorry` and no open lemmas. Every theorem depends only on
Lean's three standard axioms (`propext`, `Classical.choice`, `Quot.sound`);
`pad16_reorders` uses none. To check, put `#print axioms Hlc.run_nodup` (or any
other name) in a file that imports `Hlc` and run `lake env lean <file>`.

| File                 | Contents                                                                    |
| -------------------- | --------------------------------------------------------------------------- |
| `Hlc/Model.lean`     | `Timestamp`, `Config`, `send`, `recv`, the (millis, counter) order `Before` |
| `Hlc/Clock.lean`     | Monotonicity, uniqueness, counter and drift bounds                          |
| `Hlc/Encoding.lean`  | `toString()` as fixed-width fields; string order = timestamp order          |
| `Hlc/RoundTrip.lean` | The `parse`/`toString` gap: proofs plus runnable counterexamples            |

## The model

- **`Timestamp`** is `(millis : Nat, counter : Nat, node : String)`, the same as
  `Timestamp._state`.
- **`send cfg clock phys`** and **`recv cfg clock msg phys`** are pure functions.
  The TS global clock becomes the `clock` argument, and `Date.now()` becomes
  `phys`. They return `Except ClockError Timestamp`, where the errors are
  `clockDrift` and `overflow`. The bodies follow the TS line by line:
  `lNew = max …`, the same `cNew` case split, then the drift check and the
  `cNew > MAX_COUNTER` check (`MAX_COUNTER = 0xFFFF`) in the same order.
- `maxDrift` is a parameter (`Config`, default `5 * 60 * 1000`), because
  `Timestamp.init` can change it.
- The returned timestamp is the new clock state, as in TS, where `send`/`recv`
  return a copy of the mutated clock.
- **`run`** applies a list of `send`/`recv` events to one clock. A failed call
  leaves the clock unchanged, because the TS code throws before calling
  `setMillis`/`setCounter`. `run` models an app that catches the error and
  continues.
- **Strings** are lists of UTF-16 code units (`List Nat`). JS `<` and SQLite's
  default `BINARY` collation both compare these, and every character involved
  is ASCII. `LexLt` is JS string `<`.
- **`toString()`** is `encode E t = enc millis ++ "-" ++ hex4 counter ++ "-" ++
pad16 node`. `E` is any fixed-width, order-preserving millis rendering (a
  `MillisEncoding`). `hex4` is four uppercase hex digits, and `pad16` is
  `('0000000000000000' + node).slice(-16)`.

## Theorems in plain English

### 1. Monotonicity (`Clock.lean`)

- `send_monotone`: if `send` succeeds, the result is strictly after the previous
  clock in (millis, counter) order.
- `recv_monotone_clock`: if `recv` succeeds, the result is strictly after the
  previous clock.
- `recv_monotone_msg`: if `recv` succeeds, the result is strictly after the
  received message. This is stronger than the `≥` the task asked for.

### 2. Uniqueness (`Clock.lean`)

- `run_spec`: over any sequence of sends, receives and failures, every output
  is after the starting clock and carries the clock's own node id. The outputs
  are strictly increasing in the order they were produced
  (`List.Pairwise Before`).
- `run_nodup`: one clock never hands out the same timestamp twice.
- `run_distinct_nodes`: two clocks with different node ids never hand out equal
  timestamps. This holds because outputs always carry the local node, never
  the message's. `send_node` and `recv_node` state that directly. The
  guarantee is only as strong as node ids being distinct. `makeClientId` makes
  that very likely, with 62 random bits, but not certain.

### 3. Bounds (`Clock.lean`)

- `send_bounds` and `recv_bounds`: every successful result has
  `counter ≤ 0xFFFF` and `phys ≤ millis ≤ phys + maxDrift`. In words, the
  logical time is never behind the local wall clock and never more than
  `maxDrift` ahead of it.

### 4. String order matches timestamp order (`Encoding.lean`)

- `digits_lt_iff`: zero-padded, fixed-width base-`b` digit strings sort like
  the numbers they spell.
- `hex4_lt_iff`: four-digit uppercase hex sorts like the counter. It needs
  `'9' < 'A'` in ASCII, so it would fail for mixed-case output.
- `lexLt_append`: concatenations of same-width fields compare field by field.
- **`encode_lt_iff`**: for timestamps `toString()` can render (millis within
  the encoding's range, counter ≤ 0xFFFF), `toString(t) < toString(u)` holds
  exactly when (millis, counter, padded node) of `t` is lexicographically less
  than that of `u`.
- **`encode_eq_iff`**: two such strings are equal exactly when millis, counter
  and the padded node are equal.
- `encode_lt_iff_of_node16`: for 16-character node ids (all real ones), the
  padded node is the node itself, so string order is exactly (millis, counter,
  node). This is the property `compareMessages`, the
  `excluded.timestamp > messages_pending.timestamp` upsert and the server's
  `WHERE timestamp > ? ORDER BY timestamp` depend on.
- `encode_lt_of_before`: if `t` is `Before` `u` in HLC order, then
  `toString(t) < toString(u)`. Together with theorem 1, a newer local
  timestamp always sorts after older ones as a string.

**Assumption (not proved):** the ISO-8601 output of `new Date(ms).toISOString()`
is treated as a `MillisEncoding`: width 24, valid up to `253402300799999`
(`9999-12-31T23:59:59.999Z`), and order-preserving. Each field is zero-padded
and the fields run from most to least significant, but the calendar
arithmetic isn't formalized. `decimalMillis`, a 15-digit decimal encoding, is
a fully proved instance, which shows the hypotheses can be satisfied. Past year
9999, JS switches to `+010000-…`, the width changes and the theorem doesn't
apply. `send_bounds` ties millis to `Date.now()`, so this can't happen in
practice.

`hex4` is also checked against a direct transcription of the JS
(`('0000' + c.toString(16).toUpperCase()).slice(-4)`) for all 65536 counter
values by `#guard`. That is a check run by evaluation, not a kernel proof.

## The round-trip gap (`RoundTrip.lean`)

`parse` accepts any node of at most 16 characters and stores it as-is, while
`toString()` left-pads it with `'0'`.

- **`toString_collision`** (proved): for any node `s` shorter than 16
  characters, `⟨m, c, s⟩` and `⟨m, c, "0" ++ s⟩` are different timestamps with
  the same `toString()`. String equality is coarser than timestamp equality.
- **`pad16_reorders`** (proved by `decide`): as raw strings `"ab" < "b"`, but
  after padding `"…0b" < "…ab"`. The code only ever compares padded strings,
  so it uses a consistent order. That order just isn't raw-node order.
- `#guard` counterexamples on a transcribed `parse`. They were also confirmed
  against the real TS by running it under Node 24:

| input                    | `Timestamp.parse(s).toString()`                                  |
| ------------------------ | ---------------------------------------------------------------- |
| `…-0000-abc`             | `…-0000-0000000000000abc` (node padded)                          |
| `…-0000-`                | `…-0000-0000000000000000` (empty node accepted)                  |
| `…-1-<node>`             | `…-0001-<node>` (counter width not checked)                      |
| `…-00ff-<node>`          | `…-00FF-<node>` (lowercase hex accepted)                         |
| `…-12zz-<node>`          | `…-0012-<node>` (`parseInt` stops at `z`; TS only, not modelled) |
| `2015-04-24T22:23:42Z-…` | `…42.000Z-…` (`Date.parse` accepts other ISO forms)              |

### Does it affect sync ordering in practice?

No, as far as the client code shows:

- **Every real node id is exactly 16 characters.** They come from
  `makeClientId()`, the last 16 hex characters of a UUID with dashes removed,
  in three places: the first-run clock (`db/index.ts` `loadClock`), the reset
  on a moved database (`budgetfiles/app.ts`, `setNode(makeClientId())`), and the
  fallback in `deserializeClock`. Shorter nodes appear only in
  `Timestamp.init()` (tests) and in `new Timestamp(…, 0, '0')` in
  `sync/index.ts`. The latter builds lower bounds for queries, never
  message timestamps.
- **The client compares only canonical strings.** It always re-serializes
  with `toString()` after `parse` (`encoder.ts` decodes with `parse`, and
  `compareMessages`, `applyMessages` and `messages_crdt` all use
  `.toString()`), so `encode_lt_iff` and `encode_eq_iff` apply directly.

The gap is still real at the edges. **The sync server stores and compares the
raw string the client sent** (`messages_binary.timestamp`,
`WHERE timestamp > ? ORDER BY timestamp`, `INSERT OR IGNORE`). It builds its
merkle trie from `Timestamp.parse(raw)`, which hashes the canonical
`toString()`. A third-party or buggy client that sent non-canonical strings
could:

1. break the server's raw ordering. `"…-1-…" > "…-0002-…"` as raw strings,
   which reorders messages within the same millisecond and can make a
   `since` query skip or repeat them.
2. store two rows for one canonical timestamp (`…-abc` and
   `…-0000000000000abc` are different raw keys). Each insert XORs the same
   hash into the merkle trie, so the second cancels the first and the tries
   disagree for good.

Neither is reachable from the official client, which only sends
`toString()` output with 16-character nodes. Making `parse` strict (exact
field widths, 16-character node, hex digits only) would close both.

## Discrepancies between model and TS

- JS numbers are modelled as `Nat`. That's sound because millis and counters
  are never negative (`parse` rejects `millis < 0`) and stay well below 2^53.
  `recv`'s first drift check `lMsg - phys` can be negative in JS, but it
  truncates to 0 in `Nat`. Either way the value is `≤ maxDrift`, so the check
  behaves the same. Every other subtraction has `lNew ≥ phys`.
- The model's `parse` (`RoundTrip.lean`) uses decimal millis and is stricter
  than JS `parseInt`. Every gap it shows also exists in the TS.
- `MAX_NODE_LENGTH` and the node check count UTF-16 units in JS; the model
  uses `String.length` (code points). They agree for ASCII.
- Not modelled: `merkle` (see the separate `formal/lean/merkle` project),
  JSON clock (de)serialization, and the save-and-restore of the clock around
  received batches in `sync/index.ts`.

## Findings

- **No bugs in `send`/`recv`.** Monotonicity, uniqueness and both bounds hold
  for every input.
- **`recv`'s first drift check is redundant** (`recv_first_check_redundant`).
  The second check always fails whenever the first does, with the same error,
  so removing the first would change nothing.
- **`parse` is lenient** (node length, counter width and case, `parseInt`
  prefixes, other ISO date forms), so `toString ∘ parse` isn't the identity
  and distinct node ids can share a string. That's harmless for the official
  client, but the server keeps raw strings, so the ordering and merkle
  problems above are possible with non-canonical input.
- Not bugs, but worth knowing: `send` throws `OverflowError` after 65536
  timestamps in one millisecond. It also keeps throwing `ClockDriftError`
  after the wall clock jumps back more than `maxDrift`, until wall time catches
  up again. `Timestamp.init({ maxDrift: 0 })` is ignored because the check is
  `if (options.maxDrift)`.
