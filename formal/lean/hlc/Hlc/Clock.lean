import Hlc.Model

/-!
# Properties of `send` and `recv`

Theorems 1–3 of the README: monotonicity, uniqueness, counter and drift bounds.
-/

namespace Hlc

/-! ## What a successful call returns -/

/-- A successful `send` returns exactly the TS update, and both error checks
passed. Every later `send` theorem is a corollary. -/
theorem send_ok {cfg : Config} {c t : Timestamp} {phys : Nat}
    (h : send cfg c phys = .ok t) :
    t.millis = max c.millis phys ∧
    t.counter = (if c.millis = max c.millis phys then c.counter + 1 else 0) ∧
    t.node = c.node ∧
    max c.millis phys - phys ≤ cfg.maxDrift ∧
    t.counter ≤ MAX_COUNTER := by
  unfold send at h
  dsimp only at h
  by_cases hd : max c.millis phys - phys > cfg.maxDrift
  · simp only [hd, ↓reduceIte] at h; cases h
  · simp only [hd, ↓reduceIte] at h
    by_cases ho : (if c.millis = max c.millis phys then c.counter + 1 else 0) > MAX_COUNTER
    · simp only [ho, ↓reduceIte] at h; cases h
    · simp only [ho, ↓reduceIte] at h
      cases h
      exact ⟨rfl, rfl, rfl, by omega, by dsimp only; omega⟩

/-- A successful `recv` returns exactly the TS update, and all three error
checks passed. -/
theorem recv_ok {cfg : Config} {c m t : Timestamp} {phys : Nat}
    (h : recv cfg c m phys = .ok t) :
    let lNew := max (max c.millis phys) m.millis
    t.millis = lNew ∧
    t.counter =
      (if lNew = c.millis ∧ lNew = m.millis then max c.counter m.counter + 1
       else if lNew = c.millis then c.counter + 1
       else if lNew = m.millis then m.counter + 1
       else 0) ∧
    t.node = c.node ∧
    lNew - phys ≤ cfg.maxDrift ∧
    t.counter ≤ MAX_COUNTER := by
  unfold recv at h
  dsimp only at h ⊢
  by_cases h1 : m.millis - phys > cfg.maxDrift
  · simp only [h1, ↓reduceIte] at h; cases h
  · simp only [h1, ↓reduceIte] at h
    by_cases hd : max (max c.millis phys) m.millis - phys > cfg.maxDrift
    · simp only [hd, ↓reduceIte] at h; cases h
    · simp only [hd, ↓reduceIte] at h
      by_cases ho :
          (if max (max c.millis phys) m.millis = c.millis ∧
                max (max c.millis phys) m.millis = m.millis then
              max c.counter m.counter + 1
            else if max (max c.millis phys) m.millis = c.millis then c.counter + 1
            else if max (max c.millis phys) m.millis = m.millis then m.counter + 1
            else 0) > MAX_COUNTER
      · simp only [ho, ↓reduceIte] at h; cases h
      · simp only [ho, ↓reduceIte] at h
        cases h
        exact ⟨rfl, rfl, rfl, by omega, by dsimp only; omega⟩

/-! ## 1. Monotonicity -/

/-- **send is strictly monotone**: a successful `send` returns a timestamp
strictly after the prior clock state in (millis, counter) order. -/
theorem send_monotone {cfg : Config} {c t : Timestamp} {phys : Nat}
    (h : send cfg c phys = .ok t) : Before c t := by
  obtain ⟨hm, hc, -, -, -⟩ := send_ok h
  unfold Before
  split at hc <;> omega

/-- **recv is strictly monotone in the local clock**. -/
theorem recv_monotone_clock {cfg : Config} {c m t : Timestamp} {phys : Nat}
    (h : recv cfg c m phys = .ok t) : Before c t := by
  obtain ⟨hm, hc, -, -, -⟩ := recv_ok h
  unfold Before
  split at hc
  · omega
  · split at hc
    · omega
    · split at hc <;> omega

/-- **recv dominates the message**: the result is strictly after the received
message's (millis, counter), not only `≥`. -/
theorem recv_monotone_msg {cfg : Config} {c m t : Timestamp} {phys : Nat}
    (h : recv cfg c m phys = .ok t) : Before m t := by
  obtain ⟨hm, hc, -, -, -⟩ := recv_ok h
  unfold Before
  split at hc
  · omega
  · split at hc
    · omega
    · split at hc <;> omega

/-! ## 3. Counter bound and drift bound -/

/-- A successful `send` has `counter ≤ 0xFFFF` and its millis lies in
`[phys, phys + maxDrift]`. -/
theorem send_bounds {cfg : Config} {c t : Timestamp} {phys : Nat}
    (h : send cfg c phys = .ok t) :
    t.counter ≤ MAX_COUNTER ∧ phys ≤ t.millis ∧ t.millis ≤ phys + cfg.maxDrift := by
  obtain ⟨hm, -, -, hd, hb⟩ := send_ok h
  omega

/-- A successful `recv` has `counter ≤ 0xFFFF` and its millis lies in
`[phys, phys + maxDrift]`. -/
theorem recv_bounds {cfg : Config} {c m t : Timestamp} {phys : Nat}
    (h : recv cfg c m phys = .ok t) :
    t.counter ≤ MAX_COUNTER ∧ phys ≤ t.millis ∧ t.millis ≤ phys + cfg.maxDrift := by
  obtain ⟨hm, -, -, hd, hb⟩ := recv_ok h
  omega

/-- Both calls keep the local node id; the message's node never leaks in. -/
theorem send_node {cfg : Config} {c t : Timestamp} {phys : Nat}
    (h : send cfg c phys = .ok t) : t.node = c.node := (send_ok h).2.2.1

theorem recv_node {cfg : Config} {c m t : Timestamp} {phys : Nat}
    (h : recv cfg c m phys = .ok t) : t.node = c.node := (recv_ok h).2.2.1

/-- Side observation: `recv`'s first drift check (`lMsg - phys > maxDrift`) is
redundant. Dropping it never changes the result, because `lNew ≥ lMsg` makes
the second check fail whenever the first does, with the same error. -/
def recvWithoutFirstCheck (cfg : Config) (clock msg : Timestamp) (phys : Nat) :
    Except ClockError Timestamp :=
  let lNew := max (max clock.millis phys) msg.millis
  let cNew :=
    if lNew = clock.millis ∧ lNew = msg.millis then max clock.counter msg.counter + 1
    else if lNew = clock.millis then clock.counter + 1
    else if lNew = msg.millis then msg.counter + 1
    else 0
  if lNew - phys > cfg.maxDrift then .error .clockDrift
  else if cNew > MAX_COUNTER then .error .overflow
  else .ok { clock with millis := lNew, counter := cNew }

theorem recv_first_check_redundant (cfg : Config) (c m : Timestamp) (phys : Nat) :
    recv cfg c m phys = recvWithoutFirstCheck cfg c m phys := by
  unfold recv recvWithoutFirstCheck
  dsimp only
  by_cases h1 : m.millis - phys > cfg.maxDrift
  · have hd : max (max c.millis phys) m.millis - phys > cfg.maxDrift := by omega
    simp only [h1, hd, ↓reduceIte]
  · simp only [h1, ↓reduceIte]

/-! ## 2. Uniqueness -/

/-- One thing that can happen to a clock: the app calls `send()` (`Date.now()`
returns `phys`), or it calls `recv(msg)`. -/
inductive Event where
  | send (phys : Nat)
  | recv (msg : Timestamp) (phys : Nat)
  deriving Repr

def step (cfg : Config) (c : Timestamp) : Event → Except ClockError Timestamp
  | .send phys => send cfg c phys
  | .recv msg phys => recv cfg c msg phys

/-- Run a sequence of events against one clock and collect every timestamp
it returns. A failed call throws in TS before touching the clock, so it adds
nothing and the clock carries on unchanged. That models an app that catches
the error and keeps going. -/
def run (cfg : Config) (c : Timestamp) : List Event → List Timestamp
  | [] => []
  | e :: es =>
    match step cfg c e with
    | .ok t => t :: run cfg t es
    | .error _ => run cfg c es

theorem step_monotone {cfg : Config} {c t : Timestamp} {e : Event}
    (h : step cfg c e = .ok t) : Before c t ∧ t.node = c.node := by
  cases e with
  | send phys => exact ⟨send_monotone h, send_node h⟩
  | recv m phys => exact ⟨recv_monotone_clock h, recv_node h⟩

/-- Everything a run returns is after the starting clock, carries the
clock's node id, and the outputs are strictly increasing in the order they
were produced. -/
theorem run_spec (cfg : Config) (es : List Event) :
    ∀ c : Timestamp,
      (∀ t ∈ run cfg c es, Before c t ∧ t.node = c.node) ∧
      (run cfg c es).Pairwise Before := by
  induction es with
  | nil => intro c; simp [run]
  | cons e es ih =>
    intro c
    unfold run
    split
    · rename_i t ht
      obtain ⟨hct, hnode⟩ := step_monotone ht
      obtain ⟨ihall, ihpw⟩ := ih t
      refine ⟨?_, ?_⟩
      · intro u hu
        simp only [List.mem_cons] at hu
        rcases hu with rfl | hu
        · exact ⟨hct, hnode⟩
        · obtain ⟨h1, h2⟩ := ihall u hu
          exact ⟨Before.trans hct h1, h2.trans hnode⟩
      · exact List.Pairwise.cons (fun u hu => (ihall u hu).1) ihpw
    · exact ih c

/-- **Uniqueness within one node**: one clock never returns the same
timestamp twice, whatever mix of `send`, `recv` and errors happens. -/
theorem run_nodup (cfg : Config) (c : Timestamp) (es : List Event) :
    (run cfg c es).Nodup :=
  ((run_spec cfg es c).2).imp Before.ne

/-- **Uniqueness across nodes**: two clocks with different node ids never
return equal timestamps, whatever events each one sees. This is the trivial
half: outputs carry their clock's node. It is only as strong as node ids
being distinct, which `makeClientId` makes overwhelmingly likely (62 random
bits), not certain. -/
theorem run_distinct_nodes (cfg₁ cfg₂ : Config) (c₁ c₂ : Timestamp)
    (es₁ es₂ : List Event) (hnode : c₁.node ≠ c₂.node)
    {t₁ t₂ : Timestamp} (h₁ : t₁ ∈ run cfg₁ c₁ es₁) (h₂ : t₂ ∈ run cfg₂ c₂ es₂) :
    t₁ ≠ t₂ := by
  intro heq
  apply hnode
  rw [← ((run_spec cfg₁ es₁ c₁).1 t₁ h₁).2, ← ((run_spec cfg₂ es₂ c₂).1 t₂ h₂).2, heq]

end Hlc
