// What the web process keeps for good is written FOREVER, in the TypeScript web and in the Rust one (SPACES_MMO_WEB_CMD):
// a lease of -1 is Lease.ANY, the space's default of an hour (phi-spaces core DEFAULT_LEASE_MS), and an entry written so
// lapses: an hour after a registration the name is free again and the password logs in no more, the names lock is gone.
// The leases are read from the spaces' change streams, which carry each put's `expires`.
import "./test-env.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { FOREVER } from "phi-spaces";
import { connectSpace } from "../server/space.ts";
import { Player, startServer } from "./stack.ts";

type Stream = {
	changes(after: number): Promise<{ batches: Array<{ ops: Array<{ op: string; type?: string; fields?: Record<string, unknown>; expires?: number }> }>; next: number; more: boolean; resync?: boolean }>;
	statsWithRevision(): Promise<{ rev: number }>;
};

/** The stream's revision now (the world's early history is dropped by the time a test acts). */
async function revision(address: string): Promise<number> {
	const { space, close } = connectSpace(address);
	try { return (await (space as unknown as Stream).statsWithRevision()).rev; } finally { close(); }
}

/** Every put of the space's stream after `from`: type, fields and its lease's end. */
async function puts(address: string, from: number): Promise<Array<{ type: string; fields: Record<string, unknown>; expires: number }>> {
	const { space: s, close } = connectSpace(address);
	const space = s as unknown as Stream;
	const out: Array<{ type: string; fields: Record<string, unknown>; expires: number }> = [];
	try {
		for (let after = from; ;) {
			const c = await space.changes(after);
			if (c.resync) throw new Error(`the stream of ${address} after ${after} is no longer kept`);
			for (const b of c.batches) for (const o of b.ops) if (o.op === "put") out.push({ type: o.type!, fields: o.fields!, expires: o.expires! });
			after = c.next;
			if (!c.more) break;
		}
	} finally { close(); }
	return out;
}

test("the web writes what it keeps FOREVER: credentials, the names lock, aliases, accounts, characters, tokens, settings", async () => {
	const srv = await startServer({ accountOptions: { setupToken: "t" } });
	try {
		const admin = new Player(srv.url), guest = new Player(srv.url);
		const from = { accounts: await revision(srv.stack.accounts), world: await revision(srv.stack.world) };
		assert.equal((await admin.post("/api/register", { name: "Pachterin", password: "geheim-123", setupToken: "t" })).status, 200);
		assert.equal((await admin.post("/api/alias", { alias: "Weidenfrau" })).status, 200);
		const saved = await fetch(srv.url + "/api/admin/settings", { method: "POST", headers: { "content-type": "application/json", "x-mmo": "1", cookie: admin.cookie }, body: JSON.stringify({ values: { "llm.perMin": 7 } }) });
		assert.equal(saved.status, 200);
		assert.equal((await guest.post("/api/guest", {})).status, 200);
		assert.equal((await guest.post("/api/register", { name: "Bleiber", password: "geheim-456" })).status, 200, "the guest registers");

		const short = (rows: Awaited<ReturnType<typeof puts>>, keep: (r: { type: string; fields: Record<string, unknown> }) => boolean) =>
			rows.filter(keep).filter((r) => r.expires !== FOREVER).map((r) => `${r.type} ${String(r.fields.name ?? r.fields.key ?? r.fields.charId ?? "")}: ${r.expires}`);
		const accounts = await puts(srv.stack.accounts, from.accounts), world = await puts(srv.stack.world, from.world);
		const kept = (types: string[]) => (r: { type: string; fields: Record<string, unknown> }) => types.includes(r.type) && !(r.type === "Credential" && r.fields.state === "pending");
		assert.ok(accounts.some((r) => r.type === "Credential" && r.fields.state === "active"), "an active credential was written");
		assert.ok(accounts.some((r) => r.type === "NameAlias"), "an alias was written");
		assert.ok(world.some((r) => r.type === "Setting" && r.fields.key === "llm.perMin"), "the setting was written");
		assert.ok(world.some((r) => r.type === "Character" && r.fields.guest === true), "a guest's character was written");
		// a guest's account has a lease of its own (SPACES_MMO_GUEST_TTL_MS); its character and token do not
		const registered = (r: { type: string; fields: Record<string, unknown> }) => r.type !== "Account" || r.fields.guest === false;
		assert.deepEqual({
			accounts: short(accounts, kept(["Credential", "NameAlias", "Lock"])),
			world: short(world, (r) => kept(["Account", "Character", "ActorToken", "Setting"])(r) && registered(r)),
		}, { accounts: [], world: [] }, "kept for good");
		await admin.leave(); await guest.leave();
	} finally { await srv.close(); }
});
