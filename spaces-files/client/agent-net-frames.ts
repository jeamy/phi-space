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
/** Whole frames out of a byte stream; more than `max` announced bytes is a protocol violation (it throws). */
export class FrameReader {
	#buf: Buffer = Buffer.alloc(0);
	readonly max: number;
	constructor(max: number) { this.max = max; }
	push(chunk: Buffer, onFrame: (id: number, text: string) => void): void {
		this.#buf = this.#buf.length === 0 ? chunk : Buffer.concat([this.#buf, chunk]);
		for (;;) {
			if (this.#buf.length < HEADER) return;
			const n = this.#buf.readUInt32BE(0);
			if (n > this.max) throw new Error(`frame of ${n} bytes exceeds the limit of ${this.max}`);
			if (this.#buf.length < HEADER + n) return;
			const id = this.#buf.readUInt32BE(4), text = this.#buf.subarray(HEADER, HEADER + n).toString("utf8");
			this.#buf = this.#buf.subarray(HEADER + n);
			onFrame(id, text);
		}
	}
}
