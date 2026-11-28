// A copy of spaces-files/client/agent-net-frames.ts (checks/shared-copies.test.mjs): the frames of spaces-files'
// network adapter, for the forum's sources process as a TLS agent host (docs/forum-seite-plan-2026-11-26.en.md,
// phase 12). Change both together.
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
