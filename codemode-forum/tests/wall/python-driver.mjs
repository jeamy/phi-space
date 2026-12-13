// The asking side in a container of its own, as the sandbox process is (python.ts starts it): runs askPython for each
// line { n, code, files?, slow?, never?, leave? } of its input, several at a time, and prints { n, result, rss }.
import { createInterface } from "node:readline";
import { askPython } from "/opt/phi-spaces/codemode-forum/server/python-ask.ts";

const SOCKET = "/run/python/python.sock";
for await (const line of createInterface({ input: process.stdin })) {
	const job = JSON.parse(line);
	const read = async (path) => {
		if (job.never) await new Promise(() => {});
		if (job.slow) await new Promise((r) => setTimeout(r, job.slow));
		if (!Object.hasOwn(job.files ?? {}, path)) throw new Error(`no file ${path}`);
		return job.files[path];
	};
	void askPython(SOCKET, job.code, { read, ...(job.leave ? { answerMs: job.leave } : {}) }).then((result) => console.log(JSON.stringify({ n: job.n, result, rss: Math.round(process.memoryUsage().rss / 1048576) })));
}
