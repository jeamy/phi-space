// What a Python run may use, on both sides of the worker's socket (python-worker.ts, python-ask.ts).
const num = (name: string, fallback: number, min: number, max: number) => {
	const n = Number(process.env[name] || fallback);
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** The worker's own, from its container's environment; nothing that comes over the socket changes them.
 *  `startMs`: until Python is ready. `ms`: computing, without the waits for `read`. `runMs`: all of it together. */
export const workerLimits = () => ({
	startMs: num("FORUM_PYTHON_START_MS", 15_000, 1000, 60_000),
	ms: num("FORUM_PYTHON_MS", 5000, 100, 60_000),
	runMs: num("FORUM_PYTHON_RUN_MS", 60_000, 1000, 120_000),
});

/** What the program's side may send: a line, all lines, their number. */
export const FROM_PROGRAM = { line: 131_072, all: 1_048_576, count: 2000 };
/** What the asking side may send: the program and the answers to `read`, all together. */
export const TO_PROGRAM = 8_388_608;
