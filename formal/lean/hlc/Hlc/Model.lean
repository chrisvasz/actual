/-
  Model of the hybrid logical clock in `packages/crdt/src/crdt/timestamp.ts`.

  The TS code keeps one mutable global clock and reads `Date.now()` inside
  `send` / `recv`. Here both are explicit arguments: the clock state goes in,
  the new clock state comes out, and `phys` stands in for `Date.now()`.

  In the TS code the returned timestamp is a fresh copy of the new clock
  state, so "new clock state" and "returned timestamp" are the same value.
  On error the TS code throws *before* mutating the clock, so an error
  leaves the clock unchanged (see `Hlc.step` / `Hlc.run` in `Clock.lean`).
-/

namespace Hlc

/-- `Timestamp._state` in the TS code. JS numbers become `Nat`: millis and
counters are never negative here (`parse` rejects `millis < 0`, counters only
grow from 0). -/
structure Timestamp where
  millis : Nat
  counter : Nat
  node : String
  deriving Repr, DecidableEq

/-- `config.maxDrift`. Defaults to 5 minutes, but `Timestamp.init` can change
it, so it is a parameter. -/
structure Config where
  maxDrift : Nat := 5 * 60 * 1000
  deriving Repr

/-- `const MAX_COUNTER = parseInt('0xFFFF')`. -/
def MAX_COUNTER : Nat := 0xFFFF

/-- `Timestamp.ClockDriftError` and `Timestamp.OverflowError`. -/
inductive ClockError where
  | clockDrift
  | overflow
  deriving Repr, DecidableEq

/-- `Timestamp.send()`, line by line.

`lNew - phys` uses truncated `Nat` subtraction; since `lNew = max lOld phys ≥
phys` it equals the JS difference. -/
def send (cfg : Config) (clock : Timestamp) (phys : Nat) :
    Except ClockError Timestamp :=
  -- unpack the clock.timestamp logical time and counter
  let lOld := clock.millis
  let cOld := clock.counter
  -- calculate the next logical time and counter
  let lNew := max lOld phys
  let cNew := if lOld = lNew then cOld + 1 else 0
  -- check the result for drift and counter overflow
  if lNew - phys > cfg.maxDrift then .error .clockDrift
  else if cNew > MAX_COUNTER then .error .overflow
  -- repack the logical time/counter
  else .ok { clock with millis := lNew, counter := cNew }

/-- The counter rule in `Timestamp.recv`:
* if all logical clocks are equal, increment the max counter
* if max = old > message, increment local counter
* if max = message > old, increment message counter
* otherwise, clocks are monotonic, reset counter -/
def recvCounter (lOld cOld lMsg cMsg lNew : Nat) : Nat :=
  if lNew = lOld ∧ lNew = lMsg then max cOld cMsg + 1
  else if lNew = lOld then cOld + 1
  else if lNew = lMsg then cMsg + 1
  else 0

/-- `Timestamp.recv(msg)`, line by line.

The first drift check is `lMsg - phys > maxDrift`. In JS the difference can be
negative; with `Nat` it truncates to 0. Both are `≤ maxDrift` then, so the
check gives the same answer. The second check has `lNew ≥ phys`, so no
truncation happens. -/
def recv (cfg : Config) (clock : Timestamp) (msg : Timestamp) (phys : Nat) :
    Except ClockError Timestamp :=
  -- unpack the message wall time/counter
  let lMsg := msg.millis
  let cMsg := msg.counter
  if lMsg - phys > cfg.maxDrift then .error .clockDrift
  else
    -- unpack the clock.timestamp logical time and counter
    let lOld := clock.millis
    let cOld := clock.counter
    -- calculate the next logical time and counter
    let lNew := max (max lOld phys) lMsg
    let cNew := recvCounter lOld cOld lMsg cMsg lNew
    -- check the result for drift and counter overflow
    if lNew - phys > cfg.maxDrift then .error .clockDrift
    else if cNew > MAX_COUNTER then .error .overflow
    -- repack the logical time/counter
    else .ok { clock with millis := lNew, counter := cNew }

/-- The order the HLC is meant to have on (millis, counter): lexicographic,
strict. The node is not part of it (it only breaks ties in the string order,
see `Encoding.lean`). -/
def Before (a b : Timestamp) : Prop :=
  a.millis < b.millis ∨ (a.millis = b.millis ∧ a.counter < b.counter)

instance (a b : Timestamp) : Decidable (Before a b) := by
  unfold Before; infer_instance

theorem Before.trans {a b c : Timestamp} :
    Before a b → Before b c → Before a c := by
  unfold Before; omega

theorem Before.irrefl (a : Timestamp) : ¬ Before a a := by
  unfold Before; omega

theorem Before.ne {a b : Timestamp} (h : Before a b) : a ≠ b := by
  intro heq; subst heq; exact Before.irrefl _ h

end Hlc
