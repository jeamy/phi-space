# From phi-spaces to PostgreSQL: plan

31 December 2026 · Proposal, nothing is built. Code as of `4479e63`, world version 66.

Numbers are marked **[M]** measured, **[D]** derived from measurements or code, **[E]** estimated. Paths are relative to
`spaces-mmo/`; `E/` is `rust/mmo-engine/src/`, `W/` is `rust/mmo-web/src/`.

## Measured on big on 31 December: optimise first

**This section comes later than the rest of the plan and overrides it where they differ.** Phase 0 was run on big in a
separate test world (commit `4479e63`, copy of the live world, no model process; raw data
`~/phi-load/2026-12-31-big/`). 200 players and more were not run, because people were playing.

- **The disk is not the main limit on big.** 100 players in full play: p50 155 to 170 ms on disk, 119 to 128 ms on
  tmpfs; p95 no better on tmpfs [M]. The assumption below holds for the development machine only.
- **CPU is.** About 66 ms per command: Space 67 %, world 23 %, web 8 % [D]. Space ost used up to 79 % of a core. The
  world needs 15 to 18 ms per command, not the 47 ms derived below from the run of November.
- **Single steps are limited by the web process.** 20 figures walking all the time fill its thread to 97 %, with 2.2 s to
  the confirmation [M]. The cause is a loop over all things of the world at every step (`W/gateway.rs:799-813`). No
  database changes that.
- **1000 players would need about 29 cores with today's code** [E, simply scaled up]; big has 8, shared.

The stop condition of phase 0 ("tmpfs and disk do not clearly differ") is met for the slow answers. The order is
therefore: fix the expensive loops with phi-spaces, measure again, then decide about the database.

## The answer

**It can be done, and PostgreSQL is the right system for it. But translating each Space operation into an SQL statement
would probably make the game slower.** The gain comes from a different layout:

- One process per region holds the region's state in memory and decides everything there.
- A command is one step in memory and one entry in the region's ordered log. The log goes to PostgreSQL in batches, each
  batch one transaction.
- Whoever did something of value gets the answer once that batch is committed.

**Measure first (phase 0; done, see above).** The assumed main cause of today's latency is that a command waits for the disk several times
in a row. That is well supported on the development machine and unmeasured on big. Part of the gain could also be had
without changing the database, by making fewer calls per command.

**Not literally everything goes into the database.** Steps, occupied cells, presence and sessions stay in memory. At
1000 players walking alone would make about 1,330 writes a second [E], against about 300 for everything else [E], and
nobody misses a lost step. A figure's position is saved every 5 to 10 s, on changing rooms, on logout, and with every
durable action that depends on the place. After a crash a figure may stand a few steps back; no thing, coin or building
that the game has confirmed is lost, as long as the database's disk survives.

### What it brings, and what it does not

| Today's limit | With this plan |
| --- | --- |
| Several disk waits per command, about 8 Space commits [D] | at most one, shared by all commands of a batch |
| One Space process per region searching JSON entries | gone; the region process looks things up in its own indexes |
| Ferry and courier in repeated steps between two stores | one transaction |
| **CPU of the game rules** | **stays**, apart from what the Space calls and the world copy cost today |
| **Distributing pictures to the browsers** | **stays**; phase 5 does that, independently of the database |

**1000 players have never been measured.** The most was 200 figures. In full play on big (14 November) they made
41.8 commands/s with p50 898 ms and p95 10 s, at an average load of 8.4 on 8 cores [M]
([web-und-space-indizes.en.md](web-und-space-indizes.en.md)). Big as it is used today will therefore probably not
carry 1000. In that run the four world workers alone used 1.95 cores, about 47 ms per command [D]. At 300 commands/s that
would be 14 cores [D, simply scaled up]. How much of it disappears with the Space calls has to be measured before anyone
promises 1000.

### Recommendation

1. **Phase 0 is done** (above). Its result puts optimising the present solution before phases 1 to 7.
2. **Then phase 1 and, whenever you like, phase 5.** Both are useful with any storage, phi-spaces included.
3. **Choose between PostgreSQL and SQLite before phase 2.** Until then nothing depends on it. My recommendation is one
   PostgreSQL 18 beside the engine, with a WAL archive (its change log, copied away continuously) and an asynchronous
   standby on the other machine.

The other decisions that are yours are [at the end](#decisions-for-lux).

## What is there today

- **There already is a database underneath:** five SQLite stores, four regions on big and the accounts on nano. What is
  to be replaced is the Space layer above them.
- **The coupling is deep but bundled.** About 1,306 call sites in 75 files [M, counted], nearly all through one type,
  `Space` in `E/space.rs`. 25 places go round it with `.remote()`. That type is where the cut goes.
- **An answer waits for the disk.** The server sends a reply only when everything up to its mark is durable
  (`../spaces/rust/phi-wire/src/lib.rs`, `replies`), reads included. The game's stores run with `synchronous=FULL`
  (`../spaces/rust/phi-space-host/src/lib.rs:156`). The steps of an open transaction are stored too. One disk write takes
  whatever is waiting, so 8 commits are not always 8 disk writes; but calls made one after another each wait.
- **How strong the evidence is:** under local load the writer thread of region ost was in `fsync` in 416 of 461 samples
  [M]. On big, 50 figures in simple play had a p50 of 60 ms [M], which suggests a much faster disk there.
- **Distance is expensive.** With the world workers on another machine, 20 ms ping, p50 was 3.2 s instead of 55 ms [M]
  ([betrieb.en.md](betrieb.en.md), "Load and latency", lines 180-181). So the database belongs beside the engine, and a
  command must not talk to it several times.

## Which system

| System | For it | Against it | Choose it when |
| --- | --- | --- | --- |
| **PostgreSQL 18** | transactions across regions and accounts, real indexes and constraints, access from other machines, standby and recovery to a point in time | one more service to run; needs care (vacuum, backups) | **recommended** |
| **SQLite inside the region process** | smallest change, no network, known in the project, the same layout in memory | one writer per file, all processes on one machine; in WAL mode a transaction over several files is atomic only per file; central queries are awkward | the smallest change counts most and ferries may stay multi-step |
| **SpacetimeDB** | closest idea: logic inside the database, subscriptions | the engine would be rewritten as a module; its licence (BSL 1.1) allows one instance in production | the game is rewritten anyway |
| **CockroachDB, YugabyteDB, FoundationDB** | survive the loss of a machine | need at least three machines to do so; more latency per commit | three machines and automatic failover are required |
| **Redis/Valkey as an addition** | presence, caches | the region process already holds that in memory | several web processes need shared short-lived state |

- **SQLite is the serious alternative.** Phases 0, 1, 3 and 5 are almost the same with it. PostgreSQL wins through phase
  4 (one transaction for ferry, courier and registration) and because a second machine can take over.
- **Version:** 18.7 is current; 19.0 appeared on 19 November 2026. Start with 18 and look at 19 after its first bug-fix
  releases.
- **The standby is asynchronous.** Losing big can cost the last moments. With a single synchronous standby, commits would
  hang whenever nano is away.

## The target layout

```
browser ── web ──┬── region process west ──┐
                 ├── region process nord ──┤  batches   PostgreSQL ──► WAL archive
                 ├── region process ost  ──┼──────────► (beside     └─► standby
                 ├── region process sued ──┘             the engine)    (other machine)
                 └── accounts, chat ───────────────────►
npc, model (TypeScript) ── region process of their region
```

**Ownership.** The region process is today's `mmo-world` with the state inside it. It owns its region through a row with
a lease and a *generation*, a number that goes up with every new owner. Every batch checks it. A process that was paused
and wakes up late therefore writes nothing: its generation is out of date. The Space process goes away.

**Two classes, no more to begin with.**

| Class | What | Answer |
| --- | --- | --- |
| Durable | things, coins, trade, buildings, beds, reputation, settings, change of region, world time | to the player and to everyone else after the batch is committed |
| Volatile | steps, `Spot`, presence, `Session`, `Process`, messages only for the screen | at once, from memory |

A third class, "saved soon, may be lost", comes only if a measurement asks for it. It would be faster and would make
every later question about lost things harder.

**The path of a durable command**

1. The web sends the command with its number to the region process. `intentId` exists already (`W/gateway.rs:470`); it has
   to stay the same when the command is sent again.
2. The region process looks the number up. A known one is not run again.
3. The command runs as a transaction in memory. A refusal drops its changes.
4. Its changes and its number form one entry of the region's log. Everything earlier is in front of it.
5. The writer sends all waiting entries as one PostgreSQL transaction, one batch at a time per region.
6. After the commit the answers and pictures up to that entry go out. This includes refusals, since a refusal may rest on
   something that is not committed yet ("the plank is gone").

If a batch fails, memory is ahead of the database. The region then stops, sends none of the waiting answers, loads its
state again and goes on. Commands still waiting for their answer may be lost; the web repeats them with the same number.

**The other processes.** NPC, model and web write straight into the region's Space today. In future they send their
writes to the region process and get the changes from it. The model process is TypeScript in production and needs a
client of its own for that. Accounts and chat go from the web directly to PostgreSQL.

**The schema.** Real tables for accounts, figures, things, coins, offers and buildings, each with a small `extra jsonb`
column without an index for rare properties. Rare kinds (120 are listed in `E/grid_classes.json`) may stay in one generic
table during the change. Three rules:

- `item_id` is the primary key across all regions, and a thing is one row with exactly one place. This is the best
  protection against duplicated things.
- `item` is therefore not partitioned by region: a partitioned table's key must contain the region, and the same thing
  could then exist twice. With some 60,000 thing entries on big on 24 December [M]
  ([stapel-plan-2026-12-25.en.md](stapel-plan-2026-12-25.en.md)), it is a small table anyway.
- Whoever changes a row is settled: the region process for its region, the web for accounts and chat.

## Phases

Each phase ends in a state that can stay. Target values are at the end of the section.

### Phase 0: measure

**Goal:** know where the time goes, on real disks.

**Changes:** only tools.
- The tests in `tests/perf/` put their stores under the temp directory, here a tmpfs, where `fsync` costs next to
  nothing. Set `TMPDIR` to the NVMe (`/home`). The checkout's own disk will not do: `/media/data` is a RAID 1 of hard disks.
- `tests/perf/live-load.ts` waits for each answer, so its load drops by itself when the game is slow. It needs a mode with
  a fixed rate, and single steps instead of `move`.
- Record per command: calls, commits, disk waits, and CPU of the engine without Space calls.

**Check:** the same run on tmpfs and on NVMe, three times each. `pg_test_fsync` on big, and a load run there, only with
your go-ahead.

**Stop if** tmpfs and disk do not clearly differ: then the disk wait is weighted wrongly and this plan has to be
reordered. If three runs differ by more than 20 % in p95, the measurement is not good enough yet.

### Phase 1: the cut

**Goal:** the game no longer knows what stores its entries. It still runs on phi-spaces and behaves the same.

**Changes**
- `E/space.rs`: `Space` becomes an interface; today's code is its first implementation.
- The 25 detours move in: `E/world_host.rs` (5), `E/npc/` (5), `W/gateway.rs` (10), `W/chat.rs` (2), `W/lib.rs` (2),
  `W/stats.rs` (1). The interface gains renew, cancel, changes, pages and waiting for work.
- Errors get kinds. Today two are recognised by their text: the refused unique write (`E/space.rs:47`) and the commit
  that is too large (`E/world_host.rs:450`).

**Check:** `cargo test -p mmo-engine` with the engine walks, `npm --prefix spaces-mmo test`, `latency.test.ts` and
`load.test.ts`.

**Stop if** p95 gets worse than in phase 0, or a walk differs.

### Phase 2: schema and shadow copy

**Goal:** PostgreSQL holds a complete, verified copy. The game does not read it yet.

**Changes**
- New: schema and migrations, an importer from the store files, and a process that follows `changes`
  ([Switching over](#switching-over)).
- **Clear up duplicate thing IDs first.** An ID can exist once per region (`scripts/belongings.ts`, `whose`), and things of
  the world and of its inhabitants get fixed IDs from the loader (`E/loader.rs:241`, `:261`). List them, decide which one
  is real, then create the key.
- `Stack` entries hold up to 60 thing IDs each. The importer has to unfold them, or `scripts/unstack.ts` runs before.
- `scripts/belongings.ts` gets a second reader, for PostgreSQL. It is the tool that shows whether anyone lost anything.

**Check:** import and compare on a copy of a real backup; then with the copy running, at rest.

**Stop if** a thing, coin or account differs without an explanation.

### Phase 3: state in the region process

**Goal:** the new layout, behind the interface of phase 1.

**Changes, in this order**
1. A second implementation of `Space`: state in memory with indexes, transactions in memory, the ordered log, and the
   writer to PostgreSQL. The world copy (`E/mirror.rs`) is then no longer needed.
2. Owner row with lease and generation; loading at start; stopping and loading again after a failed batch.
3. NPC, model and web go through the region process: `E/npc/host.rs`, `server/model-host.ts`, `server/model-npc.ts`,
   `server/llm.ts`, `server/space.ts`, `W/gateway.rs`. World and model process have to change together.
4. Commands that look into other regions get a way to do so (`Ctx.elsewhere`): one's chests everywhere
   (`E/commands/build.rs:863`), the common goal (`E/commands/goal.rs`), reputation (`E/commands/default.rs:546`), and the
   loader. They read committed rows from PostgreSQL.
5. Last: movement out of the durable class. The position is part of `Character` today, which every step writes anew
   (`relocate`, `E/commands/default.rs:57`). It becomes a value of its own.

**Check:** the engine walks with the new implementation against the phi-spaces one. Kill tests: before the commit, after
the commit but before the answer, paused process with a new owner. Full play with 200 players, steps with 50, 200, 500.

**Stop if** one thing or coin is too many or too few, a crash loses more than the position interval, or the CPU per
durable command stays above the budget below.

### Phase 4: accounts, chat, ferry, courier

**Goal:** what takes several steps today is one transaction.

**Changes**
- `W/accounts.rs`: registration takes three steps over two stores today, with a `pending` state. The credential, account
  and figure become one transaction. For a guest who registers, the figure belongs to a running region, so its new name
  goes there as a command.
- `W/chat.rs`: tables instead of entries, delivery after the commit.
- `E/handover.rs`, `E/transfer.rs`, `E/courier.rs`: one transaction changes place and region of the figure and its pack.
  It checks both owners' generations and locks the two region rows in a fixed order. Only then does the memory of the
  target region take them in; loading the same rows again must do no harm.
- A courier also needs the chest at the other end. The target region reserves it first. Transfer and cancellation insert
  the same transfer ID, so only one of the two can happen, even if one side is slow.

**Check:** kill either side at each point of the crossing; `transfer.test.ts`, `regions.test.ts`, `chat.test.ts`,
`move-pack.ts`.

**Stop if** a figure or thing can be in two regions or in none.

### Phase 5: pictures

**Goal:** the effort in the web no longer grows with all players at once. Independent of the database, can start earlier.

**Changes** in `W/gateway.rs`: clients indexed by room (today each change of a figure or thing walks over all clients,
`announce` and `announce_obj`), movements bundled per tick, only differences sent, trade pictures only for those they
concern (`:707`).

**Check:** 200, 500, 1000 figures in one room. On 14 November the web used 23 % of a core with 200 figures [M]; that it
becomes the next limit at 1000 follows from the code, not from a measurement.

**Stop if** the web thread stays above 60 % or the send queues grow. Then several web processes are needed.

### Phase 6: switch over and accept

**Goal:** the game runs on PostgreSQL.

**Changes:** Docker files, `server/launch.ts`, backup (`deploy/mmo-backup.*`), dashboard (`../dashboard.apps.json` reads
the region sockets), `play-load.ts`, which prepares its world through the Spaces.

**Check:** rehearsals and switch as below; then 200, 500, 1000, 1500 players, then at least 24 hours of continuous load.
Restore a backup on another machine once before opening.

**Stop if** a target value is missed twice.

### Phase 7: tidy up

Move hot groups from templates to targeted access: things by place and kind first, then figures, offers, buildings. Empty
the generic table where it pays. Remove the phi-spaces implementation, the stores and the locks that one owner per region
makes superfluous. **Stop** wherever a measurement shows no more gain; the rest may stay.

### Target values for 1000 players

Proposals, not measurements. Measured at the web process, without the Internet.

| What | Target |
| --- | --- |
| Step to its confirmation | p50 ≤ 50, p95 ≤ 120, p99 ≤ 250 ms |
| Durable command | p50 ≤ 80, p95 ≤ 250, p99 ≤ 600 ms |
| No answer after 10 s | ≤ 0.1 % |
| Durable commands | 900/s for 10 min, trial at 1,800/s (expected 300 on average, 900 at peak [E]) |
| Database round trips | none for a step; in the region process no command waits for more than its batch |
| Engine CPU per durable command | ≤ 8 ms [D: 75/s per region with four equal regions, 60 % of one core, steps not yet counted] |
| Load | no single thread above 60 % on average, PostgreSQL ≤ 50 % of the machine's CPU |
| Drift | p95 of the last 10 minutes ≤ 1.2 × that of the first, with 60,000 things |

The step traffic assumes that 20 % of the players are walking at any moment. That share is a guess and the most sensitive
number in this plan.

## Switching over

**Commands do not write to both sides.** There is no common transaction between phi-spaces and PostgreSQL, so a crash in
between would leave them different. The usual pattern for online migrations starts with double writing; here the change
stream takes its place.

1. **Import** a full copy together with the stream's ID and revision.
2. **Follow:** one process per store reads `changes` and writes the data plus `stream_id` and `rev` in the same PostgreSQL
   transaction. After a crash it goes on from there. The stream keeps only 512 KiB (`rust/mmo-space/src/main.rs:25`), a few
   seconds under full load. Whoever falls further behind copies everything again.
3. **Compare only at rest.** The stream reports an entry as gone as soon as a transaction takes it. A held thing is
   therefore missing from the copy for a moment, and an abort brings it back.
4. **Read in the shadow:** the same question to both sides at the same revision, differences go to a log.
5. **Rehearse** the whole move with backups until it works twice without a finding. Compared are the sum of coins, number
   and place of all things, uniqueness, open `Handover` and `Courier`, and everyone's belongings.
6. **Switch in a short maintenance window:** close the entrance, let the commands, crossings and couriers finish, stop the
   NPCs, compare, start all regions together on PostgreSQL, compare again, open.

**The way back is free of loss only until the game opens.** After that it costs the players' new progress, unless an
import back into phi-spaces has been built and tested beforehand.

## Operations and what becomes of them

In phases 3 to 6 the calls keep their names. "Memory" is the region process.

| Space operation | Today | In the region process | In PostgreSQL |
| --- | --- | --- | --- |
| `write` | new entry with a new ID; visible with the commit | insert into the transaction in memory | `INSERT` or `UPDATE` in the batch |
| `take` + `write` (change something) | new ID, entry moves to the end | change under the same business ID, new order number | `UPDATE` with the old place as a condition |
| `take`, `take_if_exists` | exclusive, invisible to all others at once | reserve in memory; **others see the old state until the commit** | `DELETE`; with several writers `FOR UPDATE SKIP LOCKED` |
| `read` under a transaction | shared lock against take | shared lock in memory | `FOR SHARE` where web and region meet |
| `read_all`, `peek`, `count` | oldest ID first, from copy or Space | index in memory, sorted by order number | only when loading and for other regions |
| `write_unique` | checks this one write | unique index in memory | unique index, `ON CONFLICT DO NOTHING` |
| `read_existing`, `StillHeld` | tells "gone" from "held" | the same | `SKIP LOCKED` finds nothing in both cases, `NOWAIT` gives an error |
| lease, `renew`, `cancel` | the Space deletes by itself and reports it | timer in memory, deletion goes into the log | `expires_at` and a sweeper for chat and web sessions |
| `create_transaction` with a lease | lapses with its process | ends with the command or its deadline | open only while a batch is written |
| `changes` | ordered per commit, reports `del` at the take | from the log, after the commit | `region.rev` for readers outside |
| `await_work` | waits in the Space | a channel in memory | `LISTEN` as a wake-up call at most, plus a timer |
| commit limit (192 KiB), 64 steps per batch | shapes the code: 40 things per crossing step, 12 rooms per load | gone | keep batches small for latency |

**SQL sketches, not executed**

```sql
-- One batch. Zero rows from the first statement: a new owner exists; ROLLBACK and stop.
BEGIN;
UPDATE region SET rev = rev + 1
 WHERE region_id = $1 AND owner_gen = $2 RETURNING rev;
INSERT INTO op_log (op_id, actor, result) VALUES ($3, $4, $5);   -- one row per command
UPDATE item SET location = $6, ord = $7
 WHERE item_id = $8 AND location = $9 RETURNING item_id;         -- zero rows: memory is wrong; ROLLBACK, load again
COMMIT;

-- Take over a region whose owner's lease has run out. Load the state only after this is committed.
UPDATE region SET owner = $1, owner_gen = owner_gen + 1, expires_at = clock_timestamp() + $2::interval
 WHERE region_id = $3 AND expires_at < clock_timestamp() RETURNING owner_gen, rev;

-- Unique write (accounts, from the web). Zero rows: the name is taken; the transaction goes on.
INSERT INTO credential (name_key, account_id, salt, hash) VALUES ($1, $2, $3, $4)
ON CONFLICT DO NOTHING RETURNING name_key;

-- Sweeper for what no region owns.
DELETE FROM chat_msg WHERE msg_id IN (
  SELECT msg_id FROM chat_msg WHERE expires_at < clock_timestamp()
   ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED);
```

## Pitfalls, the most harmful first

1. **Duplicated or lost things.** Giver and receiver belong in the same transaction, earlier changes in the same or an
   earlier batch. Otherwise a sale is stored but not the picking up before it. If the outcome of a commit is unknown
   (connection gone), look into `op_log` first; never simply repeat.
2. **Two owners of one region.** A lease alone does not help: a paused process does not notice that it has run out. Only
   the generation checked in *every* write protects, including imports and repair scripts.
3. **Memory and database drift apart after a failed commit.** Do not try to undo single changes in memory. Stop the
   region and load again. This path has to be tested as often as the normal one.
4. **Changed visibility.** Today a held entry vanishes at once from the copy and the page, and the code has got used to it:
   `one()` waits again (`E/execute.rs:158`), `region_of` asks for up to 3 s (`W/gateway.rs:382`). The comment in
   `E/mirror.rs:1-5` says the opposite and is out of date. In future everyone sees the old state until the commit. That is
   better for the page, but commands that read "not there" as "someone has it" change their behaviour and need tests.
5. **A change stream built on sequence numbers.** `nextval` is assigned before the commit and not given back. Whoever
   reads "everything after number 100" misses 99 if it is committed later. Hence `region.rev`: its row lock holds until
   the commit, so the numbers follow the commit order.
6. **Expiry must delete *and* be reported.** In PostgreSQL an expired row stays, and it still blocks a unique index.
   Chat, web sessions, guest accounts (7 days) and notices need this.
7. **Order.** `take` + `write` moves an entry to the end today; an `UPDATE` does not. Order numbers must be explicit, or
   lists and the "oldest" of several things change.
8. **`WORLD_LOCK` as a row.** Every command reads it. As a row lock in the database it would tie all commands together. In
   the region process it stays a lock in memory; so do `RoomLock`, `IslandLock` and `ActorToken`.
9. **Lock order and repetition.** Where two processes meet in PostgreSQL (crossing, accounts), always lock region, account,
   figure, thing, each by ID. After a deadlock (`40P01`) or serialization failure (`40001`), repeat the whole transaction
   including its decisions. An `ON CONFLICT` avoids an error that would abort the transaction.
10. **Numbers.** Everything is `f64` today. Coins and quantities become `bigint`. Check the data for fractions and for
    values such as "forever" (2^53 − 1) before the import. `jsonb` does not keep the order of keys.
11. **Dead row versions and long transactions.** Every `UPDATE` leaves an old row version; a forgotten open transaction
    prevents its removal. Set `idle_in_transaction_session_timeout`, never wait for a model or a player inside a
    transaction, leave free space in hot tables (`fillfactor`), do not index columns that change constantly. Delete
    `op_log` after a fixed time that is longer than any repetition can take.
12. **`NOTIFY`** is a wake-up call, not a transport: payload under 8000 bytes, and with a full queue commits fail. At most
    one per batch.
13. **Clocks.** `now()` stands still within a transaction; leases use `clock_timestamp()`, and only the database's clock
    counts. World time stays separate.
14. **Tests.** More than 80 of 133 test files call the Space directly. `engine_walk.rs` compares two Space servers. Both
    need the interface of phase 1; the walks then compare the two implementations.
15. **Backup.** Hourly SQLite copies become a base backup plus WAL archive. A standby is no backup: it repeats every
    mistaken `DELETE`. A backup counts once it has been restored. The dialogue history of the model NPCs keeps its own
    SQLite files and stays in the present backup.

## Decisions for Lux

| Question | Recommendation | What hangs on it | Needed before |
| --- | --- | --- | --- |
| PostgreSQL, or SQLite in the region process? | PostgreSQL | phases 2 and 4; a second machine | phase 2 |
| Where do the accounts live, nano or big? | with the game on big, standby on nano | On nano registration stays multi-step, but logins and chat data stay apart from the game. On big it is one transaction and needs no tunnel | phase 2 |
| Is one machine for the game, with only a copy on nano, enough? | yes to begin with | If big fails, someone switches over by hand and the last moments may be missing | phase 6 |
| Which hardware for 1000? | decide after phase 3 | Big has 8 cores and shares them with other services | phase 6 |
| Build an import back into phi-spaces? | only if the first days must be reversible without loss | extra work that is thrown away afterwards | phase 6 |
| TypeScript engine: keep maintaining it as the yardstick, or freeze it? | freeze it once phase 3 matches | Maintained, each rule is written twice. Frozen, new rules need tests of their own | phase 3 |
| May the Rust workspace take a PostgreSQL client (`tokio-postgres`)? | yes | New dependencies need your consent | phase 2 |

## What nobody knows yet

- How big behaves from 200 players on, and with many figures in one room.
- How real players behave: the share walking, how they spread over rooms. All load comes from bots.
- How many entries of each kind production holds, and how many thing IDs are duplicated.
- How much of the engine's CPU is rules and how much is Space calls and world copy.
- Combat: planned, not in any load script.

## Sources

**In the repository:** [web-und-space-indizes.en.md](web-und-space-indizes.en.md) (results of 14 November),
[lasttest-2026-11-08.en.md](lasttest-2026-11-08.en.md), [betrieb.en.md](betrieb.en.md),
[stapel-plan-2026-12-25.en.md](stapel-plan-2026-12-25.en.md), [welt-aufteilen.en.md](welt-aufteilen.en.md),
[raster-inventur-2026-11-24.en.md](raster-inventur-2026-11-24.en.md) (`WORLD_LOCK` under load). The `fsync` samples:
`~/phi-load/2026-11-13/space-profile3/ost.txt`.

**PostgreSQL** (all read on 31 December 2026):
[locking clauses](https://www.postgresql.org/docs/current/sql-select.html),
[INSERT and ON CONFLICT](https://www.postgresql.org/docs/current/sql-insert.html),
[sequences](https://www.postgresql.org/docs/current/functions-sequence.html),
[NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html),
[HOT updates](https://www.postgresql.org/docs/current/storage-hot.html),
[repeating transactions](https://www.postgresql.org/docs/current/mvcc-serialization-failure-handling.html),
[locks](https://www.postgresql.org/docs/current/explicit-locking.html),
[WAL archive](https://www.postgresql.org/docs/current/continuous-archiving.html),
[standby](https://www.postgresql.org/docs/current/warm-standby.html),
[partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html),
[versions](https://www.postgresql.org/support/versioning/)

**Others:** [SQLite WAL](https://www.sqlite.org/wal.html),
[SpacetimeDB licence](https://github.com/clockworklabs/SpacetimeDB/blob/master/LICENSE.txt),
[Kleppmann on leases and fencing](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html),
[Stripe on online migrations](https://stripe.com/blog/online-migrations)
