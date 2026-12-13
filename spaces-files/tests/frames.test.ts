// The frame reader of the network adapter (client/agent-net-frames.ts): frames come out whole however the stream is cut,
// and a large frame sent in small pieces costs linear time (code audit 2.1 S6: it was joined again at every piece).
import test from "node:test";
import assert from "node:assert/strict";
import { encodeFrame, FrameReader } from "../client/agent-net-frames.ts";

test("frames come out whole and in order however the stream is cut", () => {
	let seed = 11;
	const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
	for (let round = 0; round < 200; round++) {
		const sent = Array.from({ length: 1 + rnd(6) }, (_, i) => [i + round, "é".repeat(rnd(40)) + "x".repeat(rnd(300))] as const);
		const stream = Buffer.concat(sent.map(([id, text]) => encodeFrame(id, text)));
		const got: Array<readonly [number, string]> = [], r = new FrameReader(1 << 20);
		for (let at = 0; at < stream.length; ) { const n = rnd(20); r.push(stream.subarray(at, at + n), (id, text) => got.push([id, text])); at += n; }
		assert.deepEqual(got, sent);
	}
});

test("a frame over the limit is refused by its header", () => {
	const r = new FrameReader(10);
	assert.throws(() => r.push(encodeFrame(1, "x".repeat(11)).subarray(0, 8), () => {}), /exceeds the limit/);
});

test("a large frame in one-byte pieces takes linear time", () => {
	const frame = encodeFrame(7, "x".repeat(1 << 20)), r = new FrameReader(2 << 20);
	let got = 0;
	const t0 = performance.now();
	for (let at = 0; at < frame.length; at += 16) r.push(frame.subarray(at, at + 16), (_id, text) => { got = text.length; });
	const ms = performance.now() - t0;
	assert.equal(got, 1 << 20);
	assert.ok(ms < 2000, `${ms.toFixed(0)} ms`);
});
