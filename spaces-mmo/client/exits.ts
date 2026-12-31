// Leaving a place on purpose only: an exit is the marked patch at the rim of a room. A figure goes through it when it heads out over
// that rim, or when the exit itself was tapped; whoever walks along the rim, or to something behind it, stays in the place.
import { inArea, type Area } from "../shared/grid.ts";

type Cell = { x: number; y: number };
/** Whether the direction (`ux`, `uy`) leads out of a room of `w`×`h` over the rim the exit lies on (one inside, a door: any way). */
export function headsOut(exit: Area, ux: number, uy: number, w: number, h: number): boolean {
	const gaps = [[-1, 0, exit.x], [1, 0, w - exit.x - (exit.w ?? 1)], [0, -1, exit.y], [0, 1, h - exit.y - (exit.h ?? 1)]] as const, near = Math.min(...gaps.map((g) => g[2]));
	return near > 1 || gaps.some(([x, y, gap]) => gap === near && x === ux && y === uy);
}
/** The exit a step onto `to` would go through though it neither heads out nor was meant (`goal`: the tapped cell); none: null. */
export function strayExit<E extends Area>(exits: readonly E[], to: Cell, ux: number, uy: number, w: number, h: number, goal?: Cell): E | null {
	const e = exits.find((x) => inArea(x, to));
	return e && !(goal && inArea(e, goal)) && !headsOut(e, ux, uy, w, h) ? e : null;
}
/** The exits a walk goes round: all but the tapped one. */
export const closedExits = <E extends Area>(exits: readonly E[], goal?: Cell): E[] => exits.filter((e) => !(goal && inArea(e, goal)));
/** A ferry goes to another island: its exit is named after it, the ways on an island after where they lead (north, up …). */
export const isFerry = (name: string): boolean => !/^(?:nord|süd|ost|west|hoch|runter|raus|hinaus|tür|drinnen)/i.test(name);
