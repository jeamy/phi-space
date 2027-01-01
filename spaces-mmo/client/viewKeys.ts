// The keys of the map's view: + and − zoom, 0 puts it back, and with Alt the arrows move the camera (left and right turn, up
// and down tilt) as they move the figure without it. The maps listen before the page does (App.tsx takes the arrows for walking
// and a typed letter for the command line): what is a key of the view goes no further, so Alt+← does not leave the page either.
export type ViewKey = "in" | "out" | "left" | "right" | "up" | "down" | "reset";
type Press = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">;

/** The view's key pressed, or null. `turns`: the view can be turned and tilted (3D). Ctrl and Cmd stay the browser's (its own zoom). */
export function viewKey(e: Press, turns: boolean): ViewKey | null {
	if (e.ctrlKey || e.metaKey) return null;
	if (e.altKey) return turns ? ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as Record<string, ViewKey>)[e.key] ?? null : null;
	return ({ "+": "in", "-": "out", "−": "out", "0": "reset" } as Record<string, ViewKey>)[e.key] ?? null;
}

/** What the held keys do in `dt` seconds: a factor for the zoom, radians to turn, degrees to tilt. */
export function viewMotion(held: ReadonlySet<ViewKey>, dt: number): { zoom: number; turn: number; tilt: number } {
	const way = (plus: ViewKey, minus: ViewKey) => Number(held.has(plus)) - Number(held.has(minus));
	return { zoom: Math.exp(way("in", "out") * 1.5 * dt), turn: way("right", "left") * 1.5 * dt, tilt: way("up", "down") * 30 * dt };
}
/** A tap of a key does as much as holding it so long (seconds). */
export const TAP = 0.12;

/** Whether a key belongs to what is written or to a window over the map. */
const elsewhere = (e: KeyboardEvent) => {
	const at = e.target as HTMLElement | null;
	return !!document.body.dataset.covered || !!at?.closest?.("input, textarea, select, [role=dialog], .help");
};
/** Listens for the keys of the view until the function returned is called. `press`: a key goes down (`repeat`: held), `release`: none is held any more. */
export function listenViewKeys(turns: boolean, press: (k: ViewKey, held: ReadonlySet<ViewKey>, repeat: boolean) => void, release: () => void): () => void {
	const held = new Map<string, ViewKey>(), keys = new Set<ViewKey>();
	const sync = () => { keys.clear(); for (const k of held.values()) keys.add(k); if (!keys.size) release(); };
	const down = (e: KeyboardEvent) => {
		const k = elsewhere(e) ? null : viewKey(e, turns);
		if (!k) return;
		e.preventDefault(); e.stopPropagation();
		const repeat = held.has(e.code || e.key);
		held.set(e.code || e.key, k); keys.add(k);
		press(k, keys, repeat);
	};
	const up = (e: KeyboardEvent) => {
		let any = held.delete(e.code || e.key);
		// Alt let go first: the arrows still held no longer move the camera
		if (e.key === "Alt") for (const [code, k] of held) if (k !== "in" && k !== "out" && k !== "reset") any = held.delete(code);
		if (any) sync();
	};
	const off = () => { if (held.size) { held.clear(); sync(); } };
	window.addEventListener("keydown", down, true); window.addEventListener("keyup", up, true); window.addEventListener("blur", off);
	return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up, true); window.removeEventListener("blur", off); off(); };
}
