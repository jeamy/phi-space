# A chat panel in FORUM and FILES (plan, 2026-12-04)

Asked by the person (2026-12-04): a chat window in FORUM and in FILES, folding in from the left, to talk directly
with an AI; when several are available, a dropdown at the bottom of the chat picks one. The AI should be able to do
there what a connected MCP client can: see the state of rooms, answer the tables' questions, take part.

## 0. What "the connected AI" can and cannot mean

A client connected over MCP (Claude on the web, ChatGPT, Claude Code) calls FORUM; FORUM cannot open a conversation
into that client or speak through it. The chat panel therefore talks to models through the **person's own model
access** (Settings → My model access, docs/forum-byo-keys-plan-2026-11-29.en.md): the dropdown lists the models the
person chose there (`modelsFor(space, client)`), for example Claude Sonnet, GPT or Gemini. Without a chosen model the
panel says so and links to My model access. The connected MCP clients stay as they are.

Decision of the person (2026-12-04): FILES uses FORUM's model access (way (a)); FILES keeps no keys of its own. Way
(b), keys stored in FILES as well, would mean a second model process, call queues, provider logins, per-minute and
per-day limits, spend booking and key files in FILES, all duplicated; for the person it would look the same.

## 1. Constraints from what exists

1. **No provider tool calling.** Model calls are text only (`TextCall`); reading in sources already works in steps with
   a fixed form in the answer (`parseReads`, `ReadStep`, calls.ts). The chat does the same: a new `CallKind` `chat`,
   a fixed-form tool request in the answer, the tool runs, the next step sees its result. The fixed form is shared with
   the reading loop where it can be.
2. **Credentials stay in the model process.** A chat call carries references only (session, chat, step); the model
   process builds the prompt from the chat's entries. New entry types `ChatTurn` (a person's message, a model's answer,
   a tool request and its result), capped in size and number per chat, with a lease (a chat is kept for 7 days after
   its last turn), counted by `storage.ts` with the person's rooms (`storedBy`; an administrator's are not admitted).
3. **Payment as everywhere.** `payerOf`/`callType`: a person's chat is an `OwnCall` on their own access, within
   `FORUM_OWN_PER_MIN`/`FORUM_OWN_PER_DAY`; an administrator's goes on the operator's access. Every call is a `Spend`.
4. **One tool table.** The `forum_*` tools move from `server/mcp.ts` into a module of their own, used by MCP and by the
   chat. `Ctx` gets the author: over MCP "`<person> via <client>`", in the chat "`<person> via <model>`", within the 40
   characters of every author.
5. **Bounded.** At most 8 tool steps per message of the person, then the model must answer; at most one chat in
   progress per person.
6. **Runs need a click.** `forum_run_start` from the chat does not start the run: the panel shows the proposed run
   (room, task, models, budget) with "Start" and "Discard". Room text is written by people and models and reaches the
   chat model as data; a run spends money, so the person decides. All other tools act directly, with the person's role.
7. **Encrypted rooms.** In this first version the chat does not read encrypted rooms: their tools answer "locked, use
   the page". Chat turns are not sealed, so no content of a sealed room may land in them.
8. **Where the loop runs.** The web process holds the hub and the tool table (as for MCP) and runs the loop: it writes
   the call, waits for its `LlmResult`, runs the tool, writes the next call. It never loads models. A web process that
   restarts mid-chat leaves the last turn as "interrupted"; the person sends again.

## 2. Phase 1: FORUM

Built 2026-12-04: `server/forum-tools.ts` (the table out of mcp.ts), `server/chat-prompt.ts`, `server/chat.ts`,
`client/forum/ChatPanel.tsx`, the help article `help.topic.chat`, `tests/chat.test.ts`. Admins choose between their own
models and the installation's in the same list (the person's word, 2026-12-04).

- `server/forum-tools.ts`: the tool table out of mcp.ts (no change of behaviour; the MCP tests stay as they are).
- `server/chat.ts`: `ChatTurn` entries, the step loop, the fixed form, the limits; call kind `chat` in calls.ts and the
  model process; routes `/api/chat` (list of chats, a chat's turns, send, stop, confirm or discard a proposed run).
- The page: `client/forum/ChatPanel.tsx`, a panel on the left that folds in and out (remembered per browser), the
  messages, the tool steps folded under each answer, the dropdown of models at the bottom beside the input; every
  control a wrapper of `controls.tsx` with label and tip.
- Help article "Chat with a model" (DE/EN), tips, README changelog.
- Tests with the fake models: a turn through one tool call, a section written against a stale revision, the step cap, a
  viewer's chat that only reads, a run that waits for its click, a locked room, a person without a chosen model.

## 3. Phase 2: FILES

The same panel in FILES' page (`web/`), the model calls through FORUM. Two shapes, decided after phase 1:

- **Shape 1: FORUM as a client of FILES' MCP.** The person connects FORUM's chat to FILES once, through FILES' own consent
  page (workspaces, viewer or editor, revocable under /connections); FORUM keeps the tokens per person. The FILES
  panel is a page of FORUM's chat engine with the `files_*` tools added, shown inside FILES (FILES' header opens it).
  Nothing new to trust in FILES: it already checks every MCP call.
- **Shape 2: a channel from FILES to FORUM.** FILES' server asks FORUM for model calls on behalf of the signed-in person.
  FORUM would have to trust FILES to name the person (both derive ids from the same provider, but FILES' actor ids are
  not FORUM's `userIdOf`): FILES could then spend anybody's model access. Not preferred.

Recommended: shape 1.

## 4. Not in this plan

Talking into an MCP client's own conversation; keys in FILES; sealed chat turns for encrypted rooms (later, with the
room's key); streaming of a model's answer token by token (the answer appears when it is complete).
