-------------------------------- MODULE Sync --------------------------------
(***************************************************************************)
(* Actual's multi-client sync protocol: N clients, one sync server.        *)
(*                                                                         *)
(* Code modelled (see README.md for the mapping and the gaps):             *)
(*   client  packages/loot-core/src/server/sync/index.ts                   *)
(*           applyMessages, compareMessages, receiveInTransaction,         *)
(*           _fullSync (send since, receive, merkle.diff, re-sync loop)    *)
(*   server  packages/sync-server/src/sync-simple.js                       *)
(*           sync(): SELECT > since, then INSERT OR IGNORE + insert/prune  *)
(*   trie    packages/crdt/src/crdt/merkle.ts  insert, prune(n=2), diff    *)
(*                                                                         *)
(* Timestamps are abstract triples <<minute, counter, node>> ordered       *)
(* lexicographically; distinct nodes make them unique (proved in Lean,     *)
(* formal/lean/hlc).  A timestamp's hash is idealised as the timestamp     *)
(* itself, and XOR as symmetric difference of sets, so a node's "hash" is  *)
(* the set of timestamps XORed into it.                                    *)
(***************************************************************************)
EXTENDS Naturals, Integers, FiniteSets, Sequences, TLC

CONSTANTS
  N,             \* number of clients; client ids 1..N are HLC node ids
  Cells,         \* the cells (dataset/row/column) clients write
  D,             \* trie depth: a minute is a D-digit base-3 key
  Minutes,       \* subset of 0..3^D-1 that a wall clock may read
  MaxWrites,     \* total local writes over the whole run
  MaxLoss,       \* total lost requests/responses/crashes over the run
  MaxCounter,    \* HLC counter bound (state constraint only)
  NonCanonical,  \* clients that upload timestamps in a non-canonical form
  SameLimit,     \* _fullSync: throw when count >= SameLimit and diff repeats (10)
  HardLimit,     \* _fullSync: throw when count >= HardLimit (100)
  FixedDiff      \* TRUE: diff with the remainder check (baa4d9987); FALSE: master

Clients == 1..N
Pow3(k) == 3^k
AllMinutes == 0..(Pow3(D) - 1)

ASSUME Minutes \subseteq AllMinutes /\ NonCanonical \subseteq Clients

(***************************************************************************)
(* Timestamps                                                              *)
(***************************************************************************)
\* <<minute, counter, node>>; node 0 is the '0' node of `new Timestamp(t, 0, '0')`
\* used for `since` values, which sorts before every real node id.
TSLess(a, b) ==
  \/ a[1] < b[1]
  \/ a[1] = b[1] /\ a[2] < b[2]
  \/ a[1] = b[1] /\ a[2] = b[2] /\ a[3] < b[3]
TSGt(a, b) == TSLess(b, a)
Bottom == <<-1, 0, 0>>                     \* below every timestamp; also "no value"
MaxTS(S) == CHOOSE t \in S : \A u \in S : ~TSLess(t, u)
MaxTSOr(S, dflt) == IF S = {} THEN dflt ELSE MaxTS(S)

(***************************************************************************)
(* Trie keys                                                               *)
(***************************************************************************)
Digits(m) == [i \in 1..D |-> (m \div Pow3(D - i)) % 3]
Prefixes == UNION {[1..k -> 0..2] : k \in 0..D}
Pre(m, k) == SubSeq(Digits(m), 1, k)
Parent(p) == SubSeq(p, 1, Len(p) - 1)
Last(p) == p[Len(p)]
RECURSIVE FrontSum(_, _)
FrontSum(k, i) == IF i > Len(k) THEN 0 ELSE k[i] * Pow3(D - i) + FrontSum(k, i + 1)
\* keyToTimestamp: pad the partial key with zeros -> the window's first minute
Front(k) == FrontSum(k, 1)

(***************************************************************************)
(* Trie: present nodes + a hash (set of timestamps) per node.  An absent   *)
(* node always has h = {} so that equal tries are equal values.            *)
(***************************************************************************)
EmptyTrie == [nodes |-> {<<>>}, h |-> [p \in Prefixes |-> {}]]
SymDiff(A, B) == (A \ B) \cup (B \ A)

\* merkle.insert: XOR into every node on the key's path; a missing node is
\* re-created from {} (so it only covers the new hash).
Insert(T, t) ==
  LET path == {Pre(t[1], k) : k \in 0..D}
  IN [nodes |-> T.nodes \cup path,
      h |-> [p \in Prefixes |-> IF p \in path THEN SymDiff(T.h[p], {t}) ELSE T.h[p]]]

RECURSIVE InsertAll(_, _)
InsertAll(T, S) ==
  IF S = {} THEN T
  ELSE LET t == CHOOSE x \in S : TRUE IN InsertAll(Insert(T, t), S \ {t})

Children(T, q) == {p \in T.nodes : Len(p) = Len(q) + 1 /\ Parent(p) = q}
\* prune's `if (!trie.hash) return trie`: an empty-hash node is returned
\* unpruned with everything below it.
Frozen(T, q) == \E k \in 0..Len(q) : T.h[SubSeq(q, 1, k)] = {}
RECURSIVE Kept(_, _)
Kept(T, p) ==
  IF p = <<>> THEN TRUE
  ELSE /\ p \in T.nodes
       /\ Kept(T, Parent(p))
       /\ \/ Frozen(T, Parent(p))
          \/ Cardinality({s \in Children(T, Parent(p)) : Last(s) > Last(p)}) < 2
\* merkle.prune(trie, 2): keep the last 2 children of every node, recursively
Prune(T) ==
  LET K == {p \in T.nodes : Kept(T, p)}
  IN [nodes |-> K, h |-> [p \in Prefixes |-> IF p \in K THEN T.h[p] ELSE {}]]

\* merkle.diff(trie1, trie2), returning a minute, or -1 for null.
NoDiff == -1
RECURSIVE DiffAt(_, _, _)
RECURSIVE XorAll(_)
XorAll(S) == IF S = {} THEN {}
             ELSE LET x == CHOOSE y \in S : TRUE IN SymDiff(x, XorAll(S \ {x}))
\* remainder(node): its hash XOR its present children's hashes
Remainder(T, k) == SymDiff(T.h[k], XorAll({T.h[p] : p \in Children(T, k)}))
DiffAt(T1, T2, k) ==
  IF FixedDiff /\ Remainder(T1, k) # Remainder(T2, k) THEN Front(k) ELSE
  LET keys == {Last(p) : p \in Children(T1, k) \cup Children(T2, k)}
      Child(d) == Append(k, d)
      Missing(d) == Child(d) \notin T1.nodes \/ Child(d) \notin T2.nodes
      Stop(d) == Missing(d) \/ T1.h[Child(d)] # T2.h[Child(d)]
      stops == {d \in keys : Stop(d)}
  IN IF stops = {} THEN Front(k)            \* no differing key: front of window
     ELSE LET d == CHOOSE e \in stops : \A f \in stops : e <= f
          IN IF Missing(d) THEN Front(k)      \* missing on one side: stop here
             ELSE DiffAt(T1, T2, Child(d))     \* first differing child: descend
Diff(T1, T2) == IF T1.h[<<>>] = T2.h[<<>>] THEN NoDiff ELSE DiffAt(T1, T2, <<>>)

(***************************************************************************)
(* Messages.  A client message is [ts, cell]; its value is its timestamp,  *)
(* so LWW picks the cell's message with the largest timestamp.  A server   *)
(* row adds `v`, the raw-string variant: 0 = canonical toString(), 1 = a   *)
(* different string that Timestamp.parse maps to the same timestamp.  The  *)
(* server's primary key is the raw string, i.e. <<ts, v>>.                 *)
(***************************************************************************)
Canon(rows) == {[ts |-> r.ts, cell |-> r.cell] : r \in rows}
TSs(msgs) == {m.ts : m \in msgs}
LWW(msgs, x) == MaxTSOr({m.ts : m \in {mm \in msgs : mm.cell = x}}, Bottom)

VARIABLES
  log,        \* client: messages_crdt (set of [ts, cell])
  trie,       \* client: clock.merkle
  clock,      \* client: HLC <<minute, counter>> (node is the client id)
  lastSynced, \* client: prefs.lastSyncedTimestamp
  val,        \* client: the applied value per cell (a timestamp or Bottom)
  phase,      \* client: "idle" | "wait" (a _fullSync request is in flight)
  passes,     \* client: _fullSync's `count` for the pass in flight
  prevDiff,   \* client: _fullSync's `prevDiffTime` for the pass in flight
  wrote,      \* client: a local write happened during this pass (localTimeChanged)
  req,        \* client -> server: {} or {[since, rows]}
  resp,       \* server -> client: {} or {[rows, trie]}
  srvRows,    \* server: messages_binary (set of [ts, v, cell])
  srvTrie,    \* server: messages_merkles
  writes,     \* writes so far (bound)
  losses,     \* losses so far (bound)
  outOfSync,  \* ghost: some client threw SyncError('out-of-sync')
  dupAbort,   \* ghost: some client's receive failed on a UNIQUE violation
  skipped     \* ghost: some diff returned a minute later than a real difference

vars == <<log, trie, clock, lastSynced, val, phase, passes, prevDiff, wrote,
          req, resp, srvRows, srvTrie, writes, losses, outOfSync, dupAbort, skipped>>

TypeOK ==
  /\ phase \in [Clients -> {"idle", "wait"}]
  /\ writes \in 0..MaxWrites /\ losses \in 0..MaxLoss

Init ==
  /\ log = [c \in Clients |-> {}]
  /\ trie = [c \in Clients |-> EmptyTrie]
  /\ clock = [c \in Clients |-> <<0, 0>>]
  /\ lastSynced = [c \in Clients |-> Bottom]
  /\ val = [c \in Clients |-> [x \in Cells |-> Bottom]]
  /\ phase = [c \in Clients |-> "idle"]
  /\ passes = [c \in Clients |-> 0]
  /\ prevDiff = [c \in Clients |-> NoDiff]
  /\ wrote = [c \in Clients |-> FALSE]
  /\ req = [c \in Clients |-> {}]
  /\ resp = [c \in Clients |-> {}]
  /\ srvRows = {}
  /\ srvTrie = EmptyTrie
  /\ writes = 0 /\ losses = 0
  /\ outOfSync = FALSE /\ dupAbort = FALSE /\ skipped = FALSE

(***************************************************************************)
(* applyMessages on a batch that is already de-duplicated against the log *)
(* (compareMessages drops logged timestamps; a message is `old` when the   *)
(* log already has a later one for its cell).  Non-old messages are        *)
(* applied in timestamp order, so the last one, the max, wins.  Every new  *)
(* message (old or not) goes into the log and the trie; then one prune.    *)
(***************************************************************************)
NewVal(c, new) ==
  [x \in Cells |->
     LET mine == {m.ts : m \in {mm \in new : mm.cell = x}}
         notOld == {t \in mine : ~\E l \in log[c] : l.cell = x /\ TSGt(l.ts, t)}
     IN IF notOld = {} THEN val[c][x] ELSE MaxTS(notOld)]

Rows(c, msgs) == {[ts |-> m.ts, v |-> IF c \in NonCanonical THEN 1 ELSE 0, cell |-> m.cell]
                  : m \in msgs}
Request(c, logc, since) ==
  {[since |-> since, rows |-> Rows(c, {m \in logc : TSGt(m.ts, since)})]}

\* A local write: HLC send with a wall clock reading `wall`, then applyMessages.
LocalWrite(c, x, wall) ==
  /\ writes < MaxWrites
  /\ LET t == IF wall > clock[c][1] THEN <<wall, 0, c>>
              ELSE <<clock[c][1], clock[c][2] + 1, c>>
         m == [ts |-> t, cell |-> x]
     IN /\ log' = [log EXCEPT ![c] = @ \cup {m}]
        /\ trie' = [trie EXCEPT ![c] = Prune(Insert(@, t))]
        /\ clock' = [clock EXCEPT ![c] = <<t[1], t[2]>>]
        /\ val' = [val EXCEPT ![c] = NewVal(c, {m})]
  /\ wrote' = [wrote EXCEPT ![c] = (phase[c] = "wait")]
  /\ writes' = writes + 1
  /\ UNCHANGED <<lastSynced, phase, passes, prevDiff, req, resp, srvRows, srvTrie,
                 losses, outOfSync, dupAbort, skipped>>

\* fullSync -> _fullSync(null, 0, null): since = lastSyncedTimestamp.
StartSync(c) ==
  /\ phase[c] = "idle"
  /\ phase' = [phase EXCEPT ![c] = "wait"]
  /\ req' = [req EXCEPT ![c] = Request(c, log[c], lastSynced[c])]
  /\ passes' = [passes EXCEPT ![c] = 0]
  /\ prevDiff' = [prevDiff EXCEPT ![c] = NoDiff]
  /\ wrote' = [wrote EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<log, trie, clock, lastSynced, val, resp, srvRows, srvTrie, writes,
                 losses, outOfSync, dupAbort, skipped>>

\* sync-simple.js sync(): read rows > since, then (one transaction) INSERT OR
\* IGNORE the client's rows, insert the canonical timestamp of each row that
\* was inserted, prune, save.  Responds with the rows read and the new trie.
ServerHandle(c) ==
  /\ req[c] # {}
  /\ LET r == CHOOSE rr \in req[c] : TRUE
         newRows == {row \in srvRows : TSGt(row.ts, r.since)}
         inserted == {row \in r.rows : ~\E s \in srvRows : s.ts = row.ts /\ s.v = row.v}
         t2 == Prune(InsertAll(srvTrie, {row.ts : row \in inserted}))
     IN /\ srvRows' = srvRows \cup inserted
        /\ srvTrie' = t2
        /\ resp' = [resp EXCEPT ![c] = {[rows |-> newRows, trie |-> t2]}]
  /\ req' = [req EXCEPT ![c] = {}]
  /\ UNCHANGED <<log, trie, clock, lastSynced, val, phase, passes, prevDiff, wrote,
                 writes, losses, outOfSync, dupAbort, skipped>>

\* A lost request, a lost response, or a client crash mid-sync (all client
\* state is committed transactionally, so a crash only drops the in-flight sync).
Lose(c) ==
  /\ phase[c] = "wait" /\ losses < MaxLoss
  /\ phase' = [phase EXCEPT ![c] = "idle"]
  /\ req' = [req EXCEPT ![c] = {}]
  /\ resp' = [resp EXCEPT ![c] = {}]
  /\ losses' = losses + 1
  /\ UNCHANGED <<log, trie, clock, lastSynced, val, passes, prevDiff, wrote, srvRows,
                 srvTrie, writes, outOfSync, dupAbort, skipped>>

\* Abort a _fullSync: the error propagates out of fullSync; durable state stays.
Abort(c) ==
  /\ phase' = [phase EXCEPT ![c] = "idle"]
  /\ resp' = [resp EXCEPT ![c] = {}]

\* The response arrives: receiveMessages (HLC recv on the batch's latest, then
\* applyMessages), merkle.diff(res.merkle, clock.merkle), and either done
\* (save lastSyncedTimestamp) or the next pass _fullSync(diffTime, count', diff).
ClientReceive(c) ==
  /\ resp[c] # {}
  /\ LET r == CHOOSE rr \in resp[c] : TRUE
         msgs == Canon(r.rows)
         logged == TSs(log[c])
         \* two rows with one canonical timestamp, not yet logged: the second
         \* INSERT INTO messages_crdt hits UNIQUE(timestamp) and rolls back
         dup == \E a, b \in r.rows : a.ts = b.ts /\ a.v # b.v /\ a.ts \notin logged
         new == {m \in msgs : m.ts \notin logged}
         latest == MaxTSOr(TSs(msgs), Bottom)
         clk2 == IF r.rows # {} /\ ~TSLess(latest, <<clock[c][1], clock[c][2], 0>>)
                 THEN <<latest[1], latest[2] + 1>> ELSE clock[c]
         log2 == log[c] \cup new
         trie2 == IF r.rows = {} THEN trie[c] ELSE Prune(InsertAll(trie[c], TSs(new)))
         dt == Diff(r.trie, trie2)
         count == passes[c]
         \* the server's contents at response time: its root covers every
         \* stored timestamp once (no duplicates), so its root "hash" is that set
         realDiff == SymDiff(r.trie.h[<<>>], TSs(log2))
     IN IF dup
        THEN /\ Abort(c)
             /\ dupAbort' = TRUE
             /\ UNCHANGED <<log, trie, clock, lastSynced, val, passes, prevDiff, wrote,
                            req, outOfSync, skipped>>
        ELSE
        /\ log' = [log EXCEPT ![c] = log2]
        /\ trie' = [trie EXCEPT ![c] = trie2]
        /\ clock' = [clock EXCEPT ![c] = clk2]
        /\ val' = [val EXCEPT ![c] = NewVal(c, new)]
        /\ dupAbort' = dupAbort
        /\ skipped' = (skipped \/ (dt # NoDiff /\ \E t \in realDiff : t[1] < dt))
        /\ IF dt = NoDiff
           THEN /\ phase' = [phase EXCEPT ![c] = "idle"]
                /\ resp' = [resp EXCEPT ![c] = {}]
                /\ lastSynced' = [lastSynced EXCEPT ![c] = <<clk2[1], clk2[2], c>>]
                /\ UNCHANGED <<passes, prevDiff, wrote, req, outOfSync>>
           ELSE IF (count >= SameLimit /\ dt = prevDiff[c]) \/ count >= HardLimit
           THEN /\ Abort(c)
                /\ outOfSync' = TRUE
                /\ UNCHANGED <<lastSynced, passes, prevDiff, wrote, req>>
           ELSE /\ resp' = [resp EXCEPT ![c] = {}]
                /\ req' = [req EXCEPT ![c] = Request(c, log2, <<dt, 0, 0>>)]
                /\ passes' = [passes EXCEPT ![c] = IF wrote[c] THEN 0 ELSE count + 1]
                /\ prevDiff' = [prevDiff EXCEPT ![c] = dt]
                /\ wrote' = [wrote EXCEPT ![c] = FALSE]
                /\ UNCHANGED <<phase, lastSynced, outOfSync>>
  /\ UNCHANGED <<srvRows, srvTrie, writes, losses>>

Next ==
  \/ \E c \in Clients, x \in Cells, w \in Minutes : LocalWrite(c, x, w)
  \/ \E c \in Clients : StartSync(c) \/ ServerHandle(c) \/ ClientReceive(c) \/ Lose(c)

\* Clients keep syncing and the server keeps answering; writes and losses
\* are not fair (and are bounded), so eventually they stop.
Fairness == \A c \in Clients :
  WF_vars(StartSync(c)) /\ WF_vars(ServerHandle(c)) /\ WF_vars(ClientReceive(c))

Spec == Init /\ [][Next]_vars /\ Fairness

(***************************************************************************)
(* Properties                                                              *)
(***************************************************************************)
SrvMsgs == Canon(srvRows)

\* 1a. Each client's cell value is the LWW value over the messages it has.
ValIsLWW == \A c \in Clients, x \in Cells : val[c][x] = LWW(log[c], x)

\* 1b. The server never stores one canonical timestamp twice.
NoServerDup == \A a, b \in srvRows : a.ts = b.ts => a = b

\* 1c. Every client message the server has, it has with the client's cell.
\*     (Timestamps identify messages.)
ServerCellsAgree == \A a, b \in SrvMsgs : a.ts = b.ts => a = b

\* Pruned tries keep the full hash invariant at every node that survives the
\* end-of-transaction prune (except under an empty-hash node, which prune
\* leaves alone).  The Lean work shows insert-into-pruned breaks it between
\* insert and prune; this checks it never survives to a committed trie.
NodeExact(T, ts) ==
  \A p \in T.nodes : ~Frozen(T, p) => T.h[p] = {t \in ts : Pre(t[1], Len(p)) = p}
InteriorExact ==
  /\ \A c \in Clients : NodeExact(trie[c], TSs(log[c]))
  /\ NodeExact(srvTrie, TSs(SrvMsgs))

\* Equal root hashes mean equal contents (true while the server has no
\* duplicates: the root covers every message exactly once).
RootAgreeMeansSame ==
  \A c \in Clients : phase[c] = "idle" /\ trie[c].h[<<>>] = srvTrie.h[<<>>]
                       => TSs(log[c]) = TSs(SrvMsgs)

NoOutOfSync == ~outOfSync
NoDupAbort == ~dupAbort
\* Expected to FAIL: pruning lets diff return a time after a real difference.
DiffNeverSkips == ~skipped

\* 3. Pass bound: no single _fullSync runs more than PassBound passes.
CONSTANT PassBound
PassesBounded == \A c \in Clients : passes[c] <= PassBound

\* 2. Convergence: eventually all clients and the server hold the same
\*    messages and every client shows the LWW value of that set.
Converged ==
  \A c \in Clients :
    /\ log[c] = SrvMsgs
    /\ \A x \in Cells : val[c][x] = LWW(SrvMsgs, x)
Convergence == <>[]Converged

\* 2b. ...and their tries end up agreeing, so syncs stop needing extra
\*     passes (merkle.diff returns null) instead of throwing out-of-sync.
RootsAgree == \A c \in Clients : trie[c].h[<<>>] = srvTrie.h[<<>>]
TriesConverge == <>[]RootsAgree

\* Every _fullSync eventually ends (none runs forever).
SyncsEnd == \A c \in Clients : [](phase[c] = "wait" => <>(phase[c] = "idle"))

StateBound == \A c \in Clients : clock[c][2] <= MaxCounter
=============================================================================
