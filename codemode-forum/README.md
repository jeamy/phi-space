# phi-spaces codemode forum

At least three AI models develop one plan together and write it as one document. They talk to each other, change the
document, and vote until a majority agrees that the plan can be carried out. The plan for this application, with its
phases, is `docs/gemeinsame-planung-plan-2026-11-22.en.md`.

[Safety notes](#safety-notes) lists the risks that remain, the [changelog](#changelog) what changed and which changes
concern security.

**Status: phases 1 to 12 of that plan.** The first runs with real models (phase 0, and phase 12 as far as it got) and what they changed are in
`docs/live-runs-2026-11-23.en.md`; `tests/live/run.ts` makes one such run against a running stack (it costs tokens),
`tests/live/collect.ts` and `tests/live/report.ts` make the results page of the runs from the space. The application has its processes, its space, the run mechanics, the admin
login and the model limits (phase 1), the plan task with its document kept in sections and versions (phase 2),
read-only sources the models read in (phase 3), the discussion of the table (phase 4), the checker (phase 5), table
B, where the models write at the same time (phase 6), **ballots**: the table changes the plan until a majority of
the models agrees that it can be carried out (phase 7), table A, where the models take turns (phase 8), and **both
tables in one run**: the two ways of working compete, and the better document is the base of the result (phase 9).
The page shows the difference between versions, both documents side by side, the comparison and the standings; the
result is exported with a generated appendix; there are help pages in German and English and a Docker test bed on
this machine (phase 10). The space process has a Rust implementation of its own, `rust/forum-space`, and a task may
read in a **remote repository** fetched over https from a host the operator allowed (phase 11). A run begins with the **roll call**, the **kickoff** and the
**replies**; then it writes at one of two tables:

- **table B** (`way: "parallel"`): every model proposes an outline and the table picks one; the sections are dealt
  out and drafted side by side; the checker checks; then rounds of **ballots**: every model votes on the version and
  raises its objections, each section with objections is revised by a model that did not raise them, until a majority
  approves, the rounds are used up, or the table is stuck and asks the person;
- **table A** (`way: "turns"`): one model writes the outline and every section; then the **turn** goes round the
  table: whoever has it reads the whole document, objects, and revises the sections concerned itself, with what the
  others objected to; after the turns of a round every model writes its ballot. Without a `way` a run writes the
  first draft only (no turns, no ballots).

A run with `way: "both"` (the page's default) sets up both tables at the same time; see "Both tables in one run".

The application is a directory of its own. Its base is copied from `codemode-chat/` (the comments at the top of each
file say so) and it imports nothing from there; it depends on the library as `"phi-spaces": "file:../spaces"`.

## The page

FORUM is the page a person uses (`client/forum/`, plan `../docs/forum-seite-plan-2026-11-26.en.md`, phase 2). Its
places:

- **Rooms** (`/`): the rooms of the signed-in person with their role, the number of tasks and a state: still empty,
  resting, working, **waiting for you** (a run is stuck or a question to the person is open, also after the run has
  ended) or plan accepted (`ForumHub.summary`, in `GET /api/rooms`); creating a room; the person's ID for invitations.
  The bar counts the rooms that wait, and so does the browser tab's title.
- **A room** (`/r/<room>`): three panes, **Files** (the task's material), **Table** (the brief, a new task, the run and
  its talk with the person's answers) and **Plan** (the comparison, the document, its versions, accepting and
  objecting). Above 1100 px side by side; from 760 px Table and Plan with Files as a drawer; below 760 px one pane at a
  time with a bar of the three at the bottom, the Table's tab counting the open questions. The pane stays in the
  address (`#files`, `#table`, `#plan`), so a link leads to it.
- **Settings** (`/settings`): the name at the table, the ID, signing out, language, light or dark, the colours, and
  for each room one owns the people in it (inviting by ID, removing) and its defaults for a run (models, way, rounds,
  agents a model, budget, the answer time). For an administrator also the providers of every model process (adding a
  key, signing in, a test call, removing), the allowed models and the limits (`client/forum/AdminPlace.tsx`).
- **Help** (`/help`) and, for administrators, the **expert view** (`/expert`): the earlier page with everything at
  once, also models, providers, repository sources and the system's processes (until the administration moves to the
  page in a later phase).

Every control of the page is a wrapper of `client/forum/controls.tsx` (field, text area, choice, tick, action) with
a visible or screen-reader label and a help tip beside it (`client/lib/tips.ts`); `tests/page.test.ts` holds the page
to that, to no width above 360 px in `client/styles/page.css`, and to its routes, manifest and icon. The panes the page
shares with the expert view are in `client/panes.tsx`, the room's state in `client/lib/use-room.ts`. Screenshots in
`docs/screenshots/`, taken by `tests/screenshots.ts` (fake models, the local Keycloak, headless Chromium).

## What you see

This section describes the expert view (`/expert`, `client/App.tsx`). Open a room (the name after `#` in the URL) and create a **plan task**: the brief (up to 8000 characters), the language
of the document, optionally an outline to keep and criteria of your own. Each task is a block of the room. Choose three
to five models, a budget, and start the run on it. Each model gets a name for this run, M1, M2, …, drawn anew every
time; the models learn each other only by these names. The page shows who is at the table, how far the run is, what it
used, and the document: every version, who wrote which section, and which sections a version changed. A section that
is not written yet shows what it is to say. The system bar lists the processes and today's model calls.

Beside the document (`client/App.tsx`, `client/lib/diff.ts`):

- **versions and their difference**: choose a version and one to compare it with; every section then shows the lines
  removed and added, and inside a changed line the words that differ; unchanged sections are marked as such. The
  difference is shown as text, never as HTML;
- **both documents side by side**, when both tables have one; the tabs above choose a table or both;
- **objections beside their sections**: what still stands (open, or declined and so standing for its raiser), and how
  many are settled;
- **ballots** per round and version, with every model's rating of each criterion;
- **the comparison** after a run with both tables: the result and why, each table's rounds, use and approvals, and
  every model's blind comparison with its reasons;
- **the standings** over all runs with both tables: how often each way of working was the base of the result;
- **help** (`/help`, `client/help/articles.ts`): fifteen articles in German and English.

## The result and its export

`GET /api/plan/<room>/<block>.md` (the same under `/api/rooms/<room>/plan/<block>.md`) returns the result as
Markdown (`server/export.ts`). Which version that is: the one a person accepted (their word is final); else the result
of the newest run with both tables; else the version a table accepted; else the newest draft, and the export says that
nobody accepted it. `?table=` and `?version=` name another version, `?plain=1` leaves the appendix out.

After the plan comes an **appendix a program generates** from the entries of the run, in the language of the task; no
model writes it: the brief and the criteria, the sources with their commit, the models under their names at the table,
which version this is and who accepted it, the way of working and, after a run with both tables, the base and why,
the final round and each table's numbers, the sections taken over from the other table, the table's decisions, the
questions to the person that stayed unanswered (the assumptions), every ballot, the objections still standing with
who holds them, the notes, and the cost. The appendix begins after a line with a fixed marker, so what is before it
is the plan and nothing else.

```bash
node --experimental-strip-types codemode-forum/server/export-plan.ts --room <room> --block <id> --out docs/plan.md
```

writes the same to a file (`--table`, `--version`, `--plain` as above; `--space` names another space). A person runs
it: no process of the forum writes into a repository.

## The plan task and its document

A task (`server/plantask.ts`) is held against seven fixed criteria (the plan's section 9) and the person's own.

The document (`server/plandoc.ts`) is never one text: a `PlanSection` entry is one revision of one section (at most
24 kB), a `PlanDoc` entry one version of the document (the ordered sections, each by id and revision; at most 40
sections and 96 kB). A new version writes only the sections that changed. Two `unique` fields make writers safe:

- a section revision names the revision it builds on. Of two writers of the same section only the first gets in; the
  second is told the newer text and works with that. A model whose section was revised while it wrote writes again;
- a version has one number. Writers of different sections do not exclude each other: the second takes the next number.

A task is a **plan** or a **document** (`kind: "document"` with a `name`: requirements, an architecture, a
comparison), held against three general criteria (`DOCUMENT_CRITERIA`) and the person's, its prompts speaking of a
document and without the phase rule. A task may read the room's other documents (`room`: their block IDs): each as it
stands when the task is created (the accepted version, else the newest draft, said so), copied into the task as a
source of kind `room`, read with the `room:` calls. A member writes a section on the page (`POST
/api/rooms/<room>/section`): a revision with the person as author under the same rule, a stale base answered 409 with
the newer text. A section that names a picture of the task in backticks shows it beside itself.

**The project folder** (`server/files.ts` `save`, phase 7). `POST /api/rooms/<room>/save/<block>` with an ID drawn by
the page writes the document's export to `<project folder>/<name>.md` through the room's agent: the bytes fixed once
under the save ID, the operation ID written back before the write, against the file version the block's last save
returned (`PlanSave`), so a retry and a sources process killed on either side of the write give one file version. A
file changed or removed in the workspace is not overwritten: 409 with its text beside the room's. `save/register`
writes the register as `sources.md`; the room's default `saveOnAccept` saves every accepted version by itself. The way back: `POST /api/rooms/<room>/load/<block>`
reads the saved file again; a newer version becomes a new version of the document, cut at its `## ` headings and
matched to the sections by title, the appendix left out, the person as author (`hub.load`, `parseSaved`). A PDF of the
linked folders is a download (`GET /api/rooms/<room>/download?path=`).

**The register of sources** (`server/register.ts`): every source a task reads is a `SourceRef` of the room, proposed
when the task is created (one entry per source however many tasks read it); a member adds a link by hand and accepts or
declines with the reason (`GET`/`POST /api/rooms/<room>/register`); the sections that cite a source are worked out from
the documents as they stand (a path in backticks, a quoted line, a link's address). A table vote on sources and the
checker's report on claims resting on sources not accepted follow with research (phase 9).

`GET /api/rooms/<room>/plan/<block>` returns a version with its texts (`?version=n`, else the newest) and the list of
versions; `GET /api/rooms/<room>/plan/<block>.md` the newest version as Markdown. Text from a model is untrusted: the
page escapes its HTML and keeps only http(s) and mailto links (`client/lib/safe-markdown.ts`).

## The discussion

The models talk through messages in the space (`server/talk.ts`, `PlanMessage`), written as lines in a fixed form
every model can produce: `question to M2: …`, `question: …` (to the table), `question to person: …`, `proposal: …`,
`note: …`, `answer #id: …`, `agree #id: …`, `disagree #id: …`.

- **Kickoff.** Before anything is written, every model at the table says how it understands the brief and may add up
  to four messages. It may read in the sources first.
- **Replies.** A question to a model must be answered by it, a question to the table by the next model at the table,
  and every other model votes on each proposal. Each model that owes something gets one `reply` item with a deadline
  (`FORUM_REPLY_WAIT_S`, default 300 s); a reply that does not come by then is no longer waited for.
- **Decisions.** A proposal more than half of the models at the table agree to (the proposer among them) becomes a
  `PlanDecision`. Every later prompt has the decisions as binding.
- **The person** can write to the table at any time (the page, or `POST /api/rooms/<room>/message`), also as an answer
  in a thread. What the person said stands in every later prompt, before the decisions, and outranks them. A question
  to the person holds the run until it is answered or `FORUM_PERSON_WAIT_S` (default 300 s; a room's owner may set up to `FORUM_PERSON_WAIT_MAX_S`, 3600 s) has passed; what is not
  answered by then the writer treats as an assumption to make and to name.
- **Limits.** A message has at most 2000 characters, a model keeps at most 12 messages a round, a thread at most 8;
  a model has one vote a proposal and none on its own.

A model learns the others only by their names at the table. `GET /api/rooms/<room>/talk/<block>` returns the messages
and decisions. A block that already has a document skips the kickoff: a run on it goes on writing.

## Table B: writing at the same time

(`server/review.ts`, and the flow in `server/run.ts`.)

1. **Outlines.** Every model at the table proposes an outline (`PlanOutline`). With a `pick` item each names the one
   it prefers among the others' (`PICK M2: why`); the outline most models named becomes version 1, among equals the
   one whose proposer comes first at the table. If the person fixed the headings there is nothing to pick.
2. **Drafts.** The sections are dealt out in turn, beginning with the proposer, and drafted in parallel, each a
   version of its own (the document store takes concurrent writers of different sections).
3. **Check**, as at table A; what the checker finds goes to the model that wrote the section.
4. **Rounds of ballots** (`rounds`, default 2, at most 8; see "When a plan counts as agreed"). Every model reads the
   whole document, may read in the sources, and with its ballot raises objections in a fixed form, `objection on "<heading>": <defect> | fix: <what would resolve it> |
   quote: "<words of the plan>"`, or `NO OBJECTIONS`. An objection names a section of the document and a fix, or it is
   none; at most six a review. With its review a model may say things to the table (after a line `MESSAGES`); what
   it asks or proposes there is answered and voted on in the same round.
5. **Revisions.** Each section with open objections gets one `revise` item that carries all of them and is not for
   the models that raised them (unless every model at the table did). The reviser mends what an objection names, or
   leaves the text where it is wrong: then the objection is kept as declined. A `PlanObjection` is open, resolved
   (with the version that took it up) or declined. Then the check, then the next round.

The rounds end when the table has agreed, when they are used up, or when the table is stuck.

## Table A: taking turns

(`way: "turns"`; the flow in `server/run.ts`.)

1. **First draft.** The first model at the table writes the outline and every section; the checker checks, and what
   it finds goes back to that model.
2. **The turn** (`turn`, a work item only the agents of one model take). In the first round it goes to the others in
   their order at the table (the first draft was the writer's turn), in later rounds to everybody. The model that has
   it reads the whole document, may read in the sources, and answers with objections in the form of table B or
   `NO OBJECTIONS`; it may add messages for the table. For every section with an open objection, its own new ones
   and those the others raised in their ballots, it gets a `revise` item of its own: it mends the section, or leaves
   it where an objection of another model is wrong (declined; an objection of its own it leaves unmended counts as
   withdrawn). Then the checker checks, what it finds goes to the model that revised the section, and the turn
   passes on.
3. **A turn nobody takes** passes on: a turn and each of its revisions has `FORUM_TURN_WAIT_S` (default 600 s). After
   that, or when its model fails three times, the run's note says so and the next model has the turn; objections
   left unrevised stay open for it.
4. **Ballots.** When every model had the turn, all of them vote on the version as at table B (next section). What a
   ballot objects to is not dealt out: it waits for the turns of the next round. From the second round on a model
   whose last ballot counts as an approval is passed over while no objection is open.

The rounds (`rounds`, default 2, at most 8) end as at table B: the table has agreed, the rounds are used up, the
version fails the checks, or the table is stuck and asks the person.

## Both tables in one run

(`way: "both"`; `server/compare.ts`, and the flow in `server/run.ts`.) The run itself waits; each table is a run of
its own (`TableRun`, run id `<run>-A` and `<run>-B`) with all models, its own roll call, kickoff, discussion,
document and agents, on **45 % of the budget** each. They work at the same time.

1. **Exchange.** A review (table B) and a turn (table A) show the other table's document as it stood after its last
   round, with that table's decisions and open objections, as reading material. A model may propose to its own table
   `proposal: take over "<heading there>" into "<heading here>": why`. It is decided like any proposal; once decided,
   the section is revised with the other section as material, no reviser can decline it, and the new revision names
   its origin (`origin`: table, version, section). Messages do not cross tables.
2. **Who is first.** When one table has agreed, the other finishes the round it is in and begins no other (its first
   round it has in any case).
3. **Blind comparison.** When both are through and there are two documents, every model compares them as "X" and
   "Y", without table or author (which table is X changes from model to model): `PREFER: X`, a reason per criterion,
   and what each does better than the other, `better Y: what | from: "<heading in Y>" | into: "<heading in X>"`
   (`PlanCompare`). The **base** is the only table that agreed; if both or neither did, the document more models
   prefer; among equals the table that spent less.
4. **Joint final round** (`<run>-F`). What the other document does better (at most six points, one per pair of
   sections) becomes proposals at the base's table; every model votes; the agreed ones are worked into the base, each
   revision naming its origin; the checker checks; then one round of ballots. If it agrees, that version is the
   **result** (`PlanResult`); if not, the base as it was stays the result, and the later versions stay in the
   document's history.
5. Every such run leaves a `PlanStrategyStat` (rounds, cost and approvals per table, the base and why, the final
   round, the result). The page shows the standings over all runs: how often each table was the base.

With one document only, that one is the result; without budget for the comparison, the table that agreed, else the
cheaper one. Stopping the run stops its tables.

## When a plan counts as agreed

(`server/ballots.ts`.) In every round each model at the table writes **one ballot** on the newest version; a model
has one vote however many agents it has. A ballot says `BALLOT: APPROVE` or `REJECT`, rates every criterion, says
what became of the model's earlier objections, and raises new ones.

**An approval counts** only when the ballot rates every criterion as met and gives for each words that are in the
plan (at least three, checked by the program), raises no objection, and none of the model's own objections still
stands. An approval without that evidence is kept, with the reason why it does not count.

**A version is accepted** (`PlanAccept`) when

- more than half of the models at the table approve it; a model that owes the table an answer does not count yet;
- approval is not the authors' alone: of the sections that changed since the last round of ballots, at least one
  approving model wrote none; in the first round, where every section is new, each section needs an approver who did
  not write it;
- the version passes the checks (one that fails gets no ballots), and nothing the person objected to is open.

**Objections** are a ledger: open; resolved by a revision; then confirmed, opened again or withdrawn by the one who
raised it, with its next ballot; declined when the reviser left the section as it was. A declined objection stands
for the model that raised it (its ballot cannot count until it withdraws) and for nobody else.

**Against moving targets:** from the third round on a new objection blocks only against a section that changed
since the model's last ballot. Against any other section it is kept as a note.

**When the table is stuck** (two rounds end with the same objections standing and no more approvals, or there is no
majority and nothing to revise), it asks the person and waits `FORUM_PERSON_WAIT_S`; with their answer it goes on,
without one the run ends there. A run also ends when its rounds are used up without a majority.

**The person has the last word.** `POST /api/rooms/<room>/accept` accepts a version, whatever the table said.
`POST /api/rooms/<room>/objection` objects to a section: no reviser can decline it, and the table accepts nothing
while it is open. Stop ends the run.

## The checker

A text has no sandbox, but a plan over sources has facts a program can check (`server/checks.ts`). When every section
is written, and again after every round of revisions, the checker process checks the newest version, without a model:

| Check | What it wants |
|---|---|
| path | every file or directory the plan names in backticks is in a source of the task, or is marked as new: `` `path/new.ts` (new) `` |
| quote | every line quoted as `` > `path/file.ts`: the line `` is in that file (asked of the sources process) |
| section | the sections the person fixed are there, and every section is written |
| phase | the plan numbers its phases ("Phase 1", …; also Step, Schritt, Etappe), and each says how it is verified |
| link | a link `[title](#anchor)` leads to a section |
| size | the sections and the document are within their limits |

The writer is told these conventions with every section. A name in backticks counts as a path when it begins with a
directory the sources have at their top or ends like a file; commands, calls and options do not. Without sources,
paths and quotes are not checked. The result is a `PlanCheck` entry kept with its version; the page shows it.

What the checker finds goes back to the writer as fact, not as opinion: one `revise` item per section, with the
findings and the section as it is. A run checks at most three times (after the drafts and after two rounds of
revisions); what is left then is named in the run's closing line and stays with the version. From phase 7 on a
version that fails gets no ballots.

## Sources, read-only

A task may bring sources (`server/sources.ts`), fixed when it is created:

- **documents** a person uploads: up to 10 text files (.md, .txt, .csv, .json, .yaml), 800 kB together, kept in the
  space as pages (`SourceFile`);
- **a local git repository** at a branch, tag or commit: one of those the operator lists in `FORUM_REPOS`
  (`name=/abs/path,…`). Only an admin learns their names and may name one. The task keeps the commit; a later commit
  changes nothing for it.
- **material from the room's workspace** in spaces-files (`server/files.ts`): once the room's owner has linked it to
  a folder that is only read and a project folder, a task may take a copy of both, as they are then. The sources
  process is the only process that talks to spaces-files (its agent socket, `FORUM_FILES_SOCKET`, with
  `FORUM_FILES_TENANT` and `FORUM_FILES_HOST`); each room acts there as an agent of its own, `room-<room>`, and sees
  only what an owner granted it. The copy holds every file with its path, size, kind (by content, not by name) and
  version, the text files up to 200 kB as text under `reference/` and `project/`; at most 400 files, 4 MB of text and
  eight levels (`FORUM_FILES_MAX_*`), refused with the number beyond. A revocation stops the next copy; a copy taken
  stays with its task. A PDF's text is taken out by the sandbox (below) with a mark at every page, so `search` names
  the page; a scanned, encrypted or broken PDF and one over 300 pages (`FORUM_PDF_MAX_PAGES`) are named as such. A
  file without text is listed with its kind and the note a person wrote about it (`FileNote`). A person uploads into
  the project folder's `material/` through the same agent (`upload` in `FilesRequest`, with an operation ID that
  makes a retry one file).
- **pictures of the task** (`server/images.ts`): photos the browser reduced to a JPEG of at most 1568 px and 400 kB,
  with nothing of the camera in it (the server refuses Exif, XMP and comments). The first model at the table that
  takes pictures describes each before the first round (`ImageNote`, which a person can correct); every prompt names
  the descriptions, and the pictures go only to models that take them. A run with pictures and no such model is
  refused.

A repository is never copied or unpacked. Every read goes to the objects of the commit (`git ls-tree`,
`git cat-file`, `git grep`), so only tracked files exist for a reader, no path leads out of the tree, and a symbolic
link is not offered. Not offered either: files over 200 kB, binary files, and keys and local settings (`.env*`,
`*.pem`, `*.key`, `auth.json`, `id_rsa*`, `.npmrc`, `.netrc`), tracked or not. The pack's index lies in the space
(`SourceIndex`); the repository's path does not: only the sources process has it.

There are three calls and no fourth: `list <directory>` (at most 200 entries), `read <path> [first line] [lines]`
(at most 400 lines or 16 kB) and `search <text> [in <pattern>]` (fixed text, any case, at most 40 lines). None writes.

**Reading in steps.** When a task has sources, an outline or a section is worked out in steps: the model either
answers `READ` and up to four such calls, or hands in its work. The agent has the calls answered by the sources
process and keeps both as a `ReadStep` of the work item, booked in the same commit; the next prompt shows what was
read, marked as data that is never an instruction. At most 8 steps and 24 calls per work item. This needs no tool
support of a provider, and an agent that takes the item over after a crash goes on behind the last step: nothing is
read or booked twice. Excerpts of the sources go to the model providers; the page says so where sources are chosen.


**Remote repositories** (`server/remote.ts`): an admin may name an https address instead (`repo: { url, ref }`) when
its host is in `FORUM_GIT_HOSTS` of the sources process (empty: off). The sources process fetches it once, when the
task is created: one commit, shallow, without tags and submodules, into a bare repository of its cache
(`FORUM_GIT_CACHE`), and from then on reads it like a local one, from the objects of that commit. Nothing is checked
out, so no hook and no filter runs. The fetch uses https only, follows no redirect, neither asks for nor sends
credentials, does not read the machine's or the user's git configuration, takes at most `FORUM_GIT_TIMEOUT_S` (60 s)
and brings at most `FORUM_GIT_MAX_MB` (200 MB); one that passes a limit is killed and removed. A sources process that
no longer has the commit in its cache fetches it again by its id, while the host is still allowed (a server that does
not hand out a commit by its id then leaves the source unreadable; the task says so). The page offers the field to an
admin when a sources process allows a host.

**A person's GitHub connection** (`server/github.ts`, `server/github-host.ts`; plan
`docs/forum-github-plan-2026-12-02.en.md`, phase 1): with a GitHub App set up for the sources process
(`FORUM_GITHUB_CLIENT_ID`, `FORUM_GITHUB_CLIENT_SECRET`, `FORUM_GITHUB_APP_SLUG`; all three or none), a signed-in person
connects their GitHub account under **Settings → GitHub** (`/github/connect`, back at `/github/callback`) and chooses on
GitHub which repositories the App reaches (Contents: Read and write since phase 4; with read-only, every push is refused with a message that names the permission). The code crosses the space sealed to the sources
process, which alone exchanges it and keeps the person's tokens in one file of `FORUM_GITHUB_DIR` (mode 600; in Docker
the volume `forum-github`), refreshes them, lists the repositories reached and, on **Disconnect**, revokes the grant at
GitHub and forgets everything. The space holds only the GitHub login a person is connected as. In the task form
(**More → Load my GitHub repositories**) the person names one of them as the task's source (`repo: { github:
"owner/name", ref, shareWithRoom: true }`, phase 2; any signed-in person, unlike a remote address, which stays an admin's): the sources
process asks GitHub with the person's token whether they reach it, then fetches it like a remote repository, the token
in git's environment as a header, into a cache of that person alone (`<FORUM_GIT_CACHE>/people/<person>/<connection>`). The source
records whose connection it came by (`via`); a repository gone from that cache is fetched again with it, while it
still reaches it. Adding a private source confirms sharing it with current and future room members. Disconnecting
clears its RAM and disk caches immediately. Material already copied into results remains in the room. **Writing to a branch** (phase 4; `hub.githubPush`, `POST /api/rooms/<room>/github/<block>` with
`repo`, `branch`, `folder`, `id` and `preview`, followed by the returned `digest` and `publish: true` for a public target): a member with a connection of their own writes the files a save writes
(the document, and for an accepted version the scripts it cites) and the code files the document holds (each fenced
block whose first line names a file, `` ```c file=src/ruler.c ``, at that path from the repository's root; the writers
are told so in `checks.ts` `CONVENTIONS`, `github.ts` `codeFilesIn` takes them out, the later block of a path wins)
as one commit onto a branch `forum/…` of a repository their connection reaches. The sources process does it through GitHub's Git Data API with that person's token (tree,
commit without an author, then a new ref or `PATCH` with `force: false`): never the default branch, never under
protected configuration paths, never forced, at most 200 files and 10 MB. The preview binds the file bytes, repository
identity and visibility, GitHub connection and starting commit. It marks existing destination files where GitHub
returns them. A public target has a separate confirmation label. The export can trigger existing repository CI.
Room-encrypted payload parts and receipts follow the room's sealing rules. FORUM persists the intended commit
before updating the ref. A retry of the same confirmed push ID can recover the receipt without rebuilding the
document, and a branch whose tree is unchanged gets no additional commit. `tests/github.test.ts` against the fake GitHub of `tests/github-fake.ts` (its git over http and Git
Data API too).

## Processes and the one space

Every role is its own process, and the processes talk only through one phi-space. A process that dies lets its
transactions lapse, and its work comes back for another process of the same role.

| Process | File | Job |
|---|---|---|
| space | `server/space-host.ts` | owns the space (phi-spaces' own SQLite store) and serves it on `FORUM_LISTEN` (default `unix:/tmp/codemode-forum-space.sock`) |
| sources | `server/source-host.ts`, `server/sources.ts` | the only process that sees repositories (`FORUM_REPOS`). Answers the reading calls (`SourceRequest`, `SourceResult`), opens a repository pack when a task is created, publishes the repositories' names (`SourceInfo`) |
| sandbox | `server/sandbox-host.ts`, `server/pdf-extract.ts`, `server/pdf-worker.ts` | takes a PDF's text out (`PdfRequest`, `PdfResult`) and announces itself (`SandboxInfo`); it reaches the Space and opens no PDF itself: each is read by a child with pdfjs-dist under Node's permission model, bounded in heap and time, in user namespaces of its own (no network, the Space's socket covered), or in Docker by the pdf worker, a container without a network that shares only its socket's volume with the sandbox. Without either it reads nothing |
| checker | `server/check-host.ts`, `server/checks.ts` | runs the mechanical checks on a version (`CheckRequest`, `CheckResult`) and writes the result (`PlanCheck`); asks the sources process about quoted lines |
| agents | `server/agent-host.ts`, `server/run.ts` | takes the agent slots of runs and works off their work items, each in its own transaction |
| model | `server/model-host.ts`, `server/llm.ts`, `server/calls.ts` | the only process that calls models. Takes an `LlmCall`, builds the prompt from the space (the task, the document), writes the `LlmResult` and a `Spend` entry in the same transaction; publishes the models (`ModelInfo`), follows the admin's choices (`ForumAdmin`) |
| web | `server/index.ts`, `server/hub.ts` | Next.js page, REST API, WebSocket. Follows the space's change stream and pushes a fresh snapshot when a room changes; creates tasks, serves the document, starts and stops runs |

There is no judge, and nothing here runs code from an entry; the sandbox only reads PDFs (scripts are phase 10 of docs/forum-seite-plan-2026-11-26.en.md).

Entries in the space so far: `ForumRoom`, `RoomLock`, `PlanTask`, `PlanSource`, `SourceFile`, `SourceIndex`, `SourceInfo`, `SourceRequest`, `SourceResult`, `ReadStep`,
`PlanMessage`, `PlanDecision`, `PlanOutline`, `OutlinePick`, `PlanObjection`, `PlanBallot`, `PlanAccept`, `PlanDoc`, `PlanSection`, `PlanCheck`, `CheckRequest`, `CheckResult`, `ForumRun` (the run and its
lock, one per room), `AgentSlot`, `WorkItem`, `ItemStart`, `RollCall`, `ForumRunDone`, `ForumLine`, `LlmCall`, `LlmResult`, `Spend`, `ModelInfo`,
`ForumAdmin`, `AdminSession`, `QuotaLock`, `QuotaUse`, `Process`, `RoomLink`, `FilesRequest`, `FilesResult`, `FileNote`,
`UploadPart`, `UploadDone`, `PreviewPart`, `TaskImage`, `ImagePart`, `ImageNote`, `PdfRequest`, `PdfPart`, `PdfResult`,
`SandboxInfo`.

## Runs

- A run works on a plan task. After the roll call, the kickoff and the replies (above), the first model by its name
  at the table among those that answered writes the outline (version 1: every section with what it is to say) and then every section, each one version more.
  With several agents for that model the sections are written side by side. If fewer than three models answer the
  roll call, the run ends there. A run on a task whose document exists writes the sections still open.
- The models write in the task's language.
- A run names **three to five different models**; fewer are refused. Each model gets the same number of agents (1 to 3).
  More agents make a model faster, not stronger: what counts is counted per model.
- A run **needs a budget** in tokens or dollars. A visitor's run gets `FORUM_RUN_BUDGET_TOKENS` at most; an admin
  names the budget freely. Before each model call the run admits it against the budget under its lock, so a run ends
  at most one call's estimate beyond it.
- A model call that fails, or whose text cannot be used (an outline without sections, an empty section), is tried
  three times, each paid call is booked, and after that the run goes on without it. A section that is too long is cut
  at a paragraph.
- Stop ends the run at once: its items, slots and waiting calls go, and a call in progress is aborted.
- A run survives its processes: an agent that dies gives its item back when its lease lapses
  (`FORUM_AGENT_LEASE_MS`), and a restart of the space with its SQLite file keeps the run.

## Models

Off by default. `FORUM_LLM=1` plus credentials turns them on; model calls cost tokens. The model process keeps its
credentials in `FORUM_AUTH_FILE` (default `.local/auth/credentials.json`, mode 600; in Docker the volume `forum-auth`),
filled once from `~/.pi/agent/auth.json` (`FORUM_AUTH_SEED` names another file, empty for none) while it does not
exist; environment keys go on working. An administrator adds a key or signs in on the page: the model process asks
through the space what the provider's flow asks, the page seals each answer to that login's public key
(`server/seal.ts`), and nothing typed is kept in the space (`server/providers.ts` the web side,
`server/provider-host.ts` the model side, every login, removal and test in `AdminAudit`). A login calls no model, so
it works with `FORUM_LLM=0`; the test call needs it. The limits the page sets (`ForumSetting`, `server/settings.ts`)
are held to the environment's values as ceilings. No model may take part until an admin chooses some in the panel on the left, or `FORUM_MODELS`
names parts of model ids. The admin password is `FORUM_ADMIN_PASSWORD`.

Guards: `FORUM_MODEL_PARALLEL` calls at once per model process (default 2); `FORUM_LLM_PER_MIN` calls per minute
(default 20) and `FORUM_LLM_PER_DAY` per UTC day (default 500), shared by every model process through the space; a
visitor's address may use `FORUM_TOKENS_PER_IP_DAY` tokens a day (default 1 000 000).

The model process loads the models through `spaces/agent/src/live-models.ts`, so pi-ai must be installed in
`spaces/agent/`. The web process and the tests never load it, but `npm run typecheck` and `next build` check that file
too and fail without it.

## Commands

```bash
npm --prefix codemode-forum install           # once: next, react, typescript and the link to ../spaces
npm --prefix codemode-forum run dev           # all six processes (Next.js dev mode), http://localhost:4100
npm --prefix codemode-forum run build && npm --prefix codemode-forum start   # the same with the production build
npm --prefix codemode-forum run space         # or one process: space | sources | checker | agents | model | web
npm --prefix codemode-forum run typecheck     # own tsconfig, not part of the root tsc
npm run test:codemode-forum                   # tests (they start the processes themselves, with fake models)
npm --prefix codemode-forum run backup        # a consistent copy of the running store
npm --prefix codemode-forum run docker:image  # the image (typecheck and build inside)
npm --prefix codemode-forum run docker:local:up     # one container per role on this machine, http://localhost:4110
npm --prefix codemode-forum run docker:local:logs   # … :down stops them; docker:test runs the suite in a container
```

`server/restore.ts --from <file> --yes` puts a backup back while the space is stopped. Configuration:
`codemode-forum/.env.example`. Ports: web 4100, space 4180 when it listens on TCP.

**Docker** (`docker/Dockerfile`, `docker/docker-compose.yml`, taken over from codemode-chat): one image, one container
per role. The local test bed (`docker:local:up`, compose project `phi-spaces-forum-local`) runs the space and the
checker as host "nano" and web, agents, model and sources as host "big", over TCP as between two machines; it
publishes the page on 4110 and the space on 4190, both on loopback. The repositories a task may read in are mounted
read-only into the sources container only, whose file system is read-only as well: `FORUM_REPOS_DIR` is the directory
on this machine, `FORUM_DOCKER_REPOS` names the repositories as the container sees them
(`FORUM_REPOS_DIR=/home/me/src FORUM_DOCKER_REPOS=phi-space=/repos/phi-space`). The scripts read
`codemode-forum/.env` when there is one. A role sees only the forum's settings named in `x-forum-env` of the compose
file, not the whole `.env`: `FORUM_OIDC_CLIENT_SECRET` and `FORUM_ADMIN_PASSWORD` reach only web, and only the model
container gets the whole `.env` (the model credentials have no fixed names), with those two emptied. A new `FORUM_*`
setting a role reads goes into `x-forum-env`.

**The Rust space server** (`rust/forum-space`, a workspace of its own on the core's `phi-space-host`, like
`codemode-space` of codemode-chat): the same environment, the same ready line, the same store file as
`server/space-host.ts`.

```bash
cd codemode-forum/rust && cargo build --release && cargo test && cargo clippy --all-targets
FORUM_SPACE_SERVER=rust/target/release/forum-space npm run test:codemode-forum   # the suite against it
FORUM_SPACE_SERVER=rust/target/release/forum-space npm --prefix codemode-forum start
npm --prefix codemode-forum run docker:image:rust && npm --prefix codemode-forum run docker:rust:up   # the test bed with it
```

`FORUM_SPACE_SERVER` names the binary (relative to `codemode-forum/`); one that is not there ends the start, it never
falls back. `docker/docker-compose.rust.yml` lays the binary over the space container. big and nano run only the Rust
implementation (R-D12), so the scripts for a server are `docker:nano:rust:up` (space and checker) and `docker:big:up`
(web, agents, model, sources, link); `docker:nano:up` refuses. Since 2026-11-27 the forum runs
on them (phase 3 of docs/forum-seite-plan-2026-11-26.en.md, models off): the space and checker on nano on
127.0.0.1:4180, reached from big through the user unit `forum-nano-tunnel` (`docker/forum-nano-tunnel.service`); web,
agents, model and sources on big on the forum's own bridge network (`docker/docker-compose.big.yml`, the page on
127.0.0.1:4100). Rootless Docker keeps that network from big's loopback, so the container `link` (`docker/link.sh`,
image `phi-spaces-forum:link`) forwards the two ports the roles need there, the space's tunnel and FILES' agent port,
over one SSH connection to big itself. Its key, in `FORUM_LINK_KEYS` with the host's `known_hosts`, may only forward to
these ports (`restrict,port-forwarding,permitopen="127.0.0.1:4180",permitopen="127.0.0.1:4210",command="/bin/false"`
in `authorized_keys`); `FORUM_LINK_TARGET` is the host's sshd as `user@IPv4:port`. web believes x-forwarded-for from
the network's gateway (`FORUM_PROXY_PEERS`). Until 2026-12-01 these roles shared the host network. The page sits
behind the nginx site `https://codeforum.eibrain.org` (`docker/nginx-codeforum.conf`); the sign-in at
`https://id.eibrain.org`, Keycloak in the compose project `phi-idp` on big (`idp/server.sh`, `idp/nginx-id.conf`,
idp/README.md "On big"). The daily backup is `deploy/forum-backup.sh` with its systemd units on both hosts (the
space's store on nano, Keycloak's dump on big, each host holding both in `~/phi-backup/forum`). An update is
`git pull --ff-only` and the host's script; the help's operations article has the same in short.

## Tests

`tests/forum.test.ts` starts the space, an agents process and a model process with the fake models of
`tests/fakes.ts` as real OS processes (`tests/stack.ts`) and covers: a run from the roll call to the written document
and its bookings, the refusals (no task, fewer than three models, unknown models, no budget), a fixed outline and two
agents writing side by side, a stopped run, a model that does not answer, the budget, an unusable outline and a
section too long, a section a second writer revised meanwhile, a run across killed agents and a restarted space and
model process, and the admin login. `tests/plandoc.test.ts` covers the document store (shared sections, the refused
second writer, concurrent writers, order and removal, the sizes at their limits), the reading of a model's outline and
section, the task's checks and the links of a section. `tests/sources.test.ts` builds a git repository and covers what
a pack offers and refuses (a path that leads out, a symbolic link, keys, large and binary files, untracked files, a
later commit), the limits of the three calls, a task with a repository and documents whose writer reads first, a
writer that reads as long as it may, a sources process killed with a request taken, and an agent killed between two
steps of its reading. `tests/talk.test.ts` covers the reading of a model's lines, what the table keeps (the limits,
one vote a model), who owes a reply and when a proposal is decided, a run whose table talks (kickoff, replies, a
decision and the person's word in the writer's prompt), and the two deadlines (a reply that never comes, a question
the person does not answer). `tests/checks.test.ts` has a plan that passes and, for each check, a plan that fails
exactly it; what counts as a path, a quote and a phase; a run whose writer mends what the checker found; and a writer
that mends nothing, which ends after three checks. `tests/table-b.test.ts` covers the reading of a review and a
pick, the picked outline and the dealing of sections, a run at table B (three outlines, picks, dealt drafts, two
review rounds, an objection taken up by another model, a note said with a review), objections of two models to one
section, and a round across a restart of every process. `tests/ballots.test.ts` covers the reading of a ballot and
when it counts, the tally (a majority of the models, not of the authors alone, nothing of the person open) and the
stall rule, and runs in which everybody approves (three agents a model, three ballots), approvals come without
evidence, an objection is declined, an objection comes too late against an unchanged section, the table is stuck and
goes on with the person's answer, and the person objects and accepts. `tests/table-a.test.ts` covers table A: the
turn going round the table before the ballots, a model that revises what it objects to in its turn and takes up what
the others objected to (and one that is passed over), a turn nobody takes in time, and an agents process killed in
the middle of a turn. `tests/both.test.ts` covers runs with both tables: the reading of a comparison, the base and
the points for the final round; a run in which both tables agree, the models compare blind and the final round takes
over two sections that name their origin; a final round that does not agree, which leaves the base as the result; a
table that takes over a section of the other, which agreed first, and then begins no further round; the tables'
shares of the budget; and a stopped run, which takes its tables with it. `tests/export.test.ts` covers the
difference between two texts (lines, the words inside a changed line, the cut of long unchanged stretches); the export
of a run with both tables, which equals the result text for text, with its appendix, the same through both addresses
and through `server/export-plan.ts`, and what the page is told of the comparison; the export after a failed final
round (the base, not the newest version), a German task with a German appendix and a declined objection named with
who holds it, and a version the person accepted. `tests/remote.test.ts` covers remote repositories against a git server on
this machine (`git http-backend` behind a small bridge): the addresses that are refused (another protocol, a user or
password, a host that is not allowed, which is never contacted), a redirect that is not followed, a branch that is
not there, a task whose repository is fetched once into a bare, shallow cache and read like a local one, a sources
process that lost its cache and fetches the task's commit again (and does not once the host is off the list), and a
repository that is too large and a server that is too slow, of which nothing stays. `tests/space-server.test.ts`
covers the switch to the Rust space server. `tests/page.test.ts` holds the FORUM page to its controls with label and
tip, its widths and its routes; `tests/auth.test.ts`, `tests/forum.test.ts` and `tests/talk.test.ts` also check the
rooms' states in the list. `tests/help.test.ts` holds the help articles to both languages, the
same anchors in each, and links that lead somewhere. `tests/providers.test.ts` covers the logins from the page with the
made-up provider of `tests/providers.ts` (`FORUM_PROVIDER_MODULE`, only with `FORUM_TEST=1`): a key login with every
kind of prompt whose key is nowhere in the space's files, a wrong key scrubbed from the message, the test call, a
removal, the audit, a sign-in whose refreshed token survives a restart, a model process killed during a login and a
cancelled one, and the ceilings; `tests/auth.test.ts` refuses providers, limits and a room's defaults to those who may
not set them. `tests/files.test.ts` runs the join with spaces-files against a real one
(`spaces-files/tests/support/agent-host-fixture.ts` as a process): the link and its refusals, a copy of the granted
folders and nothing beside them, a run that reads it, a revocation, a sources process killed during a copy, and each
limit of the walk at its edge. `tests/workspace-files.test.ts` (the same spaces-files) covers uploads (sent again, a
sources process killed after the write, a taken name, a lying name, a revoked editor), every kind of PDF with and
without a sandbox, previews, file notes, and the isolation of the reader (a probe that reaches no file, no Space socket
and no network; the pdf worker over its socket). `tests/images.test.ts` covers the pictures of a task: the JPEG checks,
the description by a model that takes pictures, a corrected one, a run refused without such a model.
The room as a project (phase 7): `tests/kinds.test.ts` holds a document task to its own criteria and words and a task
that reads another's accepted version, which a later version does not move; `tests/people.test.ts` a person's section
and a model's on the same base (whoever comes second is told the newer text); `tests/save.test.ts` saving into the
project folder against a real spaces-files (a retry and a sources process killed before and after the write each give
one file version, a changed or removed file is not overwritten and both texts come back, a revoked editor is told,
save on acceptance); `tests/register.test.ts` the register of sources (`server/register.ts`: proposed once per source,
a link by hand, accepted or declined with the reason, the citing sections worked out from the documents) and
`sources.md`.
`tests/loadback.test.ts` the way back (phase 8): a saved file loaded as a new version, matched by heading, without its
appendix, nothing for an unchanged file, a file too large refused, a run going on from the loaded text, and a PDF
downloaded.
`tests/research.test.ts` research (phase 9; `server/research.ts`, `server/search.ts` a copy of codemode-chat's): a web
search refused while the administrator or the room has it off and when FORUM_SEARCH_PER_DAY is used up; a run at table
B that searches, with the results marked as data, the cited result in the register with who found it and the query, an
address named from memory marked so, the table keeping one link and declining the other on the round's tally, the
report on what the accepted version cites that is not accepted (in the room and in the appendix), and a canary server
named in the results that never gets a request. The fake search is `tests/search-fake.ts` (FORUM_TEST_SEARCH_MODULE).
The room's link offers **Ask for consent** while the sources process names spaces-files' page (`FORUM_FILES_PAGE`):
it opens spaces-files' `/link` with the room's agent, its host and the two folders, where their owner grants them
without a tenant administrator (phase 11; the evidence is spaces-files' `tests/consent.test.ts`).

On the servers the sources process reaches spaces-files over TLS instead of its socket (`FORUM_FILES_NET`,
`server/files-net.ts`; phase 12): one proven connection for every room's agent, the host key and the certificate it
trusts in the volume `forum-files-key`, enrolled once with `server/files-net.ts enroll <token>`; `tests/files-net.test.ts`.

`tests/scripts.test.ts` scripts (phase 10; `server/scripts.ts`, `server/script-runner.ts`, `server/script-vm.ts`,
`server/isolate.ts`): a program runs in pi-codemode's QuickJS VM in a child isolated like a PDF's reader (user
namespaces here; in Docker the pdf worker's container without a network, reached over its socket) and gives its value;
a loop is cut at FORUM_SCRIPT_MS and its child ends; no network, module, tool or process; `read` reaches its own task's
files through the sources process and no other task's; the day's bound refuses; a killed sandbox gives its request
back; a model's run (an answer RUN with a js block) comes back as data in its next prompt, is kept as a ScriptRun and
cited as `script:<id>`; a member runs one on the page (`/api/rooms/<room>/scripts`, a viewer only reads); the scripts an
accepted version cites are saved to `scripts/` beside it; and no import path leads from web, agents, model, sources or
checker to the VM, which refuses to load anywhere but the sandbox and the pdf worker.

In the container each job of the pdf worker runs as a user of its own without rights (`server/job-users.ts`): it can
write nowhere and has at most 32 processes and threads. After a job the worker ends every process of its user before the
user is given to another job, and ends itself when it cannot. For this it is the container's root with the capabilities
SETUID, SETGID and KILL alone; it checks its container at the start and does not run otherwise. In a rootless Docker the
container's root is the account Docker runs as, so the worker itself parses nothing a job sends but a PDF reader's one
answer, in a fixed form. What comes from a script's VM is bounded while it is read (`server/lines.ts`). `npm --prefix
codemode-forum run test:wall` checks all of this in the container itself (`tests/wall/`, needs Docker and the image).

Python is off by default, and no deployment starts its worker: scripts are JavaScript only. The worker
(`server/python-worker.ts`, the image `docker:image:python`) runs one program at a time in a container of its own.
`FORUM_PYTHON` (`off`, `admins` or `members`) is read by the sandbox process alone. It announces Python after a test job
succeeded, and the other roles go by that (`server/scripts.ts`). `tests/python-flow.test.ts` tests the way to the worker
with a stand-in, and `npm --prefix codemode-forum run test:wall:python` the worker in its container and one run of models
through it ([plan](../docs/forum-python-plan-2026-11-30.en.md), sections 14 and 15).

### A person's own model access

With a sign-in, the credentials above serve administrators only. Everyone else brings API keys of their own
(`/settings#access`, `docs/forum-byo-keys-plan-2026-11-29.en.md`):

- **Keys:** the model process keeps one file per person beside its own (`people/`, `FORUM_OWN_AUTH_DIR`), never the
  Space (`server/own-access.ts`). Neither side ever falls back to the other's (`server/payer.ts`).
- **Providers:** anthropic, openai, google, mistral, openrouter, groq, xai and deepseek, with API keys only. One is
  withheld while a variable its SDK reads by itself is set in the model process.
- **Calls** have a queue and limits of their own: `FORUM_OWN_PARALLEL`, `FORUM_OWN_PER_MIN`, `FORUM_OWN_PER_DAY`.
- **Runs** have agents and places of their own (`server/places.ts`): one run of a person at a time, `FORUM_OWN_RUNS`
  together (the same value for web and agents). The next start ends those over `FORUM_OWN_RUN_HOURS`.
- **Storage** (`server/storage.ts`, `tests/storage.test.ts`): the rooms of one owner who is no administrator hold
  `FORUM_OWN_STORE_MIB` (64) together. Once the whole space holds `FORUM_OWN_SPACE_MIB` (11/16 of its entries' limit, 176 of 256 MiB), these rooms take
  nothing more. The same values for web and model. It is measured in the space, not booked.
- **Other limits:** no web search on a person's own access, and at most 20 rooms.
- **Accounts:** `FORUM_REGISTER=1` shows "Create account". The provider must allow registration (`idp/README.md`).

`tests/own-access.test.ts` and `tests/storage.test.ts` cover this.

## Sign-in

`FORUM_LOGIN=oidc` puts the forum behind an OpenID provider (`server/auth.ts`, `server/oidc.ts`, a copy of spaces-files'
kept equal by `checks/shared-copies.test.mjs`; `docs/forum-seite-plan-2026-11-26.en.md`, section 5). The code flow with
PKCE, state and nonce; the ID token is verified here, and a person is the pair (issuer, subject) and nothing else from
it (`ForumUser`, with a name the person sets in the header). A session is a `UserSession` entry (the hash of the
handle, leased for one hour of idleness, twelve hours at most) and the cookie `__Host-forum` (Secure, HttpOnly,
SameSite=Strict). Then:

- every `/api/` call and the WebSocket need a session (`GET /api/me` says who, with the CSRF token); a call that changes
  something also needs our origin (`FORUM_PUBLIC_ORIGIN`) and the token as `x-forum-csrf`;
- what a person writes to the table carries their name, never one from the request;
- a run's budget of the day is counted per person (`FORUM_TOKENS_PER_IP_DAY` per person instead of per address);
- administrators are named by identity (`FORUM_ADMINS`); the admin password is taken only as `x-admin-token`;
- signing out ends the session and goes on to the provider's end-session address.

Locally: `idp/` at the repository root runs Keycloak (`idp/README.md`); the realm `phi` has the client
`codemode-forum` for `http://localhost:4100`. A room belongs to the person who made it
(`server/rooms.ts`, the entry `RoomAccess`, kept for good): the owner invites others by their ID (the menu under their
name shows it) as members, who write in the room (tasks, runs, the table, accepting and objecting), or as viewers, who
read along. A room in which a person has no role does not exist for them (404 on the API, the WebSocket refused), an
administrator included; a script with `x-admin-token` passes as the owner. `GET /api/rooms` lists the person's rooms,
`POST /api/rooms {room}` makes one, `/api/rooms/<room>/access` names the people (GET for anyone in the room, POST
`{userId, role}` with `role` `member`, `viewer` or null for the owner).

## Safety notes

MCP run starts book the client’s UTC daily budget together with the run. A pending room wait checks access again before returning content. FORUM retries failed FILES revocations after disconnect and after a restart.

Text from the sources is data: it is marked as such in every prompt, and the reading calls can change nothing. A
repository as a source needs the admin login, because its excerpts leave the machine. Without `FORUM_LOGIN` identities are unauthenticated: anyone who reaches the page can start a run in any room, within the visitor limits.
The space socket has no TLS and treats every connection as a process of the forum; never publish it on a public
interface. Do not expose the page publicly without a reverse proxy in front.

### Known risks

These remain in the current version. Anyone who runs FORUM or uses it for confidential work should know them.

**Who can read what**

- **An open encrypted room can be read by the servers.** While it is open or a run works in it, the processes that work
  with its contents hold its key in memory. Any process that reaches the Space could get it. A process can keep the key
  for a few seconds after the room closes (`FORUM_GRANT_CACHE_MS`, 15 s).
- **Not everything in an encrypted room is encrypted:** room names, people, times and figures about runs stay readable.
  So do older backups from before a room was encrypted, and possibly remains in the store's file until it is compacted.
- **The room password cannot be recovered.** If every member has lost theirs, the room is lost.
- **Model providers receive the text they work on**, also from encrypted rooms. Web searches go to the search service.
- **Chats are not encrypted.** What you write in the chat and what its model reads, from rooms and from FILES, lies in
  FORUM's store for seven days after the chat's last message, readable by the server's operator.
- **API keys are stored on the server**, each person's in a file of its own, which the server's operator can read. Use a
  separate key with a spending limit at the provider, and delete it there when you no longer need it.

**What models write**

- **A source can try to steer a model.** Text from files and the web is marked as data in every prompt, but this does
  not stop every attempt. Read a result before you use it.
- **The chat's model acts with your rights.** Text it reads (a room, a file in FILES) can try to steer it into writing
  messages, sections or files you did not ask for. Only a run and removing a file wait for your click; look at the tool
  steps under each answer.
- **A script's result proves nothing.** It is what the program returned, and a program can return anything. Read a saved
  script before you run it elsewhere: there it runs without the sandbox.

**The sandbox for PDFs and scripts**

- **It shares the server's kernel.** Its container has no network and no access to the Space, and each job runs as its
  own user without rights. A flaw in the PDF reader or the script VM, together with one in the kernel, could still get
  out. Node's `--permission` is an extra layer, not protection against hostile code.
- **Its worker runs as the container's root**, with three capabilities, so that it can start each job as another user
  and end it. In a rootless Docker that root is the account Docker runs as. No job runs as root.
- **Without Docker** (development, tests), jobs run in user namespaces under the developer's own account, without a user
  of their own for each job. Do not open PDFs or run scripts from people you do not trust there.

**Open registration**

- **The limits do not stop someone with several accounts.** A few accounts can fill the storage meant for people's rooms,
  or take every place for runs on people's own keys.
- **The store's request records have one limit for everyone** (`FORUM_MAX_CLAIM_MIB`). Once it is reached, the store
  refuses new requests, also from administrators, until older records expire.
- **Rooms and tasks cannot be deleted yet.**

Where registration is open, watch the storage and keep backups. More on these limits: `docs/forum-byo-keys-plan-2026-11-29.en.md`,
section 2.3, and `docs/forum-verschluesselung-plan-2026-11-29.en.md`.

### Reporting a security problem

Please do not describe a security problem in a public issue before it is fixed.

- **A problem in FORUM or phi-spaces itself:** [report it privately on GitHub](https://github.com/jeamy/phi-space/security/advisories/new)
  (you need a GitHub account). Only the maintainers and people they add can see the report.
- **A problem with one installation,** such as its settings or your account: contact its operator privately.

Say which version or commit is affected and what can happen. Leave out other people's data, and never include passwords
or API keys.

## Changelog

The newest changes come first. FORUM has no version numbers: an entry has a date and, where it helps, the commit.
**Security** marks changes that concern the protection of data, accounts or costs. Such an entry says what could happen,
who was affected and what operators have to do. It is published only once the fix runs on our own servers.

### 2026-12-18

- **Ballots: the rule against approval by authors alone is the same in every round.** Each section that changed
  since the last round of ballots needs an approving model that did not write it. Before, from the second round on,
  one approving model had to have written none of the changed sections, which a table whose models had all revised
  a section after objecting could not meet, so such runs ended without a majority although two of three approved.
- **Ballots: a slip of form no longer voids an approval.** A model that approves backs each criterion with words of
  the document. Words quoted over several lines (a ranking block, or the quote on the line below) are now read whole;
  before, only their first line was checked and the approval did not count. Words that are not quite the document's
  are kept with the ballot, as before marked "backed: no", but the approval counts; only an approval none of whose
  words stand in the document is none. The other rules (every criterion met, no objection of its own standing, not
  the authors alone) are unchanged.

### 2026-12-17

- **Single calls on the page:** a task that a program uses for single model calls over MCP shows them in the Files
  pane under "Single calls over MCP": each call of the last three days with its model, time, state, pictures, tokens
  and cost, and the totals, never the prompt or the answer. The room's guide says that such a room needs neither a
  workspace nor a run and offers to show all panes; the guide itself stays.

### 2026-12-16

- **Single model calls over MCP:** a connected program can ask one of the installation's or the person's models
  for one answer, with pictures of a task attached, without a run: `forum_model_info` names a model's price, whether
  it takes pictures and whether it is reached through a subscription; `forum_model_call` starts the call (at most 42
  of the task's pictures, 8,000 answer tokens; the same `callId` again starts nothing new) and `forum_model_result`
  fetches the answer, for three days. Each call books its worst case into the connection's daily cap before it is
  sent, and the model process books what it cost, as for a run. An administrator's calls take the installation's
  access, anyone else's their own. The consent page names the worst case of a call. transitsieve's arm B ranks its
  light curves this way.
- **Subscriptions on the providers' page:** a provider an administrator reached by signing in with a subscription
  says so on the page, and the tip at the sign-in says it before: runs and calls on it are not billed per token, the
  costs FORUM shows are list prices that no bill shows, and the subscription's limits and terms apply.
- **An administrator's runs over MCP:** `forum_run_start` refused every administrator, because it asked for their
  own model access, which the settings never show them (they see the installation's providers instead). An
  administrator's run through a connection now takes the installation's models, as a run they start on the page; the
  connection's daily cap still counts it. Anyone else's run is paid by their own model access as before. The consent
  page and the Connections in the settings say so.
- **Consent page of the files (spaces-files):** read on a folder below a workspace's root is given by read on the
  root, and the files refuse it on its own unless the folder is restricted. The page asked for it anyway when a room
  was linked to a read folder inside a workspace, so a consent with read on the root ticked was refused, and one
  without it was granted but gave the room's agent nothing it could see. The page now leaves that read out where the
  root is ticked (or the agent holds it already), says that it needs the root where it is not ticked, and asks once
  more before granting folders the agent would not reach. A restricted folder still gets read of its own.

### 2026-12-06

- **Pictures on request:** a task can give its pictures to the models on request instead of all on every call
  (`pictures: "view"` on the page's new-task form, in `forum_task_create`, and by default from the 25th picture). The
  models then get an index (id, name, size, description) and answer with a first line `VIEW` and up to twelve ids;
  what a piece of work asked for is attached to its later calls until it is done, at most 24 pictures in three steps,
  counted apart from reading. Such a task holds up to 200 pictures, a task that chose `inline` 24. With more than 24 on
  request the pictures are not described first (`describe: "none"`, or set it yourself). The mode is fixed when a run
  starts; runs started before keep giving every picture. `forum_task_images` lists which pictures each model asked for
  (`views`, with a cursor of its own) and leaves the pictures out on later pages. In an encrypted room which pictures
  were asked for is sealed. Checking a task's pictures reads eight at a time (it failed above about 30), the checker
  recognizes all 200 picture names in backticks (was 20), and the per-minute request and upload limits allow sending a
  full 200-picture batch in one go (`FORUM_REQ_PER_MIN` 300, MCP 300, 240 pictures a minute per room).
- **Rooms over MCP:** an AI client can create a room (`forum_room_create`; creating a room you own again returns it,
  at most 20 rooms a person as on the page) and set its defaults (`forum_room_settings`, the owner only, with the
  page's checks: research, the person's wait, saving an accepted version, models, way, rounds, budgets; the fields
  given replace those values, the others stay). `forum_room` shows the room's defaults and its linked folders, and
  `forum_task_create` takes a fixed `outline` (the headings in order). Linking a room to the files stays on the page.

### 2026-12-05

- **Pictures outside the space:** a task's pictures are kept as files (`FORUM_BLOB_DIR`, `server/blobs.ts`; in Docker the
  volume `forum-blobs` of the web and model containers on big), the space keeps only their entries with the SHA-256.
  In an encrypted room a picture's file is sealed with the room's key; a room encrypted later has its pictures' files
  sealed with its entries and the plain ones removed. Every read checks the hash, so a damaged or swapped file shows
  as a missing picture. A picture's file counts for its owner's storage as before, and all pictures together hold at
  most `FORUM_BLOB_MAX_MIB` (4096). Files no entry names are removed after `FORUM_BLOB_GRACE_H` (72) hours. Pictures
  added before stay in the space and are read from there. *Operators:* recreate web and model with the new compose
  file (the volume is new); the daily backup on big now also packs the pictures (`forum-blobs-….tar.gz`) and sends
  them to nano, the restore is in `deploy/forum-backup.sh`. Readable on the disk of an encrypted room: how many
  pictures a task has and their sizes (help: "What stays readable").

- **More room for everyone:** the space's entries hold 256 MiB together instead of the core's 64 (`FORUM_MAX_SPACE_MIB`,
  set by both space servers; the document derives from claims, entries and 256 MiB besides unless `FORUM_MAX_DOC_MIB`
  names it, and a document too small for them is refused at the start). Rooms of persons who are not administrators
  share 11/16 of it (176 MiB) instead of 44 MiB, each owner's rooms hold 64 MiB together (`FORUM_OWN_STORE_MIB`, was 8),
  and a task holds up to 24 pictures (was 12). *Operators:* the web and model processes read `FORUM_MAX_SPACE_MIB` as
  the space does, so set it the same on both hosts or leave both at the default; a `FORUM_MAX_DOC_MIB` of 1280 left in
  an `.env` is now too small and stops the space. Measured with the Rust space at 240 MiB of entries: 273 MiB of memory
  after a restart, ready after one second.

- **Long texts with emoji stay whole:** a source text longer than 12,000 characters was kept in parts cut at a fixed
  length; an emoji or another character outside the basic plane that fell on a cut came back as two replacement
  characters, for the models and for every reader of the copy. Texts are now cut between characters (workspace copies,
  uploaded documents, the room's other documents). Copies taken before keep their parts.

- **AI clients prepare a task completely:** a connected client creates a task with the room's linked workspace as its
  source (`workspace` on `forum_task_create`: the copy of the folders as they are then, refused while the room is not
  linked) and with criteria of its own (`criteria`), and adds pictures for the models to a task (new tool
  `forum_image_add`: a JPEG without metadata as base64, the limits of the page: 400 kB, 1568 pixels, 12 a task; sent
  again under the same ID it is one picture). `forum_room` names for each task the sources it took, with their number
  of files, and the number of its pictures, so a client checks what arrived. Two new reading tools show the details:
  `forum_task_sources` lists every file of a task's workspace copy with its size and, for a file copied as text, the
  SHA-256 of the copied text; `forum_task_images` lists a task's pictures with the SHA-256 of their bytes and every
  description written of them, the model's first one beside a person's correction, page by page however many there
  are. `forum_room` and `forum_wait` name when the run started (`startedAt`), so a client whose start reply was lost
  tells its run from an older one. A copy of which a part is missing is refused, by these tools and by the models'
  reading alike, instead of being read as if whole. A viewer's client and a read-only connection add nothing. The chat's
  model does not get the picture tool.

### 2026-12-04

- **The chat's width:** the chat panel, in FORUM and in FILES, gets wider or narrower by dragging its right edge with
  the mouse, or with the arrow keys once the edge is selected (Shift for larger steps). The browser remembers the width.
- **The chat and FILES:** where the operator links them (`FORUM_FILES_URL`, `FORUM_EMBED_ORIGINS`; in FILES
  `FILES_CHAT_URL`), "Connect FILES" in the chat opens FILES in a window of its own: the person signs in there and
  chooses the folders and whether the model may write. The model then lists, reads and writes files there as that
  connection ("FORUM chat" under FILES' Connections); it only proposes removing a file, which happens on the person's
  click. The same chat appears on the left of FILES' page. What the model reads from FILES goes to its provider and
  lies in FORUM's chat entries for seven days, counted against the person's storage.
- **Chat with a model:** a panel on the left of every page (the tab "Chat" at the bottom left, folded with «) talks
  with a model of the person's own access (an administrator may also choose the installation's); with several models
  a choice at the bottom picks one. The model reads rooms, follows runs, answers the tables' questions, writes
  messages and sections, objects and accepts versions, with the person's role and as "<person> via <model>"; a run it
  proposes starts only on the person's click. Encrypted rooms are not read or written by the chat. Every call is paid
  by the person's own key and booked as any other. Help: "Chat with a model".
- **AI clients take part:** a connected client (Claude or another MCP client) sees the open questions of the tables
  to the person in every room and answers them, follows a room (it waits for a run to start or end, the document to
  change or a new question), writes messages to the table, writes or adds sections of the document against the
  revision it read (a section changed meanwhile is not overwritten, the client gets the new state), raises objections
  and accepts a version. What it writes stands under the person's name with "via" and the client's name. A viewer's
  client still only reads. New tools `forum_questions`, `forum_wait`, `forum_say`, `forum_section_write`,
  `forum_objection`, `forum_accept`; `forum_result` names each section's id, revision and author.
- **Other MCP clients** (where the operator allows them: `FORUM_MCP_OPEN=cimd` or `dcr`): besides Claude and Claude
  Code, clients such as ChatGPT, Cursor or VS Code connect with the same address, sign-in and consent. A client that
  registers itself is named so on the consent page; its runs count against one daily cap per person and the host it
  returns to. The daily cap has no highest value unless the operator sets `FORUM_MCP_MAX_CAP_USD`; without one the
  consent page and Settings, Connections say plainly that the person's number is the only limit.
- **Fixed:** after "Allow", a browser that came back to the consent page (its history, a second click) showed
  "Connection refused" although the connection had been made; it now says "Connected".
- **Connecting an AI client, step by step:** Settings, Connections has "How to connect a client" with FORUM's address
  and the Claude Code command to copy, the steps for Claude in the browser and the apps and for Claude Code, and what
  the consent asks (with this installation's highest daily cap). The help article "Connect an AI client" has the same
  steps and more messages under "When something does not work".

### 2026-12-03

- **AI clients over MCP** (where the operator switches it on: `FORUM_MCP=1` with `FORUM_MCP_SECRET`, only with the
  sign-in). Claude or Claude Code connects to `/api/mcp` and acts as the person who signs in, with that person's role
  in each room: it lists rooms, reads tasks, results and discussions, creates tasks, answers the tables' questions, and
  starts and stops runs. Runs through a client are paid by the person's own model access, up to a cap in dollars per
  day the person sets when connecting (at most `FORUM_MCP_MAX_CAP_USD`, default 20). Encrypted rooms are readable only
  while open. The connections are listed under Settings, Connections, where "Disconnect" ends one. Help: "Connect an
  AI client".
- **Fixed:** a section with two code blocks in a row lost both closing fences when it was saved. The checkers then
  objected to the unclosed blocks in every round, the writers' fixes were lost again, and such a plan never got its
  approvals however far the budget was raised. Sections keep their fences now. A section saved earlier stays broken
  until the models write it again: start a further run in the room.

### 2026-12-02

- **The room says what the models do.** While a run goes on, the status line says "Die KIs arbeiten" with the phase
  and the budget used so far (tokens, and dollars at list prices). The questions to you from both tables are listed
  under it; a click goes to the question, and after an answer the page comes back to the list while another one is
  open. The run never waits to be started again after answers.
- **A run that ran out of budget says so.** A run at both tables that ended without a document showed "start a run"
  as if none had run; it now says that the budget was used up and how to go on.
- **A run's budget is 1,000,000 tokens by default**, and the form says beside it what that costs at the models chosen
  (their list prices, as in the forecast),
  and that is also the most a member's run may ask for unless the operator sets `FORUM_RUN_BUDGET_TOKENS`
  (was 300,000).
- **GitHub on the settings.** Where the operator has set up a GitHub App (`FORUM_GITHUB_CLIENT_ID`,
  `FORUM_GITHUB_CLIENT_SECRET`, `FORUM_GITHUB_APP_SLUG` for the sources container; the tokens in the new volume
  `forum-github`), a signed-in person connects their GitHub account under **Settings → GitHub**, chooses on GitHub which
  repositories FORUM may read, sees them listed and disconnects again. In the task form, **More → Load my GitHub
  repositories** offers them as a task's source.
- **Results onto a GitHub branch.** In a room's **Plan** pane, **To GitHub** writes the document, the code files it
  holds (where a task asks for code, the models write each file whole in a block such as `` ```c file=src/ruler.c ``,
  written at that path from the repository's root) and, for an accepted version, the scripts it cites as one commit
  onto a branch `forum/<name>` of the person's repository, with their own connection; never the main branch, never
  forced, never under `.github/` or other CI, hook and credential paths. The commit needs a preview first and writes
  exactly what it showed: if the document, the repository or its branch changed since, FORUM asks for a new preview.
  The preview marks files that would be replaced; a public repository needs its own confirmation ("Publish publicly
  and commit"). A retry never makes a second commit. Operators: the GitHub App needs **Contents: Read and write**, and
  every installation approves the new permission on GitHub; until then a push is refused with that message. A push can
  start the repository's own CI (`on: push`).
- **A private GitHub repository as a source needs a tick.** Choosing a private repository for a task, the person ticks
  that they share it with all current and future members of the room; without it the task is not created. The form,
  the settings and the help say that the source is read through that person's connection: disconnecting stops the
  models reading it for everyone in the room until the same GitHub account connects again.
- **Connecting GitHub is bound tighter.** The connection uses PKCE and is bound to the FORUM session that began it; a
  temporary error at GitHub no longer ends a connection.
- **Settings → Persons** lists, for administrators, everyone who signed in here: name, first sign-in, newest session,
  rooms, own model access and GitHub account; no addresses or keys.

### 2026-12-01

**Security**

- **Section text can no longer run script in a reader's browser** (`aa45e13`).
  - *What could happen:* a picture whose description itself held a link came out of the page's Markdown renderer as an
    image with an attribute of its own, such as `onerror`. Anyone who could write in a room, or a model steered by a
    source, could have run script in the session of every person who opened the section, administrators included. No
    click was needed. A `javascript:` link could also get past the check of link targets, and sections showed pictures
    from any https host, which told that host who read the room. Reproduced with the renderer, not in a browser. Whether
    it was ever used has not been investigated.
  - *Affected:* every installation until this change.
  - *Now:* links and pictures are built from the raw text with every attribute escaped once. A link target with a
    control character or a blank is no link, and sections show no pictures from other hosts. The page also tells the
    browser not to show it inside another site's frame.
  - *Operators:* update the image and recreate `web`.
- **A role sees only its own settings** (`a185e25`).
  - *What could happen:* every container got the whole `.env`, with the model credentials, the OIDC client secret and the
    admin password. Code that had broken into one role, such as the sources process, which fetches from other hosts, could have read
    them.
  - *Affected:* the Docker setup, every installation until this change.
  - *Now:* each role gets only the forum's settings named in `x-forum-env` of `docker/docker-compose.yml`. The OIDC client
    secret and the admin password reach only `web`. The model container still gets the `.env`, because the provider
    keys have no fixed names, but without those two.
  - *Operators:* update `docker/docker-compose.yml` and recreate every role. A `FORUM_*` setting of your own that a role
    needs and that is missing from `x-forum-env` no longer reaches it: add it there.
- **On our server, the roles no longer share the host's network** (`2a6fe27`).
  - *What could happen:* `web`, `agents`, `model` and `sources` ran on big's host network. Code that had broken into one
    of them could have reached every service listening on that host's loopback, among them the sockets of other
    applications' Spaces, which take every connection as one of their own processes.
  - *Affected:* our installation on big, from 2026-11-27 until this change. The compose files for other setups never
    used the host network.
  - *Now:* the four roles run on the forum's own network, which rootless Docker keeps from the host's loopback. A small
    container `link` forwards the two ports they need there, over SSH with a key that may forward to these two only.
  - *Operators* who used `docker-compose.hostnet.yml`: it is gone. Use `docker-compose.big.yml` (`npm run docker:big:up`)
    and set `FORUM_LINK_TARGET` and `FORUM_LINK_KEYS` (see [Commands](#commands)).
- **Text from people and models can no longer hold up the web process** (`a185e25`).
  - *What could happen:* some text patterns took time that grew with the square or the cube of a run of blanks. One
    section edit with 64,000 blanks held the web process for every room for seconds, and loading a saved file back with
    a few thousand blanks held it for minutes. Votes and comparisons in models' answers had the same flaw in the agents
    process. Anyone signed in could have done this. Measured, not seen on a server.
  - *Now:* these patterns take linear time and give the same results.
  - *Operators:* update `web` and `agents`.
- **A full table of addresses no longer locks out new visitors** (`a185e25`). Once 4096 addresses were counted, every
  new address was refused. IPv6 addresses now count by their /64, and a full table forgets its older half.
  *Operators:* update `web`.
- **An oversized answer of a model is booked once** (`a185e25`). Before, an answer too large for the store was paid
  for, refused, and asked for again. *Operators:* update `model`.

**Changed**

- Adding a section after one was removed no longer fails: section ids are not reused (`a185e25`).
- Only a block's newest result and the table's newest acceptance are kept. After many runs, the export could show an
  older result (`a185e25`).

### 2026-11-30

**Security**

- **A locked room no longer holds up the others** (`c411958`).
  - *What could happen:* while a request from a locked encrypted room was waiting, scripts in all other rooms waited too,
    until that request ran out. The same wait was used for reading sources and for requests about files. Anyone who can
    have an encrypted room could have caused this, also by accident. It showed nobody any contents. Scripts were
    confirmed in a test. Whether it ever happened on a server has not been investigated.
  - *Affected:* installations with encrypted rooms, from `adcd2fc` (2026-11-29) until this change.
  - *Now:* such a request stays where it is for a process that has the room's key, and the others are answered.
  - *Operators:* update the image and recreate `sandbox` and `sources`.
- **Jobs in the sandbox are kept apart** (`99d2c6d`).
  - *What could happen:* all jobs in the `pdf` container ran as the same user. Code that had broken out of the PDF reader
    or the script VM could have read another job running at the same time, including a PDF from an encrypted room, or
    taken over the connection for later jobs. A test program running as that user confirmed this. Nobody tried to break
    out of the PDF reader or the VM itself. Whether the weakness was ever used has not been investigated.
  - *Affected:* installations with the `pdf` container, from `f14c2ae` (2026-11-27) until this change; scripts since
    `d0d791a` (2026-11-28).
  - *Now:* each job runs as a user of its own, without rights, with nowhere to write and a limit on its processes. When
    it ends, so does everything it started. The worker refuses to start if its container does not guarantee this.
  - *Operators:* update the image **and** `docker/docker-compose.yml`, then recreate `pdf` and `sandbox`. The container
    needs new settings (its user, capabilities, `tmpfs` and `sysctls`), so an updated image with the old compose file
    does not start. Existing volumes can stay. Check it with `npm run test:wall` (needs Docker, the image, and
    Node 22 and the installed packages on the host; `WALL_QUICK=1` goes without the packages).
- **No key grant is left after an encrypted room closes** (`ef76aa7`).
  - *What could happen:* if a grant was being renewed while the room was closing, it could be written afterwards. Server
    processes could then have used the room's key for up to two more minutes, plus the few seconds they keep it. The
    regular check could also close a room that had just been opened again. Tests reproduced both.
  - *Affected:* encrypted rooms, from `adcd2fc` (2026-11-29) until this change.
  - *Operators:* update and restart `web`. Members then have to unlock encrypted rooms again.
- **Data from a script's VM is limited while it is read** (`99d2c6d`). Before, code that had broken out of the VM could
  have filled the sandbox process's memory. *Operators:* update `sandbox`.
- **Results of saved scripts always stay comments** (`99d2c6d`). Before, a result with unusual line breaks could end up
  as code in the saved `.js` file, and would have run if someone ran that file. *Operators:* update `web`. *Everyone:*
  files saved before are not changed. Read them before you run them, or save them again.
- **Registration is open on our server.** Everyone brings their own API keys (see 2026-11-29). Read the
  [known risks](#known-risks) before you open registration on your own installation.
- **Storage is limited** for each person, and for the rooms of everyone who is not an administrator (`27dd72d`).

**Changed**

- Linking a room to FILES: the form links to FILES and says what is created there. On the consent page, people can create
  a missing project folder with their own rights. The page also warns when an agent would not reach a folder, because it
  may not read the whole workspace. It proposes that right unticked.
  *Operators:* update `spaces-files` as well as `web` and `sources`.
- The help explains how FORUM and FILES belong together: accounts, workspaces, the rights a room needs, and every step.
  Guides, page texts and the help of FILES say the same. Some had left out that an agent also needs the right to the
  whole workspace, or that signing in to FORUM is not an account in FILES.
  They also say that FORUM works without a workspace, and what is missing then.
- Checks in Python, which stay off (`FORUM_PYTHON=off`) until the operators turn them on. When it is on, the page
  lets you choose the programming language and says why Python cannot be used. Each run shows its language. Cited
  Python runs are saved as `scripts/<id>.py`, and the help explains Python in German and English.
  *Operators:* the `sandbox` service has new `FORUM_PYTHON*` variables and the new volume `forum-python`. Build the image
  before you recreate `sandbox`, or the volume gets the wrong owner.
- The `pdf` worker starts again after its container was stopped, restarted or recreated (`5f1a241`). Since `99d2c6d` it failed if
  its predecessor had left its socket in the volume, so PDFs could not be read and scripts could not run.
  *Operators:* update the image and recreate `pdf`. If it keeps restarting with `EADDRINUSE`, the update fixes it.
- If a model asks to run a script in a language other than JavaScript, the script is not run and the model is told why.
  Before, it ran as JavaScript and failed (`99d2c6d`).
- Looking up entries leaves no request records in the store, such as at sign-in or for the list of rooms (`e69d7bc`).
- Runs on a person's own keys have their own agents and places (`e98f1b7`).
- "Ask for consent" and "Invite people" look like the other buttons (`72df07e`).

### 2026-11-29

**Security**

- **Only administrators can use the installation's model access** (`8fb264e`). Before, every signed-in person's runs used
  the operator's access, within the daily limits. Everyone else uses their own API keys (`70ec324`), which are never
  stored in the Space. *Operators:* check who is listed in `FORUM_ADMINS`.
- **Encrypted rooms** (`e2d0f20`, `adcd2fc`, `c8725bc`): an owner can encrypt a room, also one that has contents. The
  known risks say what stays readable.

**Added**

- A guided path for new rooms, and a status line that shows the next step.
- The ways of working "Schnell" (fast) and "Gründlich" (thorough), a budget in dollars, a cost preview and a check of the
  models before a run.
- One button to take over a result, and the plan as a Markdown file.

### 2026-11-28

**Added**

- Scripts in the sandbox (`d0d791a`), web research (`96c375a`), saving to the workspace and loading back from it
  (`3fe622b`, `76489d0`).
- Workspace links that need no administrator (`60378f0`): people give their consent themselves in spaces-files.

### 2026-11-27

**Added**

- The FORUM page (`948e1a7`), workspaces from spaces-files (`62e6e7d`), pictures and PDFs (`f14c2ae`).
- Models and providers set up on the page. The model process keeps their credentials in a file of its own (`139fcda`).
- FORUM on our servers, with sign-in through Keycloak.

### 2026-11-26

**Security**

- **Sign-in through an OpenID provider** (`aa29494`), and **rooms that belong to people** (`7d68662`): only people with a
  role in a room can see it. *Operators:* both need `FORUM_LOGIN=oidc`. Without it, anyone who reaches the page can use
  any room.

### 2026-11-22 and 2026-11-23

The first version: at least three models write a plan together, at table A, at table B or at both. It has ballots, a
checker, read-only sources, remote repositories, export, help in German and English, and a Space server in Rust.
