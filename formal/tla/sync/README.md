# Multi-client sync: a TLA+ model checked with TLC

A TLA+ model of how Actual's clients and sync server exchange CRDT messages. TLC checks it
for safety, convergence, and how many passes a sync takes when the merkle trie is pruned.
It builds on two Lean models and takes their results as given:

- `formal/lean/hlc`: timestamps are unique and totally ordered.
- `formal/lean/merkle`: trie hash, prune and `diff` lemmas.

| File                                       | What                                                   |
| ------------------------------------------ | ------------------------------------------------------ |
| `Sync.tla`                                 | The spec: trie, clients, server, properties            |
| `MCMaster.cfg`, `MCFixed.cfg`              | Safety, with a lost message or crash                   |
| `MCMasterLive.cfg`, `MCFixedLive.cfg`      | Liveness: convergence and every sync ending            |
| `MCPassesMaster.cfg`, `MCPassesFixed.cfg`  | How many passes one `_fullSync` takes (5 writes)       |
| `MCSkip.cfg`, `MCSkipFixed.cfg`            | Can `diff` return a time later than a real difference? |
| `MCDup.cfg`, `MCDupLive.cfg`, `MCDup3.cfg` | A client that uploads non-canonical timestamp strings  |
| `tlc.sh`                                   | Runs TLC on one config                                 |

"Master" configs use `diff` as on `master`. "Fixed" configs use `diff` with the remainder
check from commit `baa4d9987` on `claude/lean-merkle-88cc34`. The `FixedDiff` constant
switches between them.

## Running

TLC needs Java 11+ and `tla2tools.jar` (not committed; `tools/` is gitignored):

```sh
cd formal/tla/sync
mkdir -p tools
curl -L -o tools/tla2tools.jar https://github.com/tlaplus/tlaplus/releases/latest/download/tla2tools.jar
./tlc.sh MCMaster.cfg
```

The runs here used TLC 2026.12.16 on Homebrew OpenJDK 24, with 8 workers on an M-series Mac.
`tlc.sh` sets `java.io.tmpdir` to `$TMPDIR`, because the default temp folder is outside
Claude Code's sandbox. It also passes `-deadlock`: a run with all writes used up and every
client idle is an expected end, not a deadlock.

## The model

**Timestamps** are triples `<<minute, counter, node>>`, compared lexicographically. Client
ids `1..N` are the node ids. Node `0` stands for the `'0'` node that
`new Timestamp(diffTime, 0, '0')` puts in a `since` value, which sorts before every real
node. The Lean HLC work proves that real timestamps behave like this.

**HLC.** A local write reads some wall-clock minute (any value in `Minutes`, which models
clock skew between clients). The new timestamp is `<<wall, 0>>` when the wall clock is
ahead of the clock; otherwise it is `<<clock.minute, clock.counter + 1>>`. Receiving a
batch moves the clock past the batch's latest timestamp (`receiveInTransaction`).

**Trie.**

- Keys are `D = 2` base-3 digits, so 9 minutes, `00`…`22`. Minute 1 is `01`, 4 is `11`,
  7 is `21`.
- A node's hash is idealised as the **set** of timestamps XORed into it, with XOR as
  symmetric difference. That makes hashes collision-free: equal hashes mean equal sets.
- `Insert`, `Prune` (keep the last 2 children of each node, including the
  `if (!trie.hash) return trie` early exit) and `Diff` transcribe `merkle.ts`.
- `Diff` scans keys in order. It stops at the first key missing on either side, or at the
  first key whose hashes differ. A missing key, or no differing key, returns the front of
  the current window; a differing key descends into that child.
- With `FixedDiff`, each step first compares the two nodes' remainders (node hash XOR its
  present children's hashes). If they differ, it returns the front of the window.

**Client** (`loot-core/src/server/sync/index.ts`):

- `log` stands for `messages_crdt`, `trie` for `clock.merkle`, and `val` for the applied
  cell value. A message's value is its own timestamp, so last-writer-wins is "the largest
  timestamp".
- `LocalWrite` is `sendMessages` → `applyMessages`: compare, apply, log, merkle insert,
  prune, all in one transaction.
- `StartSync` is `fullSync`, which calls `_fullSync(null, 0, null)`. It sends every logged
  message newer than `lastSyncedTimestamp`, including ones received from others.
- `ClientReceive` covers, as one atomic step:
  - `receiveMessages` on the response;
  - `compareMessages`: drop logged timestamps, mark as `old` anything superseded by a later
    logged write to the same cell;
  - applying the rest in timestamp order;
  - then `merkle.diff(res.merkle, clock.merkle)`.
- If `diff` returns null, the sync ends and `lastSyncedTimestamp` is set to the clock.
  Otherwise the next pass is sent at once with `since = <<diffTime, 0, 0>>`.
- The pass counter follows `count` exactly. It resets when the client wrote during the
  pass (`localTimeChanged`). The sync throws `out-of-sync` at `count >= 10` with a
  repeated `diffTime`, or at `count >= 100`.
- One sync at a time per client, as `fullSync`'s `runningFullSync` enforces.

**Server** (`sync-server/src/sync-simple.js`). `ServerHandle` is one atomic step:

1. Read rows with `timestamp > since`. This happens _before_ inserting, so a client's own
   messages are not echoed back.
2. `INSERT OR IGNORE` the client's rows, keyed by the raw timestamp string.
3. Insert into the trie the parsed timestamp of each row actually inserted.
4. Prune, then save the trie.

The response carries the rows read and the new trie.

**Faults.** `Lose(c)` drops an in-flight request or response, or crashes the client
mid-sync. Client and server state is transactional, so a crash only loses the sync in
flight. Losses are capped at `MaxLoss`.

**Fairness.** `StartSync`, `ServerHandle` and `ClientReceive` are weakly fair for every
client. Writes and losses are not fair, and both are bounded, so every behaviour ends with
"writes have stopped and clients keep syncing".

**Non-canonical timestamps.** A client in `NonCanonical` uploads every row it sends,
including messages it received from others, under raw variant `v = 1`. That is a different
string which `Timestamp.parse` maps to the same timestamp. The server's primary key is the
raw string, so `<<ts, 0>>` and `<<ts, 1>>` are two rows. A client that gets two
not-yet-logged rows with one timestamp in a single batch fails: the second
`INSERT INTO messages_crdt` hits `UNIQUE(timestamp)` and the receive rolls back.

## Properties, in plain English

| Name                 | Kind      | Meaning                                                                                                                             |
| -------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `ValIsLWW`           | invariant | Each client's value for each cell is the last-writer-wins value over the messages that client has.                                  |
| `NoServerDup`        | invariant | The server never stores one timestamp twice.                                                                                        |
| `ServerCellsAgree`   | invariant | The server never stores one timestamp with two different cells.                                                                     |
| `InteriorExact`      | invariant | After every transaction, every node that survives in a client or server trie has the exact hash (XOR of the messages in its range). |
| `RootAgreeMeansSame` | invariant | An idle client whose root hash matches the server's has exactly the server's messages.                                              |
| `NoOutOfSync`        | invariant | No sync ever throws `out-of-sync`.                                                                                                  |
| `NoDupAbort`         | invariant | No receive ever fails on `UNIQUE(timestamp)`.                                                                                       |
| `DiffNeverSkips`     | invariant | `diff` never returns a minute later than a message the client and server actually disagree on.                                      |
| `PassesBounded`      | invariant | No sync runs more than `PassBound + 1` passes.                                                                                      |
| `Convergence`        | `<>[]`    | Eventually, and from then on, every client holds exactly the server's messages and shows their LWW values.                          |
| `TriesConverge`      | `<>[]`    | Eventually, and from then on, every client's root hash equals the server's, so syncs end with `diff = null`.                        |
| `SyncsEnd`           | leads-to  | Every sync that starts eventually ends (success, error, or loss).                                                                   |

`DiffNeverSkips` compares the client's messages with the server's contents **in the
response**, not the server's current rows. Concurrent uploads from other clients don't
count as a skip.

## Results

Each run uses 2 clients and 1 cell, with `D = 2`, `MaxCounter = 4`, `SameLimit = 10` and
`HardLimit = 100`. Times are wall-clock with 8 workers.

| Config               | `diff` | Writes / minutes / losses               | Distinct states | Time     | Result                                                                                             |
| -------------------- | ------ | --------------------------------------- | --------------: | -------- | -------------------------------------------------------------------------------------------------- |
| `MCMaster.cfg`       | master | 3 / {1,4,6,7,8} / 1                     |       1,891,078 | 1m 29s   | all 8 invariants hold                                                                              |
| `MCFixed.cfg`        | fixed  | 3 / {1,4,6,7,8} / 1                     |       1,891,078 | 1m 33s   | all 8 invariants hold                                                                              |
| `MCSkip.cfg`         | master | 4 / {1,4,7} / 0                         |               — | 2s       | **`DiffNeverSkips` fails**, 10-step trace below                                                    |
| `MCSkipFixed.cfg`    | fixed  | 4 / {1,4,7} / 0                         |         799,534 | 42s      | `DiffNeverSkips` holds                                                                             |
| `MCPassesMaster.cfg` | master | 5 / {1,4,5,7} / 0                       |      13,946,516 | 18m 36s  | ≤ 3 passes; `NoOutOfSync`, `InteriorExact`, `ValIsLWW` hold. `PassBound = 1` fails (a 3-pass sync) |
| `MCPassesFixed.cfg`  | fixed  | 5 / {1,4,5,7} / 0                       |      13,790,353 | 18m 43s  | ≤ 2 passes, never skips; same invariants hold                                                      |
| `MCMasterLive.cfg`   | master | 4 / {1,4,7} / 0                         |         801,889 | 10m 04s  | `Convergence`, `TriesConverge`, `SyncsEnd` hold                                                    |
| `MCFixedLive.cfg`    | fixed  | 4 / {1,4,7} / 0                         |         799,534 | 2h 22m\* | `Convergence`, `TriesConverge`, `SyncsEnd` hold                                                    |
| `MCDup.cfg`          | master | 2 / {1,4,7} / 0, client 2 non-canonical |               — | 1s       | **`NoServerDup` fails** in 9 steps; `NoOutOfSync` fails in 30                                      |
| `MCDupLive.cfg`      | master | same                                    |         103,164 | 17s      | `Convergence` holds; **`TriesConverge` fails**                                                     |
| `MCDup3.cfg`         | master | same, 3 clients                         |               — | 2s       | **`NoDupAbort` fails** (12 steps); `RootAgreeMeansSame` fails (14 steps)                           |

\* The host slept during this run, so the wall time overstates the work; the state space matches `MCSkipFixed.cfg`.

An earlier liveness run on a smaller model (3 writes over {1,4,7,8}, 1 loss; 1,075,343
states, 12 min) also passed `Convergence` and `SyncsEnd` for master. That model is too
small for `diff` to skip, which is why the live configs use 4 writes.

### 1. Safety holds

Last-writer-wins, no duplicates and consistent cells hold in every reachable state. That
includes interleavings with concurrent writes during a sync, lost requests and responses,
and crashes.

**The interior hash invariant holds for committed tries** (`InteriorExact`). The Lean work
found that inserting into a pruned-off branch re-creates that node with a hash covering
only the new message. TLC shows such a node never survives the commit. Both sides prune
right after inserting, in the same transaction. A node pruned off at some level always has
two larger siblings, and those siblings are never removed. So the re-created node is again
one of the three, and the smallest, and the same prune drops it. Every node that is present
in a stored trie is exact.

### 2. Master's `diff` does skip a real difference, inside the protocol

`MCSkip.cfg` finds this trace (minutes 1, 4, 7 are keys `01`, `11`, `21`):

1. Client 1 writes at minutes 4 and 7 and syncs, so the server has `{4@1, 7@1}`.
2. Client 2 starts its first sync with nothing to send. While the request is in flight,
   client 2 writes at minute 1 and at minute 4 (`4.0@2`).
3. The response brings `4@1` and `7@1`. Client 2's trie now covers all three thirds, so
   prune drops branch `0`, which holds minute 1. The server never had branch `0`.
4. `diff` scans the root keys `1, 2`, both present on both sides. Key `1` differs (by
   `4.0@2`), so it descends to leaf `11` and returns **minute 4**. But minute 1 also
   differs, and the next pass syncs only from minute 4.

This is the Lean counterexample, reached through real protocol steps. With the remainder
check (`MCSkipFixed.cfg`), the root's remainders differ, because branch `0`'s hash is part
of client 2's root and not of its children. So `diff` returns minute 0 and nothing is
skipped.

### 3. Convergence and termination: master converges, in at most 3 passes

The Lean work left one question open: can repeated passes fail to converge?

**Liveness.** In this model, no: `MCMasterLive.cfg` includes behaviours where `diff` skips (the `MCSkip` trace fits in its bounds). TLC finds every fair behaviour ends with all clients holding the server's messages and matching roots, and every sync ending. The fixed `diff` passes the same check.

**Pass bound.** With 5 writes (14M states), no sync under master's `diff` takes more than
3 passes. The `out-of-sync` limit is never reached. `PassBound = 1` fails on the expected
3-pass sync: the skip above, then a pass from minute 4, then a pass from minute 0. With
the fixed `diff`, no sync takes more than 2 passes.

**Why it terminates.** A pass from `since` leaves both sides agreeing on everything from
`since` onwards, unless other clients upload meanwhile. Every stored node's hash is exact
(`InteriorExact`), so `diff` descends only into a child that really differs. It stops at
the front of a window that really contains a difference. That difference is older than
`since`, so each pass's `diffTime` is strictly earlier than the last one's, and the loop
ends. Pruning makes `diff` _late_, not wrong. So it costs extra passes; it never stops
convergence. The fix saves the extra pass by noticing the hidden difference one level up.

Caveat: this is a bounded model (2 clients, 9 minutes, up to 5 writes). The argument above
is what generalises it. TLC confirms it on every interleaving in these bounds.

### 4. Non-canonical timestamps break sync permanently

Suppose some client uploads timestamps as strings that `Timestamp.parse` accepts but that
differ from `toString()`. The Lean HLC work notes that `parse` is lenient, so this is
possible. Then:

- **The server stores one timestamp twice** (`MCDup.cfg`, 9 steps). Client 2 uploads its
  minute-1 write as raw variant 1. Client 1 receives it, stores the canonical string, and
  re-sends it in its next pass (clients send every logged message newer than `since`).
  `INSERT OR IGNORE` sees a new primary key and inserts it. The server inserts the same
  hash into its trie a second time, which XORs it out.
- **Tries never agree again** (`MCDupLive.cfg`). Every client holds that timestamp once,
  while the server trie holds it zero times. No later sync ends with `diff = null`: every
  sync runs to `out-of-sync` (`NoOutOfSync` fails) and `lastSyncedTimestamp` never
  advances. Contents still converge (`Convergence` holds), because each failing sync
  still exchanges everything newer than its `since`.
- **A fresh client cannot sync at all** (`MCDup3.cfg`, 12 steps). Its first sync receives
  both raw rows of the duplicated timestamp in one batch. The second
  `INSERT INTO messages_crdt` violates `UNIQUE(timestamp)` and the receive rolls back.
  Every later sync has the same `since`, so it fails the same way.
- **Equal roots, different contents** (`RootAgreeMeansSame` in `MCDup3.cfg`, 14 steps).
  Once both messages are duplicated on the server, the server's root is empty, the same as
  a client that has nothing. That client's tries look in sync with the server's while
  their contents differ.

Every official client serializes with `Timestamp.toString()`, so this needs a third-party
or buggy client. Two hardening options remove it:

- the server canonicalises timestamps on insert: `Timestamp.parse(...).toString()` as the
  key;
- or it rejects any string that doesn't round-trip.

## Bugs and findings

1. **`diff` skips differences hidden by pruning** (confirmed in the protocol, finding 2).
   It is not a convergence bug: the next pass recovers. The fix in `baa4d9987` removes the
   skip and cuts the worst-case passes in this model from 3 to 2.
2. **Non-canonical timestamp strings poison a sync group permanently** (finding 4). The
   server deduplicates on the raw string but hashes the parsed timestamp. That gives
   duplicate rows, a trie XOR-cancellation, endless `out-of-sync` errors, and new clients
   that can never sync.
3. **Not a bug: master converges under pruning** (finding 3). The Lean work showed a
   single pass can skip. TLC shows repeated passes always finish in these bounds, and the
   argument above says why in general.

## Model-vs-code gaps

- **Bounds.** 2 clients (3 for `MCDup3`), 1 cell, 9 minutes (`D = 2`), up to 5 writes and
  1 loss. Real keys have 16 digits; three levels of ternary pruning were not explored.
- **Hashes are ideal.** No murmurhash collisions; 32-bit XOR collisions are covered by
  the Lean merkle work instead.
- **Atomic steps.** Client receive-plus-diff and server handling are each one step. In the
  code, `diff` and the next pass's `getMessagesSince` run with no `await` in between, and
  the server's insert is one transaction. The server reads rows before its write
  transaction; another client's upload could land in between in the real server. The
  model doesn't separate those two.
- **Trie key padding.** `insert` uses `toString(3)` without padding. All keys are taken to
  have exactly `D` digits; that is true in practice until 2051 (see the Lean merkle README).
- **First sync.** The first `since` is "the beginning" rather than "5 minutes ago"; real
  clients start from a downloaded budget file. The merkle loop covers any gap either way.
- **Not modelled:** clock-drift errors, message encryption, prefs messages, deferred
  unknown-schema messages, import mode, sync resets (group id changes), payload-size
  limits, and multiple browser tabs.
- **Raw string order.** For non-canonical rows, the server's `timestamp > since` uses
  canonical order. A real non-canonical string might also sort differently.
- **Empty trie quirk.** `hash` missing (`{}` from the server's `getMerkle`) and `hash: 0`
  are both read as the empty set. In the code `undefined !== 0`, so an empty server trie
  and a client trie whose hashes cancelled to 0 would `diff` as different. That only
  matters after a cancellation.

## Proposed `formal/models.json` entries

Once the HLC branch's `formal/models.json` is on `master`:

```json
"packages/loot-core/src/server/sync/index.ts": ["formal/tla/sync"],
"packages/sync-server/src/sync-simple.js": ["formal/tla/sync"],
"packages/crdt/src/crdt/merkle.ts": ["formal/lean/merkle", "formal/tla/sync"]
```
