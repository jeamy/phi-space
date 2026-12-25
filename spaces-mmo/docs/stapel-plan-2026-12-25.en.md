# Stacking like things: plan

25 December 2026 · Stage 1 is built; stages 2 and 3 are proposed.

## Why

Every thing is an entry of its own and carries its name, description, aliases, glyph and locks. Measured on big on
24 December 2026:

| Region | Item entries | Entries if identical things were stacked (about) |
| --- | --- | --- |
| west | 29,200 | 600 |
| nord | 24,100 | 440 |
| ost | 5,800 | 630 |
| sued | 690 | 150 |

Most of them lie in the chests of the settlers' huts. A chest has no limit and keeps none; a pack is limited by load.
A crossing to another region moves a pack thing by thing, and a greeting sends every one of them to the page.

Not chosen: a central store for packs and chests. A transaction holds within one space, so every craft, trade and
feeding would need two-step orders, and the number of entries would stay.

## Stage 1: the greeting (built)

A page that connects with `packs=1` gets the like things outside its room as one view with the other ids in `more`
(`shared/packs.ts`, `pack_objs` in `rust/mmo-web`), and takes them apart on arrival. Nothing in the space changes and a
page that does not ask gets what it got before. Later `obj` frames stay single.

## Stage 2: stacks in chests

**Entry.** A new type `Stack`: `{ location, key, ids, type, types, thing }`. `ids` are the `itemId`s of its things, at most
60 a stack; `thing` is the fields they share; `key` says what makes them equal. A thing keeps its id in a stack and out of
it. `Stack` is not an `Item`: code that does not know stacks sees fewer things, never twice the same.

**What stacks.** Things that are equal in every field but `itemId`. Single stay: things with their own state (`wear`,
`turns`, `turnsAtMs`, `kept`, `listing`), animals and guard animals, and holders of other things.

**Making stacks.** A sweep in the world worker gathers the things of chests and estates, off unless
`SPACES_MMO_STACKS=1`. Depositing stays as it is. The things are first held for reading (so they stay visible), then one
step swaps them for the stack; a lock per place keeps two gatherers apart.

**Using them.** One layer between the rules and the space knows stacks (`stacked` in `server/engine/stacks.ts`, `Space` in
`rust/mmo-engine`): a template that names a place also finds the things of its stacks. Nothing is taken straight off a
stack: the stack is first made single things again, in a step of its own, and the thing is taken like any other. The web
processes translate stacks in the change stream to the same views as before (`StackViews`).

**State (25 December 2026).** Built in TypeScript and Rust, not deployed. The suite passes with stacking on and off but
for failures that also happen without it (the arena with the Rust processes) or only under load. The engine walks
against the frozen engine have not been run. Before switching it on: a backup, then `SPACES_MMO_STACKS=1` for the world
workers.

**Rollback.** `scripts/unstack.ts <space address>` turns every stack back into `Item`s; turn the sweep off first.

**Acceptance.** The same commands give the same answers with and without stacks; the number of things per kind and
location is the same before and after a sweep, after an interrupted sweep and after the rollback; a backup is taken
before the sweep is turned on in production.

## Stage 3: stacks in packs

The same entry with a figure as `location`. It shortens the crossing to another region, and it touches every rule that
reads or changes a pack (crafting, trading, gifts, building, feeding, fishing). Decide after stage 2 has run.
