// How long a figure's pack takes to another region (server/engine/transfer.ts moveThings), on two space servers in files
// that already hold many entries, and where the time goes.
//   SPACES_MMO_SPACE_SERVER=rust/target/release/mmo-space node --experimental-strip-types --no-warnings tests/perf/move-pack.ts [filler] [packs...]
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FOREVER, type SpaceLike } from "phi-spaces";
import { connectSpace } from "../../server/space.ts";
import { spaceServer } from "../../server/space-server.ts";
import { batch, moveThings } from "../../server/engine/transfer.ts";

const [filler = 40_000, ...packs] = process.argv.slice(2).map(Number);
const dir = await mkdtemp(join(tmpdir(), "mmo-move-"));
const server = spaceServer();
const hosts = ["a", "b"].map((r) => {
	const env = { ...process.env, SPACES_MMO_SPACES: "world", SPACES_MMO_REGION: r, SPACES_MMO_DATA: dir, SPACES_MMO_LISTEN: `unix:${dir}/${r}.sock` };
	return spawn(server?.command ?? process.execPath, server?.args ?? ["--experimental-strip-types", "--no-warnings", "server/space-host.ts"], { env, stdio: ["ignore", "ignore", "inherit"] });
});
const connect = async (r: string) => { for (let i = 0; ; i++) try { const c = connectSpace(`unix:${dir}/${r}.sock`); await c.space.readAll({ type: "Flower" }, { limit: 1 }); return c.space; } catch (e) { if (i > 100) throw e; await new Promise((ok) => setTimeout(ok, 100)); } };
try {
	const [a, b] = [await connect("a"), await connect("b")];
	const thing = (location: string, id: string) => ({ op: "write" as const, entry: { type: "Flower", types: ["Item", "Object"], fields: { itemId: id, name: "Strandnelke", aliases: ["nelken", "blume"], desc: "Ein Büschel rosa Strandnelken. Hält sich lange.", location, x: -1, y: -1, locks: "get:all();drop:all()", proto: "strandnelke" } as never }, lease: FOREVER });
	const fill = async (s: SpaceLike, location: string, n: number) => { for (let i = 0; i < n; i += 64) await batch(s, Array.from({ length: Math.min(64, n - i) }, (_, k) => thing(location, `${location}-${i + k}`))); };
	let t = performance.now();
	await fill(a, "chest-a", filler); await fill(b, "chest-b", filler);
	console.log(`seeded ${filler} entries a space in ${Math.round(performance.now() - t)} ms`);
	const spent: Record<string, number> = {};
	const timed = (s: SpaceLike, side: string) => new Proxy(s, { get(o, key) { const f = Reflect.get(o, key); if (typeof f !== "function") return f; return async (...args: unknown[]) => { const t0 = performance.now(); const out = await f.apply(o, args); const name = key === "batch" ? `${side} batch ${(args[0] as Array<{ op: string }>)[0]?.op}` : `${side} ${String(key)}`; spent[name] = (spent[name] ?? 0) + performance.now() - t0; return out; }; } });
	for (const n of packs.length ? packs : [700, 2000]) {
		await fill(a, `me-${n}`, n);
		for (const k of Object.keys(spent)) delete spent[k];
		t = performance.now();
		const moved = await moveThings(timed(a, "from"), timed(b, "to"), `me-${n}`, `me-${n}`);
		console.log(`pack ${n}: ${moved} moved in ${Math.round(performance.now() - t)} ms |`, Object.entries(spent).map(([k, v]) => `${k} ${Math.round(v)}`).join(", "));
	}
} finally {
	for (const h of hosts) h.kill();
	await rm(dir, { recursive: true, force: true });
}
process.exit(0);
