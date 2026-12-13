// One Python program in Pyodide, started by python-worker.ts as a user without any rights; it ends with the program.
// It reads its input and writes its lines with blocking calls on the two pipes: while Python computes, Node writes
// nothing it has queued, so output would pile up here instead of reaching the worker's limit.
//
// Python can get out of Pyodide (ctypes reaches JavaScript): nothing here is a wall. The container and the user are.
import fs from "node:fs";

// Pyodide 314.0.8 takes the open flags from process.binding("constants"), which --permission refuses: the same public
// constants, and nothing else. To be checked again for every new version.
process.binding = (name) => { if (name !== "constants") throw new Error("refused"); return { fs: fs.constants }; };

// (the pipes may be set not to block: then the call is made again)
const blocking = (call) => {
	for (;;) try { return call(); } catch (e) {
		if (e.code !== "EAGAIN") throw e;
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
	}
};
const put = (tag, value) => {
	const line = Buffer.from(tag + (value === undefined ? "" : JSON.stringify(value)) + "\n");
	for (let at = 0; at < line.length; ) at += blocking(() => fs.writeSync(1, line, at));
};
let rest = Buffer.alloc(0);
/** The next line of the input; the process ends with the input. */
const next = () => {
	const parts = [rest];
	for (;;) {
		const last = parts.at(-1), nl = last.indexOf(10);
		if (nl >= 0) {
			rest = last.subarray(nl + 1);
			parts[parts.length - 1] = last.subarray(0, nl);
			return JSON.parse(Buffer.concat(parts).toString("utf8"));
		}
		const chunk = Buffer.alloc(65_536), n = blocking(() => fs.readSync(0, chunk));
		if (n === 0) process.exit(0);
		parts.push(chunk.subarray(0, n));
	}
};

// the output: the beginning at once, so that a program that is ended has shown it, the rest in larger pieces
const utf8 = new TextDecoder();
let held = "", shown = 0, pieces = 0;
const flush = () => { if (held) { put("o", [held]); shown += held.length; pieces++; held = ""; } };
const write = (bytes) => {
	held += utf8.decode(bytes, { stream: true });
	if (held.length >= 8192 || (shown < 4000 && pieces < 200)) flush();
	return bytes.length;
};

let reads = 0;
/** A file's text, or the reason there is none, as Python gets it: [true, text] or [false, reason]. */
const read = (path) => {
	flush();
	const id = String(++reads);
	put("?", [id, String(path).slice(0, 300)]);
	const a = next();
	return JSON.stringify(a.id === id && typeof a.text === "string" ? [true, a.text] : [false, String(a.error ?? "no answer").slice(0, 300)]);
};

const HARNESS = `
def _make(ask):
    import ast, json, sys, traceback, unittest
    from pyodide.code import eval_code_async
    NAME = "program.py"

    async def read(path):
        """The whole text of a file of the task's sources."""
        ok, text = json.loads(ask(str(path)))
        if not ok:
            raise OSError(text)
        return text

    async def run(code):
        space = {"__name__": "__main__", "read": read}

        def run_tests(*cases):
            """Runs unittest test cases (all of the program's if none is given): the counts and what failed."""
            if not cases:
                cases = [v for v in list(space.values()) if isinstance(v, type) and issubclass(v, unittest.TestCase) and v.__module__ == "__main__"]
            suite = unittest.TestSuite(unittest.defaultTestLoader.loadTestsFromTestCase(c) for c in cases)
            got = unittest.TestResult()
            suite.run(got)
            def short(pairs):
                return [{"test": t.id()[:200], "message": m.strip().splitlines()[-1][:300]} for t, m in pairs[:20]]
            return {"ok": got.wasSuccessful() and got.testsRun > 0, "run": got.testsRun, "skipped": len(got.skipped),
                    "failed": len(got.failures), "errors": len(got.errors), "unexpected": len(got.unexpectedSuccesses),
                    "failures": short(got.failures + got.errors)}

        space["run_tests"] = run_tests
        try:
            value = await eval_code_async(code, globals=space, filename=NAME)
        except BaseException as e:
            frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == NAME][-5:]
            lines = ["  line %s, in %s" % (f.lineno, f.name) for f in frames]
            if isinstance(e, SyntaxError) and e.filename == NAME:
                lines.append("  line %s" % e.lineno)
            said = e.msg if isinstance(e, SyntaxError) else str(e)
            return json.dumps(["error", "\\n".join([("%s: %s" % (type(e).__name__, said))[:600], *lines])[:1200]])
        try:
            return json.dumps(["value", json.dumps(value, ensure_ascii=False, allow_nan=False)])
        except BaseException as e:
            return json.dumps(["result", ("its result cannot be written as JSON: %s" % e)[:300]])
        finally:
            sys.stdout.flush()
            sys.stderr.flush()

    return run
_make
`;

const { loadPyodide } = await import("./pyodide/pyodide.mjs");
// (an empty jsglobals closes the direct ways to JavaScript, not all of them)
const py = await loadPyodide({ indexURL: new URL("./pyodide/", import.meta.url).pathname, jsglobals: Object.create(null) });
py.setStdout({ write });
py.setStderr({ write });
py.setStdin({ error: true });
const run = py.runPython(HARNESS, { globals: py.toPy({}) })(read);
put("r");
const { code } = next();
let result;
try { result = JSON.parse(await run(code)); } catch (e) { result = ["error", String(e?.message ?? e).trim().slice(-600)]; }
flush();
// a result too large for a line goes as that message, with its size
if (result[0] === "value" && Buffer.byteLength(result[1]) > 65_536) result = ["result", `its result has ${Buffer.byteLength(result[1])} bytes, too many`];
put("=", result);
next(); // the worker ends this process
