# FORUM: encrypted rooms (plan, 2026-11-29)

## 1. Goal and decisions

A room's contents (brief, material, every version of the document, messages, objections, ballots, pictures, the
copies of workspace files, model answers, check findings, scripts) are stored in the space only as ciphertext. The
key belongs to the room's members, as in the chat of spaces-mmo (`spaces-mmo/client/chatcrypto.ts`): each person has a
key pair whose private half the server keeps only sealed with that person's room password, and each room key is
sealed to the public key of each member.

Decisions of the owner of the project (2026-11-29):

- **The key is the members'** (not a server key). Between the times a room is open, nobody on the servers can read it.
- **The servers read while a room is open.** When a member unlocks a room, the browser hands the room key to the web
  process on big, which keeps it in memory while a member has the room open, and gives it to the other processes
  (agents, model, checker, sources, sandbox) sealed to each one's own key, for as long as the room is open or a run is
  active. The page, the export, the checks and the scripts keep working as today. The space's store on nano and its
  backups never hold plaintext. The checker and the sandbox run on nano: while a room is open they hold its key in
  memory like the processes on big (a grant goes to every process announced in the space; access to the space is the
  boundary, so any local process on big or nano that reaches the space could get the keys of open rooms). The owner
  of the project chose this on 2026-11-29 over moving those roles to big or leaving encrypted rooms without checks,
  scripts and PDFs.

What this does **not** change, and the help says so:

- Room names, member lists, timestamps, run metadata (phase, rounds, tokens) and the Spend entries stay plain.
- The model providers get the plaintext of every call, as today.
- While a room is open, big can read it.
- A room password forgotten by every member means the room is lost; nobody can recover it.
- Rooms written before a room was encrypted, and backups of them, stay as they were; the migration rewrites the
  entries, but plaintext may stay in the SQLite file's free pages and old backups until they are vacuumed or expire.

## 2. Design

### 2.1 The sealing layer (`server/sealed-space.ts`)

A wrapper around the `SpaceLike` that `connectSpace` returns, used by every process. For the room-scoped types it
moves the **content fields** (a list per type, `SEALED`) into one field `_sealed` on write, AES-256-GCM with the
room's key, and opens it on read, take and every other answer. The additional data names the type, the room and the
entry's plain key fields, so the server cannot move a sealed field to another room, type or entry.

- Which room: the entry's `session` field. Types that carry room contents but no `session` (the requests of the
  checker, sandbox, sources and files processes, `PdfPart`) get one.
- A template that names a sealed field is refused (`SealedTemplate`), in tests and in production: a sealed field cannot
  be matched, and silently matching nothing would lose work.
- A room without a key in this process: reading a sealed entry throws `RoomLocked`. The web process shows the room as
  locked; the agents keep the item and try again later (a locked room is a pause, not a failure).
- Entries of a room that is not encrypted pass unchanged (`RoomCrypt` of the room says whether it is).
- Parts of pictures, PDFs, uploads and previews are cut at 40 000 characters (was 48 000): sealed and in base64 they
  stay under the space's 64 KiB per entry.

### 2.2 Keys

- **Person** (`ForumUserKey`, by user ID): an ECDH P-256 public key and the private key sealed with the person's room
  password (PBKDF2-SHA-256, 600 000 rounds, AES-GCM), made in the browser. Copied from `spaces-mmo/client/chatcrypto.ts`
  (FORUM imports nothing from other projects), the copy kept in step by `checks/shared-copies.test.mjs`.
- **Room** (`RoomKey`, by room and user): the 32-byte room key sealed to the member's public key (ECDH with an
  ephemeral key, HKDF-SHA-256, AES-GCM, additional data room and user). The owner's browser makes the room key when it
  encrypts the room. A member without a `RoomKey` yet (invited before they made their key) gets one from the browser of
  any member who unlocks the room later.
- **Processes**: each process makes an X25519 key pair at start (`server/seal.ts`, as the provider logins do) and
  announces the public half. The web process seals the room key to each (`RoomGrant`, by room and process, with a lease)
  while the room is open or a run is active, and renews it; a process keeps the key in memory until the grant lapses.

### 2.3 Open and closed

- **Unlock** (page): the person types the room password once per browser session; the browser opens its private key,
  opens the `RoomKey`, and sends the room key to the web process (HTTPS, with the session's CSRF token). The web
  process keeps it for the room while any member's page of that room asked within the last 30 minutes
  (`FORUM_ROOM_OPEN_S`), and during a run.
- **Closed**: no page asked for 30 minutes and no run active: the web process forgets the key and the grants lapse.
- **A restart** of the web process: every room is closed. A run in a closed room waits (its items are not given up);
  it goes on when a member unlocks the room.

## 3. Phases

Each phase ends with typecheck and `npm run test:codemode-forum` green.

**A. The sealing layer and the test mode.**
- `server/sealed-space.ts`: the `SEALED` lists, the codec and `SealedTemplate`, `RoomLocked`; the `session` field on
  the requests that lack it; parts cut at 40 000.
- Test mode `FORUM_TEST_ENCRYPT=1` (`npm --prefix codemode-forum run test:encrypted`): every room is encrypted with a
  key made for it, known to every process. The whole suite must pass in it.
- `tests/encrypted.test.ts`: a run with a picture, an upload, a document, messages and objections, then the **raw**
  space read without the layer: no field holds the brief, a section's text, a message, an objection, the picture's or
  the upload's bytes. A counter-probe: the same check on a room that is not encrypted finds them.

**State (2026-11-29):** A done (e2d0f20); B and C done together (B alone could not be deployed: the other processes
would have had no key): `server/room-keys.ts` (ForumUserKey, RoomCrypt, RoomKey, the web process's RoomKeeper),
`server/room-grants.ts` (process keys in the Process entries, RoomGrant), `client/lib/roomcrypto.ts` on the copy
`client/lib/chatcrypto.ts`, `client/forum/RoomCrypt.tsx`, the help article `help.topic.encrypted_rooms`, and
`tests/rooms-crypt.test.ts`. A worker takes only requests of rooms it can read (`takeOpen`), so a closed room keeps no
other room waiting. Phase D (below) encrypts rooms with contents as well.

**B. Person and room keys, unlock on the page.**
- Browser side (`client/lib/roomcrypto.ts`): the person's key, the room key, unlock, rewrap for a new member,
  change of password.
- Endpoints: the person's key (`/api/me/key`), a room's keys (`/api/rooms/<room>/keys`), unlock
  (`/api/rooms/<room>/unlock`), encrypt a room (`/api/rooms/<room>/encrypt`, owner).
- The page: "Raum verschlüsseln" for the owner of a room without a task; the password prompt in a locked room; a lock
  symbol in the rooms list; "Raum schließen"; the change of password in the settings. The web process boxes the room
  key itself for a member without a box while the room is open (it holds the key then anyway), so no member's browser
  has to.
- Tests: two people in a room, the second gets the key when the first unlocks; a wrong password; the server's entries
  hold no room key in plaintext.

**C. Processes and runs.**
- Process key pairs, `RoomGrant`, renewal and lapse; a run in a closed room waits and goes on after an unlock.
- `tests/rooms-crypt.test.ts`: the web process stops during a run, the run does nothing while the room is closed, and
  finishes after a member unlocks it on the restarted web process.

**D. Migration, help, rollout.**
- Encrypting an existing room rewrites its entries (one transaction per entry, resumable); the
  space's file is compacted afterwards (`server/compact-store.ts`).
- Help (DE, EN): what is encrypted, what is not, the password and what losing it means.
- Rollout: per room, by its owner; nothing is encrypted at the deploy.

**State of D (2026-11-29):** done. The owner encrypts a room with contents too, not during a run
(`RoomKeeper.encrypt`). `sealRoom` takes each plain entry of the room by its ID and writes it sealed in the same
transaction, with a lease of `entryLeaseMs()` (the store does not say how long an entry had left), and removes what
an operation left over (`TRANSIENT`: model answers, check and script results, the parts of PDFs, uploads and
previews). It stops when a pass moves nothing and goes on at the next unlock if it was cut off.
The old plain text stays outside the entries for a while. Compacting alone does not remove it:
- in the space's change log, until the newest 4 MiB of changes no longer reach back to it (`maxLogBytes`);
- in the answers of decided calls, which the core keeps 24 h (`claimResultMs`) so a retried call finds its answer;
- in the file's free pages and the WAL.

The first two are live rows. A restart must keep them, because a process of big retries its calls across it.
`server/compact-store.ts` therefore reads the stopped file first. It refuses while any entry, change batch or kept
answer holds a sealed field of an encrypted room in plain, and says why; `--force` compacts anyway. Once none is
left, it rewrites the file with secure_delete (`phi-spaces/erasure-sqlite`, now an exported subpath).
On nano the command is `npm --prefix codemode-forum run docker:nano:compact`: it stops the space container, runs the
compaction and starts the container again. Backups made before keep the plain text until they expire.
`tests/rooms-crypt.test.ts` covers this on the TypeScript and the Rust space, with short windows (the test knobs
`FORUM_MAX_LOG_KIB`, `FORUM_CLAIM_RESULT_S`):
- a room with a task and a finished run is encrypted; nothing of it is plain in the space, and the leftovers are gone;
- compacting is refused while the change log and the answers still hold the text;
- after they have passed, the compacted file holds none of it;
- the space starts on that file, and the room opens and reads as before.

## 4. Risks

- A content field missing from `SEALED` stays plain: the leak test of phase A, which runs every kind of entry.
- A template on a sealed field: refused by the layer, so the full suite in the test mode finds each one.
- A forgotten password: the room is lost; the page says so before the owner encrypts.
- A run that waits in a closed room holds its budget; it ends by the room's usual limits.
