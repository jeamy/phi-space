// An NPC does not rest in a doorway: whoever came through an exit, or walked to one, takes a few steps into the room before it pauses,
// so the patches one leaves a place by stay free for those who want through (npc-host.ts calls it before a round's pause).
import { randomInt } from "node:crypto";
import { distToArea, type Area } from "../../shared/grid.ts";
import { PASSAGE } from "../../shared/rules.ts";
import { fieldsOf, type CharacterFields } from "../model.ts";
import { peek } from "../space.ts";
import type { Npc } from "./scripts.ts";

type Cell = { x: number; y: number };
/** How near an exit nobody rests: twice as far as the way through it. */
const doorway = () => 2 * PASSAGE;
export const inDoorway = (exits: readonly Area[], at: Cell): boolean => exits.some((e) => distToArea(at, e) <= doorway());
/** The cells of grass or sand clear of every doorway that lie nearest to `me` (within a few steps more than a doorway is wide). */
export function asideCells(ground: readonly string[], exits: readonly Area[], me: Cell): Cell[] {
	const out: Cell[] = [], far = 2 * doorway() + 2, h = ground.length, w = ground[0]?.length ?? 0;
	for (let y = Math.max(1, me.y - far); y <= Math.min(h - 2, me.y + far); y++) for (let x = Math.max(1, me.x - far); x <= Math.min(w - 2, me.x + far); x++)
		if (",.".includes(ground[y]![x]!) && !inDoorway(exits, { x, y })) out.push({ x, y });
	return out;
}
/** Steps aside when the NPC stands in a doorway; true when it stands clear (nothing to do any more until it moves again). */
export async function stepAside(n: Npc): Promise<boolean> {
	const e = await peek(n.space, { type: "Character", fields: { charId: n.charId } }), me = e ? fieldsOf<CharacterFields>(e) : null;
	if (!me || me.aboard) return true;
	const exits = n.world.exits.filter((x) => x.room === me.room);
	if (!inDoorway(exits, me)) return true;
	const cells = asideCells(n.world.rooms.find((r) => r.roomId === me.room)?.ground ?? [], exits, me);
	if (!cells.length) return true;
	const to = cells[randomInt(0, cells.length)]!;
	await n.act(`move ${to.x} ${to.y}`);
	return false; // something may stand there: looked at again before the next pause
}
