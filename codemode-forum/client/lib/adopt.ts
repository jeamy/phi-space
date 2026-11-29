// What "Ergebnis übernehmen" takes (docs/forum-bedienung-plan-2026-11-29.en.md, 4.4): the block's result when it has
// one (after both tables an older version of the base, when the final round did not agree), else the newest version
// of the task's table. Pure: the page and the tests use it.
import type { Block } from "./forum-types.ts";

export type AdoptTarget = { table: "A" | "B"; version: number; endsRun: boolean };

export function adoptTarget(block: Pick<Block, "result" | "table" | "heads" | "blockId">, run: { blockId: string; active?: boolean } | null): AdoptTarget | null {
	const endsRun = !!run?.active && run.blockId === block.blockId;
	if (block.result && !endsRun) return { table: block.result.table, version: block.result.version, endsRun };
	const version = block.heads[block.table] ?? 0;
	return version > 0 ? { table: block.table, version, endsRun } : null;
}

/** The file name of the download: the document's name and the version. */
export const adoptFile = (block: Pick<Block, "name">, version: number): string => `${(block.name ?? "plan").replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "plan"}-v${version}.md`;
