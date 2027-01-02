// What one sits or lies on in the open (the command `setzen`, server/engine/commands/seats.ts; the pose on the 3D map, client/figure3d.ts). A figure
// on one stands, for the engine, on the first cell of its building; any step takes it off again.
export type Pose = "sit" | "lie";
export const SEATS: Readonly<Record<string, { pose: Pose; /** what one does: "<name> …" */ does: string; /** the entry of the menu */ act: string; /** the words that name it, the first in the menu's line */ words: string[] }>> = {
	strandliege: { pose: "lie", does: "legt sich auf die Strandliege und schaut in den Himmel.", act: "Auf die Liege legen", words: ["liege", "lounger"] },
	gartensessel: { pose: "sit", does: "macht es sich im Gartensessel bequem.", act: "In den Sessel setzen", words: ["sessel", "stuhl", "chair"] },
};
/** How far a seat turned by `turn` quarters clockwise (seen from above) is turned on the 3D map, in radians. */
export const turned = (turn = 0): number => -turn * (Math.PI / 2);
/** The seat the figure at `p` is on: its pose, the middle of the seat and how it is turned. */
export function seatAt(p: { x: number; y: number }, objs: Iterable<{ kind: string; plan?: string; x: number; y: number; w?: number; h?: number; turn?: number }>): { pose: Pose; x: number; y: number; turn: number } | null {
	for (const o of objs) {
		const s = o.kind === "building" ? SEATS[o.plan ?? ""] : undefined, w = o.w ?? 1, h = o.h ?? 1;
		if (s && p.x >= o.x && p.y >= o.y && p.x < o.x + w && p.y < o.y + h) return { pose: s.pose, x: o.x + (w - 1) / 2, y: o.y + (h - 1) / 2, turn: o.turn ?? 0 };
	}
	return null;
}
