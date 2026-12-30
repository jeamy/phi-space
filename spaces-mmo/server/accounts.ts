// Accounts, guests and web logins (docs/architektur.en.md, "Konten und Login", "Gastzugang"). Used only by the web process.
//
// The account and its character live in the world space; the credential (salted scrypt hash) and the web sessions in
// the accounts space, which nothing else reaches. A registration therefore spans two spaces and runs in three
// idempotent steps: claim the name as a pending credential (under the names lock, so two registrations of one name
// cannot both succeed), turn the account into a registered one in the world (or create it), then activate the
// credential. A run that stops after step 1 leaves a pending credential whose lease frees the name again; one that
// stops after step 2 is completed by the next login.
import { areaCells } from "../shared/grid.ts";
import { pinTerrain, spatialWorld } from "./engine/room-growth.ts";
import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { RegionSpaces } from "./region-spaces.ts";
import { FOREVER, NO_WAIT, type SpaceLike, type Taken } from "phi-spaces";
import { cellKey, freeCellNear, occupiedIn } from "./engine/occupancy.ts";
import { walkable, type WorldDef } from "./engine/world.ts";
import { actorToken, asFields, fieldsOf, NAMES_LOCK, type AccountFields, type CharacterFields, type CredentialFields, type NameAliasFields, type WebSessionFields } from "./model.ts";
import { toPlayer } from "./engine/context.ts";
import { envMs, readExisting, StillHeld, peek } from "./space.ts";
import { FREE_CELL_RADIUS, SPAWN_SCATTER_X, SPAWN_SCATTER_Y } from "../shared/rules.ts";

const scrypt = (password: string, salt: Buffer): Promise<Buffer> =>
	new Promise((ok, fail) => scryptCb(password, salt, 64, { N: 16384, r: 8, p: 1 }, (e, key) => (e ? fail(e) : ok(key))));

/** An admin as the operator's window lists it; `first`: the one who makes and unmakes the others. */
export type AdminView = { name: string; alias?: string; first: boolean };

/** A refusal the web process answers with `status`. */
export class AuthError extends Error {
	readonly status: number;
	constructor(status: number, message: string) { super(message); this.status = status; }
}

export type AccountOptions = {
	/** Lease of a guest account, renewed on activity (SPACES_MMO_GUEST_TTL_MS, default 7 days). */
	guestTtlMs?: number;
	/** Lease of a pending credential: how long a broken registration keeps its name (SPACES_MMO_PENDING_MS, 2 min). */
	pendingMs?: number;
	/** Lease of a web session, renewed on use (SPACES_MMO_WEB_SESSION_MS, 12 h). */
	webSessionMs?: number;
	/** The operator's token (SPACES_MMO_SETUP_TOKEN): registering with it makes the first account the first admin, logging in
	 *  with it makes that account an admin: the first when there is none yet, else a subadmin. */
	setupToken?: string;
};

export type Me = { accountId: string; name: string; guest: boolean; admin: boolean; charId: string; /** The name shown in the game, when it is not the login name. */ alias?: string };

const NAME = /^[\p{L}\p{N}_-]{3,20}$/u;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const id = (prefix: string) => `${prefix}-${randomBytes(8).toString("hex")}`;

export class Accounts {
	readonly guestTtlMs: number;
	readonly pendingMs: number;
	readonly webSessionMs: number;
	readonly #setupToken: string | undefined;
	/** When touchGuest last looked at an account (a throttle, not state: forgetting it costs one read). */
	readonly #looked = new Map<string, number>();
	/** Test hook: runs between step 1 and step 2 of a registration (a throw stands for a web process that died there). */
	faults: { afterPendingCredential?: () => Promise<void> | void } = {};

	/** The world's spaces (one, or one per region): an account and its character are in the region the character stands
	 *  in (they cross together, engine/handover.ts); a new one starts in the regions in turn. */
	readonly #regions: RegionSpaces;
	private readonly store: SpaceLike;
	private readonly w: WorldDef;

	constructor(world: SpaceLike | RegionSpaces, store: SpaceLike, w: WorldDef, o: AccountOptions = {}) {
		this.#regions = world instanceof RegionSpaces ? world : RegionSpaces.single(w, world);
		this.store = store; this.w = w;
		this.guestTtlMs = o.guestTtlMs ?? envMs("SPACES_MMO_GUEST_TTL_MS", 7 * 24 * 3600_000);
		this.pendingMs = o.pendingMs ?? envMs("SPACES_MMO_PENDING_MS", 120_000);
		this.webSessionMs = o.webSessionMs ?? envMs("SPACES_MMO_WEB_SESSION_MS", 12 * 3600_000);
		this.#setupToken = o.setupToken ?? (process.env.SPACES_MMO_SETUP_TOKEN || undefined);
	}

	/** A new guest: an account with a lease and a character at the start of the world. */
	async createGuest(): Promise<Me> {
		const now = Date.now();
		const account: AccountFields = { accountId: id("a"), name: `${this.w.guestName}-${randomInt(1000, 10000)}`, guest: true, admin: false, createdAt: now, touchedAt: now };
		const start = this.#regions.nextStart(), world = start.space;
		const txn = (await world.createTransaction(10_000)).id;
		let char: CharacterFields;
		try {
			await pinTerrain(world, txn);
			const made = await this.#newCharacter(account, start.room, world);
			char = made.char;
			await made.release();
			await world.write({ type: "Account", fields: asFields(account) }, txn, this.guestTtlMs);
			await world.write({ type: "Character", fields: asFields(char) }, txn, FOREVER);
			await world.write(actorToken(char.charId), txn, FOREVER);
			await world.commit(txn);
		} catch (e) { await world.abort(txn).catch(() => {}); throw e; }
		return { ...pick(account), charId: char.charId };
	}

	/** Registers `name`. With `guestAccountId` the guest's own account becomes the registered one (same account id,
	 *  character and progress); without, a new account and character are created. */
	async register(name: string, password: string, o: { guestAccountId?: string; setupToken?: string } = {}): Promise<Me> {
		name = String(name ?? "").trim();
		if (!NAME.test(name)) throw new AuthError(400, "Name: 3 bis 20 Buchstaben, Ziffern, _ oder -");
		if (name.toLowerCase().startsWith(`${this.w.guestName.toLowerCase()}-`)) throw new AuthError(400, `Namen wie „${this.w.guestName}-…“ sind Gästen vorbehalten`);
		if (typeof password !== "string" || password.length < 8 || password.length > 200) throw new AuthError(400, "Passwort: 8 bis 200 Zeichen");
		const key = name.toLowerCase();
		if (this.w.npcs.some((n) => n.name.toLowerCase() === key)) throw new AuthError(409, "Dieser Name gehört einer Figur der Welt");
		const guest = o.guestAccountId ? await this.#account(o.guestAccountId) : null;
		if (o.guestAccountId && !guest?.guest) throw new AuthError(409, "Dieses Gastkonto gibt es nicht mehr; bitte neu als Gast beginnen oder ohne Gast registrieren");
		const accountId = guest?.accountId ?? id("a");
		const admin = !!o.setupToken && this.#tokenOk(o.setupToken) && !(await this.#regions.find({ type: "Account", fields: { admin: true } }));
		const salt = randomBytes(16);
		const hash = await scrypt(password, salt);

		// step 1: claim the name (the names lock makes the check and the claim one step for all web processes)
		const cred: CredentialFields = { key, name, accountId, salt: salt.toString("hex"), hash: hash.toString("hex"), state: "pending" };
		const t1 = (await this.store.createTransaction(15_000)).id;
		try {
			const lock = await this.store.take(NAMES_LOCK, 10_000, { txn: t1 });
			if (!lock) throw new AuthError(503, "Die Namensvergabe ist gerade belegt; bitte gleich noch einmal");
			// waits for a credential another transaction holds (an activation in step 3): held is not free
			const taken = await readExisting(this.store, { type: "Credential", fields: { key } }, { txn: t1 }).catch((e) => { throw e instanceof StillHeld ? new AuthError(503, "Die Namensvergabe ist gerade belegt; bitte gleich noch einmal") : e; });
			if (await peek(this.store, { type: "NameAlias", fields: { key } })) throw new AuthError(409, "Dieser Name ist schon vergeben");
			if (taken) {
				const c = fieldsOf<CredentialFields>(taken);
				// a pending claim of this very account (its earlier attempt broke off) is taken over; anything else is taken
				if (c.state !== "pending" || c.accountId !== accountId) throw new AuthError(409, "Dieser Name ist schon vergeben");
				await this.store.take({ type: "Credential", id: taken.id }, NO_WAIT, { txn: t1 });
			}
			await this.store.write({ type: "Credential", fields: asFields(cred) }, t1, this.pendingMs);
			await this.store.write({ type: NAMES_LOCK.type, fields: { ...NAMES_LOCK.fields } }, t1, FOREVER);
			await this.store.commit(t1);
		} catch (e) { await this.store.abort(t1).catch(() => {}); throw e; }
		await this.faults.afterPendingCredential?.();

		// step 2: the account in the world becomes (or is created as) a registered one
		const start = guest ? null : this.#regions.nextStart();
		const world = start?.space ?? (await this.#spaceOf(accountId));
		const t2 = (await world.createTransaction(15_000)).id;
		let charId: string;
		try {
			await pinTerrain(world, t2);
			if (guest) {
				const a = await world.take({ type: "Account", fields: { accountId, guest: true } }, 5_000, { txn: t2 });
				if (!a) throw new AuthError(409, "Dieses Gastkonto gibt es nicht mehr");
				await world.write({ type: "Account", fields: asFields<AccountFields>({ ...fieldsOf<AccountFields>(a), name, guest: false, admin, touchedAt: Date.now(), registeredAt: Date.now() }) }, t2, FOREVER);
				const c = await world.take({ type: "Character", fields: { accountId } }, 5_000, { txn: t2 });
				if (!c) throw new AuthError(409, "Zu diesem Gastkonto gibt es keine Figur mehr");
				const char = { ...fieldsOf<CharacterFields>(c), name, guest: false };
				await world.write({ type: "Character", fields: asFields(char) }, t2, FOREVER);
				charId = char.charId;
			} else {
				const now = Date.now();
				const account: AccountFields = { accountId, name, guest: false, admin, createdAt: now, touchedAt: now, registeredAt: now };
				const { char, release } = await this.#newCharacter(account, start!.room, world);
				await release();
				await world.write({ type: "Account", fields: asFields(account) }, t2, FOREVER);
				await world.write({ type: "Character", fields: asFields(char) }, t2, FOREVER);
				await world.write(actorToken(char.charId), t2, FOREVER);
				charId = char.charId;
			}
			await world.commit(t2);
		} catch (e) { await world.abort(t2).catch(() => {}); throw e; }

		// step 3: the credential becomes permanent
		await this.#activate(key, accountId);
		return { accountId, name, guest: false, admin, charId };
	}

	/** The name the game shows for this account; empty goes back to the login name. Only the display changes: one logs in
	 *  with the same name as before, and what one owns hangs on the character's id. */
	async setAlias(accountId: string, wanted: string): Promise<Me> {
		const account = await this.#account(accountId);
		if (!account) throw new AuthError(403, "Dieses Konto gibt es nicht mehr");
		if (account.guest) throw new AuthError(403, "Einen Alias gibt es für registrierte Konten");
		const name = String(wanted ?? "").trim() || account.name, key = name.toLowerCase(), own = key === account.name.toLowerCase();
		if (!NAME.test(name)) throw new AuthError(400, "Name: 3 bis 20 Buchstaben, Ziffern, _ oder -");
		if (key.startsWith(`${this.w.guestName.toLowerCase()}-`)) throw new AuthError(400, `Namen wie „${this.w.guestName}-…“ sind Gästen vorbehalten`);
		if (this.w.npcs.some((n) => n.name.toLowerCase() === key)) throw new AuthError(409, "Dieser Name gehört einer Figur der Welt");
		// the name first, under the lock of all names: a world step that fails after it leaves a claim the next try takes over
		const t1 = (await this.store.createTransaction(15_000)).id;
		try {
			const lock = await this.store.take(NAMES_LOCK, 10_000, { txn: t1 });
			if (!lock) throw new AuthError(503, "Die Namensvergabe ist gerade belegt; bitte gleich noch einmal");
			const login = await peek(this.store, { type: "Credential", fields: { key } });
			if (login && fieldsOf<CredentialFields>(login).accountId !== accountId) throw new AuthError(409, "Dieser Name ist schon vergeben");
			const other = await peek(this.store, { type: "NameAlias", fields: { key } });
			if (other && fieldsOf<NameAliasFields>(other).accountId !== accountId) throw new AuthError(409, "Dieser Name ist schon vergeben");
			for (const e of await this.store.readAll({ type: "NameAlias", fields: { accountId } })) await this.store.takeIfExists({ type: "NameAlias", id: e.id }, NO_WAIT, { txn: t1 });
			if (!own) await this.store.write({ type: "NameAlias", fields: asFields<NameAliasFields>({ key, name, accountId }) }, t1, FOREVER);
			await this.store.write({ type: NAMES_LOCK.type, fields: { ...NAMES_LOCK.fields } }, t1, FOREVER);
			await this.store.commit(t1);
		} catch (e) { await this.store.abort(t1).catch(() => {}); throw e; }
		const world = await this.#spaceOf(accountId);
		const t2 = (await world.createTransaction(15_000)).id;
		try {
			await pinTerrain(world, t2);
			const c = await world.take({ type: "Character", fields: { accountId } }, 5_000, { txn: t2 });
			if (!c) throw new AuthError(409, "Deine Figur ist gerade nicht greifbar; bitte noch einmal");
			const char = fieldsOf<CharacterFields>(c);
			await world.write({ type: "Character", fields: asFields<CharacterFields>({ ...char, name }) }, t2, FOREVER);
			await world.commit(t2);
			await this.#renameOwned(char.charId, accountId, char.name, name);
		} catch (e) { await world.abort(t2).catch(() => {}); throw e; }
		return this.#me(account);
	}

	/** What a character owns keeps its owner's name for the world's sentences ("die Hütte von …"): they follow the alias, in
	 *  every region. An entry held right now keeps the old name until its next change. */
	async #renameOwned(charId: string, accountId: string, from: string, to: string): Promise<void> {
		for (const [, space] of this.#regions.entries()) {
			const owned = [
				...(await Promise.all(["Site", "Building", "Ruin", "Bed", "Field", "Tree"].map((type) => space.readAll({ type, fields: { owner: charId } })))).flat().map((e) => ({ e, key: "ownerName" })),
				...(await space.readAll({ type: "Estate", fields: { accountId } })).map((e) => ({ e, key: "ownerName" })),
				...(await space.readAll({ type: "SiteOrder", fields: { ownerName: from } })).map((e) => ({ e, key: "ownerName" })),
				...(await space.readAll({ type: "Listing", fields: { seller: charId } })).map((e) => ({ e, key: "sellerName" })),
				...(await space.readAll({ type: "Wanted", fields: { buyer: charId } })).map((e) => ({ e, key: "buyerName" })),
			];
			for (const { e, key } of owned) {
				const taken = await space.takeIfExists({ type: e.type, id: e.id }, NO_WAIT);
				if (taken) await space.write({ type: taken.type, types: taken.types.slice(1), fields: { ...taken.fields, [key]: to } as never }, null, FOREVER);
			}
		}
	}

	/** The account a name and password belong to. A credential left pending by a registration that got as far as the
	 *  world is completed here. */
	/** `setupToken`: the operator's token makes this (registered) account an admin, also when there is one already: whoever
 *  holds the token runs the server (an account registered without it, say "admin", gets its rights this way). */
	async login(name: string, password: string, o: { setupToken?: string } = {}): Promise<Me> {
		const key = String(name ?? "").trim().toLowerCase();
		const e = NAME.test(key) && typeof password === "string" && password.length <= 200 ? await readExisting(this.store, { type: "Credential", fields: { key } }) : null;
		if (!e) { await scrypt(String(password ?? ""), randomBytes(16)); throw new AuthError(403, "Name oder Passwort stimmt nicht"); }
		const c = fieldsOf<CredentialFields>(e);
		const got = await scrypt(password, Buffer.from(c.salt, "hex"));
		if (!timingSafeEqual(got, Buffer.from(c.hash, "hex"))) throw new AuthError(403, "Name oder Passwort stimmt nicht");
		const account = await this.#account(c.accountId);
		if (c.state === "pending") {
			if (!account || account.guest) throw new AuthError(403, "Diese Registrierung ist nicht abgeschlossen; bitte noch einmal registrieren");
			await this.#activate(key, c.accountId);
		}
		if (!account) throw new AuthError(403, "Zu diesem Namen gibt es kein Konto mehr");
		if (o.setupToken) {
			if (!this.#tokenOk(o.setupToken)) throw new AuthError(403, "Das Einrichtungstoken stimmt nicht");
			if (!account.admin) return this.#me(await this.#makeAdmin(account.accountId));
		}
		return this.#me(account);
	}

	async #makeAdmin(accountId: string): Promise<AccountFields> {
		const world = await this.#spaceOf(accountId);
		const txn = (await world.createTransaction(10_000)).id;
		try {
			const a = await world.take({ type: "Account", fields: { accountId, guest: false } }, 5_000, { txn });
			if (!a) throw new AuthError(409, "Dieses Konto ist gerade nicht greifbar; bitte noch einmal");
			const first = await this.#firstAdmin();
			const f: AccountFields = { ...fieldsOf<AccountFields>(a), admin: true, ...(first ? { adminBy: first.accountId } : {}) };
			await world.write({ type: "Account", fields: asFields(f) }, txn, FOREVER);
			await world.commit(txn);
			return f;
		} catch (e) { await world.abort(txn).catch(() => {}); throw e; }
	}

	async #adminAccounts(): Promise<AccountFields[]> {
		const all = await Promise.all(this.#regions.entries().map(([, s]) => s.readAll({ type: "Account", fields: { admin: true } })));
		// one on a ferry is in no region for a moment: the order that carries it has the account (engine/handover.ts)
		const crossing = (await Promise.all(this.#regions.entries().map(([, s]) => s.readAll({ type: "Handover" })))).flat().map((e) => e.fields.account as unknown as AccountFields | null).filter((a): a is AccountFields => !!a?.admin);
		// an account may be read in both regions of its way
		return [...new Map([...crossing, ...all.flat().map((e) => fieldsOf<AccountFields>(e))].map((a) => [a.accountId, a])).values()].sort((a, b) => a.createdAt - b.createdAt);
	}
	/** The first admin: the one nobody made (of several from before there were subadmins, the oldest account). */
	async #firstAdmin(): Promise<AccountFields | null> { return (await this.#adminAccounts()).find((a) => !a.adminBy) ?? null; }

	/** All admins, the first one in front, and whether `me` may make and unmake the others; who may also gets the registered
	 *  players to choose from (`players`: no admin, no guest, no figure of the game), by the name they show. */
	async admins(me: Me): Promise<{ mayChange: boolean; admins: AdminView[]; players?: Array<{ name: string; alias?: string }> }> {
		const all = await this.#adminAccounts(), first = all.find((a) => !a.adminBy), list = first ? [first, ...all.filter((a) => a !== first)] : all;
		const admins = await Promise.all(list.map(async (a) => { const m = await this.#me(a).catch(() => null); return { name: a.name, ...(m?.alias ? { alias: m.alias } : {}), first: a === first }; }));
		if (!first || first.accountId !== me.accountId) return { mayChange: false, admins };
		const aliases = new Map((await this.store.readAll({ type: "NameAlias" })).map((e) => fieldsOf<NameAliasFields>(e)).map((a) => [a.accountId, a.name]));
		const known = (await Promise.all(this.#regions.entries().map(([, s]) => s.readAll({ type: "Account", fields: { guest: false, admin: false } })))).flat().map((e) => fieldsOf<AccountFields>(e)).filter((a) => !a.npc);
		const players = [...new Map(known.map((a) => [a.accountId, a])).values()].map((a) => { const alias = aliases.get(a.accountId); return { name: a.name, ...(alias ? { alias } : {}) }; });
		const shown = (p: { name: string; alias?: string }) => (p.alias ?? p.name).toLowerCase();
		players.sort((a, b) => (shown(a) < shown(b) ? -1 : shown(a) > shown(b) ? 1 : 0));
		return { mayChange: true, admins, players };
	}

	/** Makes the registered player `name` (its login name or the name it shows) a subadmin, or takes that back. Only the first
	 *  admin does either, and the first admin stays one. A subadmin has every right of an admin but this one; what it may do
	 *  is looked up at each command and each call, so a right taken back ends at once. */
	async setAdmin(me: Me, name: string, admin: boolean): Promise<void> {
		const first = await this.#firstAdmin();
		if (!first || first.accountId !== me.accountId) throw new AuthError(403, "Nur der erste Admin vergibt und entzieht Admin-Rechte");
		const key = name.trim().toLowerCase();
		const cred = await peek(this.store, { type: "Credential", fields: { key, state: "active" } }), alias = cred ? null : await peek(this.store, { type: "NameAlias", fields: { key } });
		const accountId = cred ? fieldsOf<CredentialFields>(cred).accountId : alias ? fieldsOf<NameAliasFields>(alias).accountId : null;
		if (!accountId) throw new AuthError(404, `Ein registriertes Konto „${name.trim().slice(0, 30)}“ gibt es nicht`);
		if (accountId === first.accountId) throw new AuthError(409, "Der erste Admin bleibt immer Admin");
		const world = await this.#spaceOf(accountId);
		const txn = (await world.createTransaction(10_000)).id;
		try {
			const a = await world.take({ type: "Account", fields: { accountId, guest: false } }, 5_000, { txn });
			if (!a) throw new AuthError(409, "Dieses Konto ist gerade nicht greifbar; bitte noch einmal");
			const { adminBy: _by, ...had } = fieldsOf<AccountFields>(a);
			if (had.admin === admin) { await world.abort(txn); return; }
			await world.write({ type: "Account", fields: asFields<AccountFields>({ ...had, admin, ...(admin ? { adminBy: first.accountId } : {}) }) }, txn, FOREVER);
			const c = (await world.readAll({ type: "Character", fields: { accountId } }, { txn }))[0];
			if (c) await toPlayer(world, { room: String(c.fields.room), to: String(c.fields.charId), kind: "info", text: admin ? "Du bist jetzt Subadmin. Lade die Seite neu, dann findest du die Systemeinstellungen im Menü." : "Du bist kein Subadmin mehr.", from: "", fromId: "", at: Date.now() }, txn);
			await world.commit(txn);
			console.log(`[web] ${had.name} (${accountId}) ${admin ? "is a subadmin now" : "is no subadmin any more"}`);
		} catch (e) { await world.abort(txn).catch(() => {}); throw e; }
	}

	/** A web session for an account: the cookie value (only its hash is stored). */
	async openSession(accountId: string): Promise<string> {
		const sid = randomBytes(24).toString("hex");
		await this.store.write({ type: "WebSession", fields: asFields<WebSessionFields>({ key: sha256(sid), accountId, at: Date.now() }) }, null, this.webSessionMs);
		return sid;
	}

	/** Who a session cookie belongs to, or null (unknown, expired, or its guest account lapsed). A session older than
	 *  a twelfth of its lifetime is renewed. */
	async resolve(sid: string | undefined): Promise<Me | null> {
		if (!sid || !/^[0-9a-f]{48}$/.test(sid)) return null;
		const e = await peek(this.store, { type: "WebSession", fields: { key: sha256(sid) } });
		if (!e) return null;
		const s = fieldsOf<WebSessionFields>(e);
		const account = await this.#account(s.accountId);
		if (!account) return null;
		if (Date.now() - s.at > this.webSessionMs / 12) {
			const t = await this.store.takeIfExists({ type: "WebSession", id: e.id }, NO_WAIT);
			if (t) await this.store.write({ type: "WebSession", fields: asFields<WebSessionFields>({ ...s, at: Date.now() }) }, null, this.webSessionMs);
		}
		return this.#me(account);
	}

	async closeSession(sid: string | undefined): Promise<void> {
		if (!sid || !/^[0-9a-f]{48}$/.test(sid)) return;
		while (await this.store.takeIfExists({ type: "WebSession", fields: { key: sha256(sid) } }, NO_WAIT));
	}

	/** Renews a guest account's lease, at most every quarter of the lifetime (activity keeps a guest alive). Every command
	 *  of a player calls this; the account is looked at no more than once a minute per account. */
	async touchGuest(accountId: string): Promise<void> {
		const now = Date.now(), last = this.#looked.get(accountId);
		if (last !== undefined && now - last < 60_000) return;
		if (this.#looked.size >= 10_000) for (const [k, t] of this.#looked) if (now - t >= 60_000) this.#looked.delete(k);
		this.#looked.set(accountId, now);
		const world = (await this.#regions.find({ type: "Account", fields: { accountId, guest: true } }))?.space;
		const e = world ? await peek(world, { type: "Account", fields: { accountId, guest: true } }) : null;
		if (!world || !e || Date.now() - fieldsOf<AccountFields>(e).touchedAt < this.guestTtlMs / 4) return;
		const txn = (await world.createTransaction(10_000)).id;
		try {
			const a = await world.takeIfExists({ type: "Account", id: e.id }, NO_WAIT, { txn });
			if (a) await world.write({ type: "Account", fields: asFields<AccountFields>({ ...fieldsOf<AccountFields>(a), touchedAt: Date.now() }) }, txn, this.guestTtlMs);
			await world.commit(txn);
		} catch { await world.abort(txn).catch(() => {}); }
	}

	async #activate(key: string, accountId: string): Promise<void> {
		const txn = (await this.store.createTransaction(10_000)).id;
		try {
			const p = await this.store.take({ type: "Credential", fields: { key, accountId, state: "pending" } }, 5_000, { txn });
			if (p) await this.store.write({ type: "Credential", fields: asFields<CredentialFields>({ ...fieldsOf<CredentialFields>(p), state: "active" }) }, txn, FOREVER);
			await this.store.commit(txn);
		} catch (e) { await this.store.abort(txn).catch(() => {}); throw e; }
	}

	/** The space of the region the account is in (one on a ferry is waited for a moment); the home region when none
	 *  holds it, where a read then says it is not there. */
	async #spaceOf(accountId: string): Promise<SpaceLike> {
		return (await this.#regions.find({ type: "Account", fields: { accountId } }, this.#regions.size > 1 ? 3_000 : 0))?.space ?? this.#regions.homeSpace;
	}

	async #account(accountId: string): Promise<AccountFields | null> {
		const e: Taken | null = await readExisting(await this.#spaceOf(accountId), { type: "Account", fields: { accountId } });
		return e ? fieldsOf<AccountFields>(e) : null;
	}

	async #me(account: AccountFields): Promise<Me> {
		const tmpl = { type: "Character", fields: { accountId: account.accountId } };
		// with the account's region, or (a crossing half done) wherever the character stands
		const c = (await readExisting(await this.#spaceOf(account.accountId), tmpl)) ?? (await this.#regions.find(tmpl, this.#regions.size > 1 ? 3_000 : 0).then((r) => (r ? readExisting(r.space, tmpl) : null)));
		if (!c) throw new AuthError(409, "Zu diesem Konto gibt es keine Figur");
		const char = fieldsOf<CharacterFields>(c);
		return { ...pick(account), charId: char.charId, ...(char.name !== account.name ? { alias: char.name } : {}) };
	}

	/** A new character at the start, on a cell near the spawn that no one online stands on. Two new characters may pick
	 *  the same one: the character holds no cell until it comes online, and then `arrive` (engine/commands/default.ts)
	 *  moves the later one aside. */
	async #newCharacter(account: AccountFields, start: string, world: SpaceLike): Promise<{ char: CharacterFields; release: () => Promise<void> }> {
		const live = await spatialWorld(world, this.w);
		const room = live.rooms.find((r) => r.roomId === start)!;
		const avoid = new Set([...(await occupiedIn(world, room.roomId)).keys(), ...live.exits.filter((e) => e.room === room.roomId).flatMap((e) => areaCells(e).map(cellKey)), ...live.beacons.filter((b) => b.room === room.roomId).flatMap((b) => areaCells(b).map(cellKey))]);
		// a little scatter around the spawn, then the nearest free cell from there
		const near = { x: room.spawn.x + randomInt(-SPAWN_SCATTER_X, SPAWN_SCATTER_X + 1), y: room.spawn.y + randomInt(-SPAWN_SCATTER_Y, SPAWN_SCATTER_Y + 1) };
		const at = freeCellNear(this.w, room.ground, walkable(this.w, room.ground, near.x, near.y) ? near : room.spawn, avoid, FREE_CELL_RADIUS) ?? room.spawn;
		const char = { charId: id("c"), accountId: account.accountId, name: account.name, room: room.roomId, x: at.x, y: at.y, skin: randomInt(0, this.w.skins.length), guest: account.guest };
		return { char, release: async () => {} };
	}

	#tokenOk(got: string): boolean {
		if (!this.#setupToken) return false;
		return timingSafeEqual(createHash("sha256").update(this.#setupToken).digest(), createHash("sha256").update(got).digest());
	}
}

const pick = (a: AccountFields) => ({ accountId: a.accountId, name: a.name, guest: a.guest, admin: a.admin });
