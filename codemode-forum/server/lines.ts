// The lines a script's VM sends (script-runner.ts): whatever runs in the VM's child decides what comes, so a line and
// all lines together are bounded while they are read, and nothing is read ahead of who asks for the next line.
import type { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";

export const LINE_LIMITS = { line: 1_048_576, all: 8_388_608, count: 10_000 };

/** The lines of `stream`, in order, until it ends or fails; past a limit it stops and calls `over` with the reason. */
export async function* boundedLines(stream: Readable, over: (why: string) => void, lim = LINE_LIMITS): AsyncGenerator<string> {
	const utf8 = new StringDecoder("utf8");
	let held: string[] = [], size = 0, all = 0, count = 0;
	try {
		for await (const chunk of stream as AsyncIterable<Buffer>) {
			all += chunk.length;
			if (all > lim.all) return over(`the script sent more than ${lim.all} bytes`);
			const pieces = utf8.write(chunk).split("\n");
			for (let i = 0; i < pieces.length; i++) {
				size += Buffer.byteLength(pieces[i]!);
				if (size > lim.line) return over(`the script sent more than ${lim.line} bytes at once`);
				held.push(pieces[i]!);
				if (i === pieces.length - 1) break;
				if (++count > lim.count) return over(`the script sent more than ${lim.count} messages`);
				const line = held.join("");
				held = []; size = 0;
				yield line;
			}
		}
	} catch { /* closed under the reader: there are no more lines */ }
}
