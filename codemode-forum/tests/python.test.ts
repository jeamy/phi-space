// The asking side of the Python worker (server/python-ask.ts; docs/forum-python-plan-2026-11-30.en.md, sections 4 and
// 11) against a stand-in worker that runs no code and sends whatever a hostile one could. The worker itself and real
// programs are tested in its container (tests/wall/python.ts, npm run test:wall:python, needs Docker). And: Pyodide
// and the worker are in no other process and no other image.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { askPython, depthOf, PYTHON_READS } from "../server/python-ask.ts";
import { FROM_PROGRAM } from "../server/python-limits.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** A stand-in worker: `answer` gets each connection and its lines. */
async function worker(t: { after(f: () => void): void }, answer: (c: net.Socket, line: () => Promise<string>) => unknown): Promise<string> {
	const dir = mkdtempSync(join(tmpdir(), "fpy-")), path = join(dir, "python.sock"), open = new Set<net.Socket>();
	const server = net.createServer((c) => {
		open.add(c);
		let text = "", wake = () => {};
		c.on("error", () => {});
		c.on("data", (d) => { text += d; wake(); });
		const line = async () => {
			while (!text.includes("\n")) await new Promise<void>((r) => { wake = r; });
			const nl = text.indexOf("\n"), l = text.slice(0, nl);
			text = text.slice(nl + 1);
			return l;
		};
		void Promise.resolve(answer(c, line)).catch(() => c.destroy());
	});
	await new Promise<void>((ok) => server.listen(path, ok));
	t.after(() => { for (const c of open) c.destroy(); server.close(); rmSync(dir, { recursive: true, force: true }); });
	return path;
}
const none = { read: async () => { throw new Error("no file"); } };

test("a run's lines: output, reads in order, the value after the worker's own last line", async (t) => {
	const got: string[] = [];
	const sock = await worker(t, async (c, line) => {
		got.push(await line());
		c.write('r\no["a\\n"]\n?["1","docs:stars.csv"]\n');
		got.push(await line());
		c.write('?["2","missing"]\n');
		got.push(await line());
		c.end('=["value","[1, 2]"]\n!done\n');
	});
	const r = await askPython(sock, "x", { read: async (p) => { if (p === "missing") throw new Error("no such file"); return "name,mag\n"; } });
	assert.deepEqual([r.ok, r.value, r.output, r.reads], [true, "[1, 2]", "a\n", ["docs:stars.csv", "missing"]]);
	assert.deepEqual(got.map((l) => JSON.parse(l)), [{ code: "x" }, { id: "1", text: "name,mag\n" }, { id: "2", error: "no such file" }]);
});

test("what a program reads is bounded: each file, all together and their number, at the edge", async (t) => {
	const ask = async (paths: string[], size: (p: string) => number) => {
		const answers: Array<{ text?: string; error?: string }> = [];
		const sock = await worker(t, async (c, line) => {
			await line(); c.write("r\n");
			for (const [i, p] of paths.entries()) { c.write(`?${JSON.stringify([String(i + 1), p])}\n`); answers.push(JSON.parse(await line())); }
			c.end('=["value","1"]\n!done\n');
		});
		const r = await askPython(sock, "x", { read: async (p) => "x".repeat(size(p)) });
		assert.equal(r.ok, true, JSON.stringify(r));
		return { reads: r.reads.length, answers: answers.map((a) => a.error ?? a.text!.length) };
	};
	const { file, run } = PYTHON_READS;
	assert.deepEqual((await ask(["a", "b"], (p) => file + (p === "b" ? 1 : 0))).answers, [file, `b has ${file + 1} bytes, a program reads files of at most ${file}`]);
	const rest = run - 3 * file;
	assert.deepEqual((await ask(["a", "b", "c", "over", "fits", "one"], (p) => (p === "over" ? rest + 1 : p === "fits" ? rest : p === "one" ? 1 : file))).answers,
		[file, file, file, `a program reads at most ${run} bytes in all`, rest, `a program reads at most ${run} bytes in all`]);
	const many = await ask(Array.from({ length: 23 }, (_, i) => `f${i}`), () => 1);
	assert.deepEqual([many.reads, many.answers.slice(19)], [20, [1, ...Array(3).fill("a program reads at most 20 files")]]);
});

test("hostile lines: each ends the run, none is taken as a result", async (t) => {
	const deep = (n: number) => "[".repeat(n) + "]".repeat(n);
	const cases: Array<[name: string, lines: string, kind: string]> = [
		["a line before ready", 'o["x"]\n', "protocol"],
		["ready twice", "r\nr\n", "protocol"],
		["an unknown line", "r\nz\n", "protocol"],
		["an empty line", "r\n\n", "protocol"],
		["no JSON", "r\no[\n", "protocol"],
		["another form", 'r\no{"a":1}\n', "protocol"],
		["too many strings", 'r\no["a","b"]\n', "protocol"],
		["a number for a string", "r\no[1]\n", "protocol"],
		["deep nesting", `r\n=${deep(60_000)}\n`, "protocol"],
		["a forged number", 'r\n?["7","a"]\n', "protocol"],
		["a number that is no text", 'r\n?[1,"a"]\n', "protocol"],
		["a long path", `r\n?${JSON.stringify(["1", "p".repeat(301)])}\n`, "protocol"],
		["an unknown kind of result", 'r\n=["fine","1"]\n!done\n', "protocol"],
		["a value that is no JSON", 'r\n=["value","{"]\n!done\n', "protocol"],
		["two results", 'r\n=["value","1"]\n=["value","2"]\n!done\n', "protocol"],
		["output after the result", 'r\n=["value","1"]\no["x"]\n!done\n', "protocol"],
		["a result, then another end", 'r\n=["value","1"]\n!time\n', "protocol"],
		["done without a result", "r\n!done\n", "protocol"],
		["an unknown end", "r\n!constructor\n", "protocol"],
		["a result, then the connection closes", 'r\n=["value","1"]\n', "unavailable"],
		["a result cut off", 'r\n=["value","1"]', "unavailable"],
		["a value nested too deep", `r\n=${JSON.stringify(["value", deep(65)])}\n!done\n`, "result"],
		["a value too large", `r\n=${JSON.stringify(["value", `"${"x".repeat(16_384)}"`])}\n!done\n`, "result"],
		["a line too long", `r\no["${"x".repeat(FROM_PROGRAM.line)}"]\n`, "limit"],
		["too many lines", `r\n${'o[""]\n'.repeat(FROM_PROGRAM.count + 1)}`, "limit"],
		["too much in all", `r\n${`o["${"x".repeat(100_000)}"]\n`.repeat(11)}`, "limit"],
		["the worker's reasons", "r\n!memory\n", "memory"],
	];
	for (const [name, lines, kind] of cases) {
		const sock = await worker(t, async (c, line) => { await line(); c.end(lines); });
		const r = await askPython(sock, "x", none);
		assert.deepEqual([r.ok, r.kind, r.value], [false, kind, undefined], `${name}: ${JSON.stringify(r).slice(0, 300)}`);
		assert.ok((r.output ?? "").length <= 4000 && r.error!.length <= 1200, name);
	}
	// a read repeated after its answer
	const sock = await worker(t, async (c, line) => { await line(); c.write('r\n?["1","a"]\n'); await line(); c.write('?["1","a"]\n'); });
	const r = await askPython(sock, "x", { read: async () => "a" });
	assert.deepEqual([r.kind, r.reads], ["protocol", ["a"]]);
	assert.equal((await askPython(await worker(t, async (c, line) => { await line(); c.end(`r\n=${JSON.stringify(["value", deep(64)])}\n!done\n`); }), "x", none)).ok, true, "64 deep is taken");
	assert.deepEqual([depthOf('["[[[", "\\"[["]'), depthOf("1"), depthOf('{"a":[{}]}')], [1, 0, 3]);
});

test("an endless line is read no further than its limit; a worker that is silent, gone or missing ends the run", async (t) => {
	let taken = 0;
	const flood = await worker(t, (c) => {
		c.write("r\no");
		const chunk = Buffer.alloc(65_536, 120);
		const more = () => { while (!c.destroyed && c.write(chunk)) taken += chunk.length; if (!c.destroyed) c.once("drain", more); };
		more();
	});
	for (let n = 0; n < 3; n++) assert.equal((await askPython(flood, "x", none)).kind, "limit");
	assert.ok(taken < 8 << 20, `${taken} bytes taken`);

	const silent = await worker(t, () => {});
	const s = await askPython(silent, "x", { ...none, answerMs: 300 });
	assert.deepEqual([s.kind, s.error], ["unavailable", "the Python worker did not answer"]);
	// it goes away while a read that never comes back is open
	const leaves = await worker(t, async (c, line) => { await line(); c.write('r\n?["1","a"]\n'); setTimeout(() => c.destroy(), 100); });
	assert.equal((await askPython(leaves, "x", { read: () => new Promise(() => {}) })).kind, "unavailable");
	// the worker ends the run meanwhile: its reason comes at once, not after the asking side's own limit
	for (const [end, kind] of [["!run", "timeout"], ["!memory", "memory"], ['o["x"]', "protocol"]] as const) {
		const sock = await worker(t, async (c, line) => { await line(); c.write('r\n?["1","a"]\n'); setTimeout(() => c.write(`${end}\n`), 100); });
		const r = await askPython(sock, "x", { read: () => new Promise(() => {}), answerMs: 5000 });
		assert.deepEqual([r.kind, r.reads, r.ms < 90], [kind, ["a"], true], JSON.stringify(r));
	}
	assert.equal((await askPython("/nonexistent/python.sock", "x", none)).kind, "unavailable");
});

test("Pyodide and the Python worker are in no other process, and in the packages of none", () => {
	const banned = /(pyodide(\.mjs)?|python-worker\.ts|python-child\.mjs)$/;
	const own = new Set(["python-worker.ts", "python-child.mjs"]);
	const importsOf = (file: string) => [...readFileSync(file, "utf8").matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)["']([^"']+)["']/gm)].map((m) => m[1]!);
	const files: string[] = [];
	const all = (dir: string) => { for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) { if (e.isDirectory()) all(join(dir, e.name)); else if (/\.(ts|tsx|mjs)$/.test(e.name)) files.push(join(dir, e.name)); } };
	for (const dir of ["server", "client", "app"]) all(dir);
	assert.ok(files.length > 50, `${files.length} files`);
	// stronger than a walk from the entries: no file but the worker's own names them, so no process can reach them
	assert.deepEqual(files.filter((f) => !own.has(f.replace(/^server\//, "")) && importsOf(join(ROOT, f)).some((s) => banned.test(s))), []);

	// the worker's image holds these files alone: each import of theirs is one of them, Node's, or Pyodide for the child
	const docker = readFileSync(join(ROOT, "docker", "Dockerfile"), "utf8");
	const copied = /^COPY codemode-forum\/python\/package\.json (.+) \.\/$/m.exec(docker.slice(docker.indexOf("AS python\n")))![1]!.split(" ").map((f) => f.replace("codemode-forum/", ""));
	assert.deepEqual(copied, ["server/python-worker.ts", "server/python-child.mjs", "server/python-limits.ts", "server/job-users.ts", "server/lines.ts"]);
	for (const f of copied) for (const spec of importsOf(join(ROOT, f))) {
		if (spec.startsWith("node:")) continue;
		if (f === "server/python-child.mjs" && spec === "./pyodide/pyodide.mjs") continue;
		const to = resolve(dirname(join(ROOT, f)), spec);
		assert.ok(spec.startsWith("./") && existsSync(to) && copied.includes(to.slice(ROOT.length)), `${f} imports ${spec}`);
	}

	for (const f of ["package.json", "package-lock.json"]) assert.doesNotMatch(readFileSync(join(ROOT, f), "utf8"), /"(node_modules\/)?pyodide"/, f);
	const pkg = JSON.parse(readFileSync(join(ROOT, "python", "package.json"), "utf8")), lock = JSON.parse(readFileSync(join(ROOT, "python", "package-lock.json"), "utf8"));
	assert.deepEqual(pkg.dependencies, { pyodide: "314.0.8" });
	assert.deepEqual([lock.packages["node_modules/pyodide"].version, lock.packages["node_modules/pyodide"].integrity], ["314.0.8", "sha512-74Wq1kXOC+CCEzAfxuRAO701nAcCMLjf8NrwvWpu8S41dVMXwXmLQ05dYB+F4e46AdnGo0oq7YHSVUpHsoarLQ=="]);
});
