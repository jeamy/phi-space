// Small HTTP helpers of the authorization server: JSON answers that are never cached, and bodies read up to a limit.

export const NO_CACHE = { "cache-control": "no-store", pragma: "no-cache" };

export function jsonResponse(status: number, body: unknown, extra: Record<string, string> = {}): Response {
	return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...NO_CACHE, ...extra } });
}

export const emptyResponse = (status: number, extra: Record<string, string> = {}) => new Response(null, { status, headers: { ...NO_CACHE, ...extra } });

/** The body up to `max` bytes, also without `Content-Length` (chunked); larger: null. */
export async function readAtMost(request: Request, max: number): Promise<string | null> {
	const length = Number(request.headers.get("content-length"));
	if (Number.isFinite(length) && length > max) return null;
	if (!request.body) return "";
	const reader = request.body.getReader(), parts: Uint8Array[] = [];
	let sum = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		sum += value.byteLength;
		if (sum > max) { await reader.cancel().catch(() => {}); return null; }
		parts.push(value);
	}
	return Buffer.concat(parts).toString("utf8");
}
