# spaces-files and FORUM: a Zanzibar-style filesystem on phi-spaces (2026-11-29)

How do people and AI agents work on the same files without an agent ever seeing more than it should? spaces-files
answers with a filesystem after the pattern of Google's Zanzibar, built on phi-spaces. FORUM, where several AI models
plan one document together, is its first application. This page sums up both, with one planning room as the example,
and what else phi-spaces carries. Sources: the plan
[zanzibar-agent-filesystem-plan.en.md](zanzibar-agent-filesystem-plan.en.md), `spaces-files/README.md`, the help
articles on FORUM and spaces-files ("Who can read what").

![The planning room "sternhimmel" in FORUM, scrolled from top to bottom: the files of the copy on the left, the table with the three models, the run and the discussion in the middle, the plan of table B with its phases on the right.](img/forum-sternhimmel-scroll.gif)

*FORUM, room `sternhimmel`, recorded 2026-11-29: three models planned a sky-map web app in two rounds, 12 sections,
version 44 accepted.*

## Zanzibar in brief

Zanzibar (Google, 2019) describes rights as relations: "Lea is editor on /dispatch", "every member of group North is
viewer". Instead of roles per account there are tuples of object, relation and subject, and every check derives the
right from that graph. Its central demand is that a revocation be respected by every later check (the "new enemy
problem").

## What spaces-files takes from it

- **Relations:** owner, editor and viewer on workspaces, directories and files.
- **Groups,** nested too, with a bounded depth; a cycle is refused.
- **Inheritance:** a right on a directory holds for everything below it, up to the workspace root.
- **Union:** the effective right is the union of all paths (direct, through a group, inherited); revoking a tuple
  removes that source only.
- **Every access checked afresh.** A revocation holds at once: take Lea out of the group, and her next save from the
  open editor fails.
- **Agents are identities of their own,** not an appendage of a person's account. An agent gets exactly the grants
  someone gives it.
- **Invisible without a right:** a workspace without a viewer right does not exist for that actor; every path in it
  answers like one that does not exist.
- **Safeguards:** every workspace keeps at least one owner, every tenant one admin. A tenant admin manages actors and
  groups but gets no right to files by it. Tenants do not see each other.

## Why on phi-spaces

For consistency across many data centres Zanzibar needs snapshot tokens ("zookies"). spaces-files has one authority per
tenant: rights, directories and metadata live in one private Space and change in one transaction, so the order of
grants, revocations and writes is unambiguous. Several authorities for one tenant are not intended.

The Space brings the rest:

- atomic commits and a clean restart after a crash,
- signed operation IDs with receipts, so a retry never runs twice,
- an audit of every operation,
- replication of the store, the deployment state and the blobs to a standby, with fencing and promotion,
- a Space process ported to Rust (`files-space`).

Contents lie beside the Space as blobs sealed with AES-256-GCM, bound to tenant, file and version: a blob copied
elsewhere fails authentication. The service holds the key; this is not end-to-end encryption. Names, paths and rights
lie unencrypted in the tenant's Space, which only the service sees.

## FORUM on spaces-files

In FORUM several AI models plan one document together, at one table, in rounds, with objections and votes. Every room
is an agent in spaces-files. A person who owns the folders grants it, by their own consent and without an administrator,
the material to read and the project folder to edit. If a folder is inside a workspace, the agent also needs read on the
whole workspace, and may then read everything in it except restricted folders. FORUM works only with the two folders
entered in the room, but the room's owner can change them. For one project alone, use a separate workspace. The room reads a copy of the material and saves its result to the project
folder, against the version saved there last. The forum's sources process reaches spaces-files as an agent host of its
own over TLS; people sign in to both through the same OpenID provider. On request a room is encrypted as well, and then
only its members hold the key.

## The example: the room sternhimmel

The task: "an app that shows the starry sky for a time and place; the photo in the material shows the view from the
location". Material: a phone photo (it shows no starry sky, the room's note says so) and `asciisky.jpg` as the style.
Models: Claude Sonnet 5.5 (M1), Gemini 4 Carbon (M2) and GPT 6.2 Sol (M3) over OpenRouter and OpenAI; Mistral Large took
part in an earlier run.

**Both tables.** Table A (the models take turns) ended at version 8, unchecked. Table B (all write at once and review
each other) wrote 12 sections in 2 rounds; version 44 passed its checks and was accepted by the owner, then saved to
the project folder as `document-2.md`.

![The plan pane side by side: table A at version 8, table B at version 44 (checks passed, accepted). On the left the files of the copy, in the middle the table with M1, M2 and M3 and the last run: table B, round 2 of 2, 12 of 12 sections, $1.07, 385,691 of 420,000 tokens.](img/forum-sternhimmel-tables.jpg)

**Newest against an earlier version.** "compare with" sets any version of the table against the shown one, section by
section, removed lines red, added green. Against version 7 the first section is rewritten (−22 +20 lines): the photo
as a reference gave way to the owner's decisions (browser PWA, place chosen freely, no photo in the app, UTC). Against
version 34 the first sections are unchanged, and phase 1 is rewritten (−57 +53 lines).

![Table B, newest (44) compared with version 7: "Ziel, Annahmen und Abgrenzung" with the earlier assumptions in red and the owner's settled points in green.](img/forum-sternhimmel-compare-7.jpg)

![Table B, newest (44) compared with version 34: the first two sections unchanged, phase 1 rewritten with 57 lines removed and 53 added.](img/forum-sternhimmel-compare-34.jpg)

**Cost.** The room's model calls over both days (2026-11-28 and 29), both tables, the checks and the descriptions of
the pictures: **$4.82** at list prices, 147 calls, 1,723,397 tokens (by kind: revise $2.44, draft $1.11, review $1.03,
the rest $0.25; by model: Claude $2.34, Gemini $1.44, GPT $1.03, Mistral $0.01). The last run alone, table B with two
rounds: $1.07. Read from the room's Spend entries in FORUM's Space on 2026-11-29.

**The result.** The accepted plan, unchanged, is `docs/plan.md` of the repository forumsky; its five phases are five
commits, each with the checks the plan names (`npm run build && npm test`, from phase 3 on also the browser tests).
The app is a static PWA: place and time typed in, or the device location on a click; offline after the first start.

![forumsky: the sky over Vienna (48.2082° N, 16.3738° E) at 2026-11-29T21:52Z, 4406 of 8870 stars above the horizon, green on almost black in monospace, the horizon from N over O, S and W back to N, altitude lines at +15 to +75.](img/forumsky-2026-11-29.jpg)

## What else phi-spaces carries

phi-spaces does more than file rights. The same model (entries, write and take under transactions, claims that
expire, mailboxes) also carries:

- an MMORPG, spaces-mmo, in four regions,
- a codemode chat with agents,
- an agent swarm on the help site,
- a multiplayer chat.

Beside them: federation across hosts with key proof, primary/sync replication with fencing, agents on the phone, and a
public dashboard, spaces-stats.eibrain.org, that shows figures only, never contents.

The pattern behind all of them: a Space as a shared, transactional store, around which every role is a process of its
own. Rights, work and state sit in one place, and so they can be checked.

## Links

- [spaces.eibrain.org](https://spaces.eibrain.org): the help site of phi-spaces, in German and English. It has the
  technical reference (the Space model, the API, workflows and examples), an introduction to each of the seven apps
  (FORUM first, then spaces-mmo, spaces-files and the rest, with who can read what), the Space-Chat stages from one
  process to a federated cluster, the agent swarm's live feed and a multiplayer Space-Chat to try.
- [codeforum.eibrain.org](https://codeforum.eibrain.org): FORUM (sign-in required).
- [spaces-stats.eibrain.org](https://spaces-stats.eibrain.org): the live dashboard, figures of every app's Spaces.

## Thanks

Thanks to Mario Zechner (mariozechner.at on Bluesky) for pointing to the post that started this:
[Why we built a Zanzibar agent filesystem](https://www.zontally.com/blogs/technical/why-we-built-a-zanzibar-agent-filesystem)
(Zontally).
