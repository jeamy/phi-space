// In the place of python-child.mjs: a program that has left Python and sends and does what it likes. The first line
// names the case.
import fs from "node:fs";
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const blocking = (call) => { for (;;) try { return call(); } catch (e) { if (e.code !== "EAGAIN") throw e; sleep(2); } };
const put = (s) => { const b = Buffer.from(s); for (let at = 0; at < b.length; ) at += blocking(() => fs.writeSync(1, b, at)); };
const line = () => { let s = ""; const b = Buffer.alloc(65_536); while (!s.includes("\n")) { const n = blocking(() => fs.readSync(0, b)); if (!n) process.exit(0); s += b.toString("utf8", 0, n); } return s; };
const { code } = JSON.parse(line());
const cases = {
	ok: () => put('r\n=["value","1"]\n'),
	silent: () => sleep(1e6),
	"early result": () => put('=["value","1"]\n'),
	"its own end": () => put('r\n!done\n'),
	"a result and an end": () => put('r\n=["value","1"]\n!time\n=["value","2"]\n'),
	"an endless line": () => { put("r\no"); for (;;) put("x".repeat(65_536)); },
	"too many lines": () => { put("r\n"); for (;;) put('o[""]\n'); },
	"too much": () => { put("r\n"); for (;;) put(`o["${"x".repeat(60_000)}"]\n`); },
	"deep nesting": () => put(`r\n=${"[".repeat(60_000)}${"]".repeat(60_000)}\n`),
	"a forged number": () => put('r\n?["7","a"]\n'),
	"two reads at once": () => put('r\n?["1","a"]\n?["2","a"]\n'),
	"a line during a read": () => put('r\n?["1","a"]\no["x"]\n'),
	"a number again": () => { put('r\n?["1","a"]\n'); line(); put('?["1","a"]\n'); },
	// the clock stands still during a read only, and the whole run's goes on
	"computing after a read": () => { put('r\n?["1","a"]\n'); line(); for (;;); },
	"a read without an answer": () => put('r\n?["1","a"]\n'),
	"many slow reads": () => { put("r\n"); for (let n = 1; ; n++) { put(`?["${n}","a"]\n`); line(); } },
	"a native memory bomb": () => { put("r\n"); const held = []; for (;;) held.push(Buffer.alloc(16 << 20, 1)); },
	"an end without a result": () => { put("r\n"); process.exit(0); },
};
cases[code]?.();
sleep(1e6);
