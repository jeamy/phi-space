// The two ways of working the start form offers (docs/forum-bedienung-plan-2026-11-29.en.md, 4.3): "Schnell" is
// table B alone, all write and review each other, two rounds; "Gründlich" is both tables, then the blind comparison and
// the joint final round, in the room's rounds or two. Anything else (table A, other rounds, a vote) is the room's or the
// person's own setting, made in "Erweitert". Pure: tests/presets.test.ts.
export type Preset = "quick" | "thorough";
export type Way = "both" | "parallel" | "turns";

/** The page's way when neither the room nor the person named one. */
export const DEFAULT_PRESET: Preset = "thorough";
export const PRESET_ROUNDS = 2;

/** What a way of working sends to the start: its way and its rounds (Gründlich keeps the room's rounds). */
export function presetParams(p: Preset, roomRounds?: number): { way: Way; rounds: number } {
	return p === "quick" ? { way: "parallel", rounds: PRESET_ROUNDS } : { way: "both", rounds: roomRounds ?? PRESET_ROUNDS };
}

/** The way of working a setting is, or "own" when it is neither (table A, table B with other rounds, a vote). */
export function presetOf(way: string | undefined, rounds: number | undefined, vote = false): Preset | "own" {
	if (vote) return "own";
	if (way === undefined || way === "") return rounds === undefined || rounds === PRESET_ROUNDS ? DEFAULT_PRESET : "own";
	if (way === "parallel") return rounds === undefined || rounds === PRESET_ROUNDS ? "quick" : "own";
	if (way === "both") return "thorough";
	return "own";
}
