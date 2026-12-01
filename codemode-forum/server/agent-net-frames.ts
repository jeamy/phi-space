// The frames of spaces-files' network adapter (server/agent-net.ts, client/agent-net-client.ts): phi-spaces' socket
// frames, a u32 length, a u32 call id and UTF-8 JSON, here inside TLS. A module with no imports, so a host that keeps
// a copy of the client (codemode-forum, checks/shared-copies.test.mjs) keeps a copy of this too.
const HEADER = 8;
export function encodeFrame(id: number, text: string): Buffer {
	const body = Buffer.from(text, "utf8");
	const out = Buffer.allocUnsafe(HEADER + body.length);
	out.writeUInt32BE(body.length, 0);
	out.writeUInt32BE(id, 4);
	body.copy(out, HEADER);
	return out;
}
/** Whole frames out of a byte stream; more than `max` announced bytes is a protocol violation (it throws). The chunks
 *  of a frame are kept apart and joined once it is whole: joining at every chunk copied a large frame sent in small
 *  pieces again and again, quadratic and before any sign-in (code audit 2.1 S6). */
export class FrameReader {
	#chunks: Buffer[] = [];
	#held = 0;
	readonly max: number;
	constructor(max: number) { this.max = max; }
	push(chunk: Buffer, onFrame: (id: number, text: string) => void): void {
		if (chunk.length === 0) return;
		this.#chunks.push(chunk);
		this.#held += chunk.length;
		for (;;) {
			if (this.#held < HEADER) return;
			const head = this.#chunks[0]!.length >= HEADER ? this.#chunks[0]! : this.#join();
			const n = head.readUInt32BE(0);
			if (n > this.max) throw new Error(`frame of ${n} bytes exceeds the limit of ${this.max}`);
			if (this.#held < HEADER + n) return;
			const buf = this.#chunks[0]!.length >= HEADER + n ? this.#chunks[0]! : this.#join();
			const id = buf.readUInt32BE(4), text = buf.subarray(HEADER, HEADER + n).toString("utf8");
			const rest = buf.subarray(HEADER + n);
			this.#chunks.shift();
			if (rest.length) this.#chunks.unshift(rest);
			this.#held -= HEADER + n;
			onFrame(id, text);
		}
	}
	/** The held chunks as one, kept as the first. */
	#join(): Buffer {
		const one = Buffer.concat(this.#chunks, this.#held);
		this.#chunks = [one];
		return one;
	}
}
