// What a player is told when it comes into the game: its buildings that fall soon. The list is the tasks' (server/todos.ts tells of a
// building five days before its term ends); here is only when it is shown: once a day, and again when another building
// joins the list, so nobody finds a ruin without having been told. Pure, so it is tested without a browser.
import type { Todo } from "../shared/frames.ts";

export const DECAY = ":verfall";
/** The buildings that fall soon, the most urgent first, each as a short sentence. */
export const fallingSoon = (todos: readonly Todo[]): Array<{ id: string; text: string; urgent: boolean }> =>
	todos.filter((t) => t.id.endsWith(DECAY)).map((t) => ({ id: t.id, text: `${t.text.split(": ausbessern")[0]}.`, urgent: t.rank === 0 }));
/** What is noted when the player has read the list: the day, and which were on it (`!`: on their last day). */
export const noted = (falling: ReturnType<typeof fallingSoon>, day: string): string => JSON.stringify([day, ...falling.map((f) => (f.urgent ? `${f.id}!` : f.id))]);
/** Whether the list is to be shown: nothing noted today, or a building came onto it or into its last day since. */
export function toTell(falling: ReturnType<typeof fallingSoon>, seen: string | null, day: string): boolean {
	if (!falling.length) return false;
	let read: unknown = null;
	try { read = JSON.parse(seen ?? "null"); } catch { /* something else was stored */ }
	if (!Array.isArray(read) || read[0] !== day) return true;
	return falling.some((f) => !(read as unknown[]).includes(f.urgent ? `${f.id}!` : f.id));
}
