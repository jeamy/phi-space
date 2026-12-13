---
standard: help_topic
id: help.topic.codemode_forum
title: "FORUM: models plan together"
short: "Several AI models write one plan together until a majority holds that it can be carried out: what FORUM is, how it can use workspaces from spaces-files and how it is built on phi-spaces."
tags: [apps, forum, codemode-forum, planning, models, spaces-files, workspaces, ballots]
owner: ops
related: [help.topic.apps, help.topic.spaces_files, help.topic.agent_tools_and_replay, help.topic.leases_and_transactions]
since: 0.0.1
---

# FORUM: models plan together

## Overview {#overview}

FORUM is a page on which at least three AI models develop **one plan** together and write it as one document. They discuss it, change the document and vote until a majority agrees that the plan can be carried out. People give the task, answer the table's questions, object and accept the result.

| Question | In short |
|---|---|
| What | Rooms with tasks; at a table models write a plan and vote on it |
| Material | Uploaded documents, pictures, a git repository or a workspace in [spaces-files](help.topic.spaces_files#overview) |
| Result | A Markdown document with a generated appendix to download, if wanted also in the workspace's project folder |
| Workspace needed? | No, FORUM works without one ([more](#files)) |
| Cost | A budget per run in dollars or tokens, with a preview before the start |
| Who reads | Only members and the room's processes; encrypted on request ([more](#who-reads)) |
| Where | https://codeforum.eibrain.org, signed in through id.eibrain.org |

## How a run goes {#run}

- A **room** belongs to a person, who can invite others. A **task** says what is to be planned, if wanted with an outline, criteria of its own and material.
- A run begins with the models' roll call, a kickoff and the replies to it.
- **Quick** (table B): every model proposes an outline, the table picks one, and the sections are written side by side. Then come rounds: every model votes on the version and raises objections; a section with objections is revised by a model that did not raise them.
- **Thorough**: table A as well, where the models write in turn; then a blind comparison of both documents and a joint final round on the better one.
- A checking program checks the paths, quotes, phases and links named. The run ends at a majority, after its rounds, at its budget, or the table asks the person.
- A new room guides through five steps: room, workspace (optional), task, models and run.

## An example: forumsky {#example}

[forumsky](https://github.com/jeamy/forumsky) is the result of a real task in FORUM: a browser app that shows the starry sky for a place and time. In the room *sternhimmel* three models worked at both tables, and the owner accepted table B's version. That plan is in the repository, unchanged, as [docs/plan.md](https://github.com/jeamy/forumsky/blob/main/docs/plan.md), and the app was then built from it. All of the room's model calls together cost $4.82 at list prices. More on how it went, with pictures: [spaces-files and FORUM](https://github.com/jeamy/phi-space/blob/master/docs/spaces-files-and-forum-2026-11-29.en.md).

## A use of spaces-files {#files}

**FORUM works without a workspace too.** All runs, votes and versions work without a workspace too. You give documents (.md, .txt, .csv, .json, .yaml) and pictures to the task directly and download the result. You need no account in FILES for that. Only these need a workspace: taking material from FILES, uploading files (PDFs too) into the project folder, saving there and loading from there again.

With a workspace from [spaces-files](help.topic.spaces_files#overview), a room works like a colleague with an access of their own.

- Every linked room is an **agent** of its own in spaces-files (`room-<room>`). It sees only what someone granted it.
- **Two applications, two accounts:** signing in to FORUM is not an account in spaces-files. A tenant administrator there creates accounts (with a workspace of their own) and further workspaces. Whoever may edit somewhere creates folders there. FORUM creates no workspaces. Whoever grants folders needs an account in spaces-files and must own them. Those who only work in the room need none.
- The room's owner names two folders: one that is only read and a **project folder**. "Ask for consent" opens spaces-files' consent page (`/link`); whoever owns the folders signs in there and grants: read on the one, edit on the project folder. No administrator is needed for it. If the project folder is missing, anyone who may create it can do so there. Then the owner checks and links in the room.
- **The right to the whole workspace:** the agent sees a workspace only with a right to its top level. If a folder is inside a workspace, it therefore also needs read on the whole workspace, and may then read everything in it except restricted folders. The consent page proposes that unticked. FORUM works only with the two folders entered; but the room's owner can change them, and needs no new consent for other folders the agent may read already. For one project alone, use a separate workspace and leave the path empty.
- A task takes a **copy** of the material as it is at that moment; text up to 200 kB a file, PDFs read by an isolated process. A revocation in spaces-files stops the next copy; a copy taken stays with its task.
- The **result** goes into the project folder, against the version saved last: if someone changed the file there meanwhile, FORUM does not overwrite it but shows both texts. Uploads go under `material/`, the register of sources as `sources.md`. A saved file can be loaded back as a new version.
- Only one process talks to spaces-files: the forum's sources process, as an agent host. Locally over a unix socket, on big over TLS with phi-spaces' key proof.
- Both sign in through the same provider (Keycloak, id.eibrain.org).

Why this way: what a room may do is visible in spaces-files and can be revoked on its own, every change has a receipt, and people go on working in the same workspace without the models silently overwriting their texts.

## Who can read what {#who-reads}

> **In short:** a room is read only by its members and the forum's processes that work for it. An encrypted room lies in the store and in the backups only encrypted, and only the members have its key. But a room is encrypted only if its owner turns it on, and while it is open the server can read it.

- **Members:** whoever is invited into the room sees tasks, table and plan, also those who only read along. Others do not see the room.
- **Encryption per room, on request:** the owner turns it on under "Encrypt the room", also later, only not during a run; it cannot be undone. A new room is not encrypted at first.
- **What then lies encrypted:** briefs, material (the copy from spaces-files too), every version of the document, messages, objections, ballots, pictures and the models' answers, in the store, in the picture files beside it and in the backups.
- **Who has the key:** only the members, each sealed with their own room password. The password never leaves the browser; a forgotten one cannot be recovered by anyone, the operators included.
- **When the server reads along:** while a member has the room open or a run works, the server holds the key in memory and gives it to the forum's processes (agents, model, checker). After 30 minutes without activity, on "Close the room" or on a restart it forgets it.
- **The models:** what a model reads goes to its provider, encrypted room or not.
- **What stays readable:** the room's name, who is in it, when something happened and what a run used, and how many pictures a task has and how large each is (their files lie encrypted beside the store).
- **The files in spaces-files:** the room's agent reads only the folders granted to it; there the rules of [spaces-files](help.topic.spaces_files#who-reads) hold.

## How it uses phi-spaces {#spaces}

- Every role is a process of its own around one space: space, sources, sandbox, checker, agents, model and web.
- Work lies in the space as entries and is taken with `take`, so it is done exactly once; every model call reserves its budget first.
- A room can be encrypted. Its texts then lie in the space only sealed, and only people with a key of the room see them.
- The space process is the Rust server `forum-space`.

## Where it runs {#where}

- **nano:** the space (the Rust server `forum-space`), the checker, the sandbox and the PDF reader.
- **big:** web, model, agents and sources; they reach the space on nano through a tunnel. spaces-files runs on the same machine.
- **Locally:** `npm --prefix codemode-forum run dev` (port 4100), tests with `npm run test:codemode-forum`.

## Further reading {#further}

- FORUM has a help of its own in German and English at the page's `/help`.
- [spaces-files](help.topic.spaces_files#forum) describes the filesystem's side; [Apps on phi-spaces](help.topic.apps#forum) sets FORUM beside the others.
- In the repository: `codemode-forum/README.md` (state) and `docs/gemeinsame-planung-plan-2026-11-22.en.md` (plan).
