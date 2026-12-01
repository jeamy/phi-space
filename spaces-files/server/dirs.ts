// Directories of the service: the data directory, the blob directory and the deployment-state directory are readable
// only by the service account (docs/zanzibar-agent-filesystem-plan.en.md, sections 2 and 3), and no two of them overlap
// (sections 3 and 6.6).
import { closeSync, existsSync, fsyncSync, openSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { chmod, mkdir, open, readdir, rename, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

/** Creates the data directory readable only by the service account, and refuses one that others can reach. */
export async function prepareDataDir(dir: string): Promise<void> {
	await mkdir(dir, { recursive: true, mode: 0o700 });
	const s = await stat(dir);
	if (!s.isDirectory()) throw new Error(`${dir} is not a directory`);
	if (typeof process.getuid === "function" && s.uid !== process.getuid()) throw new Error(`${dir} belongs to another user`);
	if ((s.mode & 0o077) !== 0) throw new Error(`${dir} is reachable by group or others (mode ${(s.mode & 0o777).toString(8)}); restrict it to the service account (chmod 700)`);
	await chmod(dir, 0o700);
}

/** Refuses directories that are the same or nested: a data backup must never carry the state (and its content keys),
 *  and the blob sweep must never see the store's files. Pass the directories as name -> path; null entries are skipped. */
export function assertSeparateDirs(dirs: Record<string, string | null>): void {
	const inside = (x: string, y: string) => { const r = relative(y, x); return r === "" || (!r.startsWith("..") && !isAbsolute(r)); };
	const list = Object.entries(dirs).filter((e): e is [string, string] => e[1] !== null).map(([n, d]) => [n, resolve(d)] as const);
	for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
		const [an, a] = list[i], [bn, b] = list[j];
		if (inside(a, b) || inside(b, a)) throw new Error(`the ${an} directory ${a} and the ${bn} directory ${b} must not overlap`);
	}
}

/** Makes the entries of a directory durable (a created, renamed or removed name). */
export const fsyncDir = (dir: string) => { const fd = openSync(dir, "r"); try { fsyncSync(fd); } finally { closeSync(fd); } };

/** Replaces a file atomically and durably: a temporary file beside it, fsync, rename, fsync of the directory. */
export function writeDurable(path: string, bytes: string | Buffer): void {
	const tmp = `${path}.tmp`;
	const fd = openSync(tmp, "w", 0o600);
	try { writeFileSync(fd, bytes); fsyncSync(fd); } finally { closeSync(fd); }
	renameSync(tmp, path);
	fsyncDir(dirname(path));
}

/** `writeDurable` for the blob directories, without blocking the service; `flag` "wx" refuses a temporary file that is there. */
export async function writeDurableAsync(dir: string, name: string, bytes: Buffer, flag: "w" | "wx" = "w"): Promise<void> {
	const tmp = join(dir, `${name}.tmp`);
	const fh = await open(tmp, flag, 0o600);
	try { await fh.writeFile(bytes); await fh.sync(); } finally { await fh.close(); }
	await rename(tmp, join(dir, name));
	fsyncDir(dir);
}

/** The files of one tenant's blob directory as `shard/name`, temporary ones included (none when it does not exist). */
export async function shardNames(tenantDir: string): Promise<string[]> {
	const out: string[] = [];
	let shards: string[];
	try { shards = await readdir(tenantDir); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return out; throw e; }
	for (const s of shards) for (const n of await readdir(join(tenantDir, s))) out.push(`${s}/${n}`);
	return out;
}

/** Every file of a blob directory as tenant, shard and name, temporary ones included; what is not a directory is skipped. */
export function* blobFiles(root: string): Generator<{ tenant: string; shard: string; name: string }> {
	if (!existsSync(root)) return;
	const dirsIn = (dir: string) => readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory());
	for (const tenant of dirsIn(root)) for (const shard of dirsIn(join(root, tenant)))
		for (const name of readdirSync(join(root, tenant, shard))) yield { tenant, shard, name };
}
