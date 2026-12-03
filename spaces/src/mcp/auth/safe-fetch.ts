// Fetching foreign documents (CIMD, `jwks_uri`) with SSRF protection (docs/mcp-contract.en.md, section 5), as the
// template's safeFetch.ts: `https` only, no credentials in the address, the address actually connected checked (an
// own `lookup`, so no DNS rebinding between check and connection), redirects to the same host only and checked again,
// limits on size and time, a neutral user agent.
import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

export type FetchReason = "url" | "address" | "redirect" | "size" | "time" | "status" | "network" | "format";

export class SafeFetchError extends Error {
	readonly reason: FetchReason;
	constructor(reason: FetchReason, message: string) { super(message); this.reason = reason; this.name = "SafeFetchError"; }
}

const blockedV4 = new BlockList();
for (const [net, prefix] of [
	["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
	["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
	["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blockedV4.addSubnet(net, prefix, "ipv4");

const blockedV6 = new BlockList();
for (const [net, prefix] of [
	["::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 32], ["2001:db8::", 32], ["2002::", 16],
	["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
] as const) blockedV6.addSubnet(net, prefix, "ipv6");

/** The eight 16-bit groups of an IPv6 address (canonical through `URL`). */
function groupsV6(ip: string): number[] | null {
	let canonical: string;
	try { canonical = new URL(`http://[${ip}]`).hostname.slice(1, -1); } catch { return null; }
	const [front, back] = canonical.split("::") as [string, string | undefined];
	const a = front ? front.split(":") : [], b = back ? back.split(":") : [];
	const missing = canonical.includes("::") ? 8 - a.length - b.length : 0;
	const all = [...a, ...Array<string>(missing).fill("0"), ...b].map((g) => parseInt(g, 16));
	return all.length === 8 && all.every((g) => Number.isInteger(g)) ? all : null;
}

/**
 * Whether an address is private, local, reserved or otherwise not public. IPv4 inside IPv6 (`::ffff:…`, NAT64
 * `64:ff9b::/96`) is checked as IPv4; invalid addresses count as blocked.
 */
export function addressBlocked(address: string): boolean {
	const ip = address.split("%")[0] ?? "";
	const kind = isIP(ip);
	if (kind === 4) return blockedV4.check(ip, "ipv4");
	if (kind !== 6) return true;
	const g = groupsV6(ip);
	if (!g) return true;
	const embedded = (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff)
		|| (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0);
	if (embedded) return blockedV4.check(`${g[6]! >> 8}.${g[6]! & 0xff}.${g[7]! >> 8}.${g[7]! & 0xff}`, "ipv4");
	return blockedV6.check(ip, "ipv6");
}

export type ResolvedAddress = { address: string; family: 4 | 6 };
export type Resolver = (host: string) => Promise<readonly ResolvedAddress[]>;

export const dnsResolver: Resolver = async (host) =>
	(await dnsLookup(host, { all: true, verbatim: true })).map((a) => ({ address: a.address, family: a.family === 6 ? 6 : 4 }));

/** The `lookup` of the connection: resolves, refuses when any address is blocked, hands on checked addresses only. */
export function safeLookup(resolver: Resolver): LookupFunction {
	return ((hostname: string, options: { family?: number | string; all?: boolean }, callback: (...a: unknown[]) => void) => {
		resolver(hostname).then((list) => {
			if (list.length === 0) throw new SafeFetchError("network", `${hostname}: no address`);
			for (const a of list) if (addressBlocked(a.address)) throw new SafeFetchError("address", `${hostname}: address not public`);
			const family = options.family === "IPv4" ? 4 : options.family === "IPv6" ? 6 : Number(options.family ?? 0);
			const fitting = family === 4 || family === 6 ? list.filter((a) => a.family === family) : [...list];
			const first = fitting[0];
			if (!first) throw new SafeFetchError("network", `${hostname}: no address of family ${family}`);
			if (options.all) callback(null, fitting.map((a) => ({ address: a.address, family: a.family })));
			else callback(null, first.address, first.family);
		}).catch((e: unknown) => callback(e));
	}) as unknown as LookupFunction;
}

export type TransportResponse = { status: number; header(name: string): string | null; body: AsyncIterable<Uint8Array>; cancel(): void };

/** One HTTPS request without redirects; it must use `lookup` for the connection. */
export type Transport = (url: URL, o: { lookup: LookupFunction; signal: AbortSignal; headers: Record<string, string> }) => Promise<TransportResponse>;

/** The transport over `node:https`: no agent (no reused connection), the own `lookup`. */
export const httpsTransport: Transport = (url, o) => new Promise((resolve, reject) => {
	const req = httpsRequest(url, { method: "GET", headers: o.headers, lookup: o.lookup, agent: false, signal: o.signal }, (res) => {
		resolve({
			status: res.statusCode ?? 0,
			header: (name) => { const v = res.headers[name.toLowerCase()]; return Array.isArray(v) ? v.join(", ") : (v ?? null); },
			body: res,
			cancel: () => res.destroy(),
		});
	});
	req.on("error", reject);
	req.end();
});

export type SafeFetchOptions = {
	/** 64 KB by default */
	maxBytes?: number;
	/** the whole fetch with its redirects; 5000 ms by default */
	timeMs?: number;
	/** same host only; 3 by default */
	maxRedirects?: number;
	userAgent?: string;
	resolver?: Resolver;
	transport?: Transport;
};

export type SafeFetchResult = { url: string; header(name: string): string | null; text: string };

export const FETCH_DEFAULTS = { maxBytes: 64 * 1024, timeMs: 5000, maxRedirects: 3, userAgent: "phi-spaces-mcp/0.1" } as const;

/** Checks an address to fetch: `https`, no credentials, IP literals public only. */
export function checkFetchUrl(value: string | URL): URL {
	let url: URL;
	try { url = new URL(value); } catch { throw new SafeFetchError("url", "URL invalid"); }
	if (url.protocol !== "https:") throw new SafeFetchError("url", "https only");
	if (url.username || url.password) throw new SafeFetchError("url", "URL with credentials");
	const host = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
	// nobody resolves an IP literal: `lookup` is not called for it
	if (isIP(host) && addressBlocked(host)) throw new SafeFetchError("address", "address not public");
	return url;
}

async function readBody(r: TransportResponse, maxBytes: number): Promise<string> {
	const length = Number(r.header("content-length"));
	if (Number.isFinite(length) && length > maxBytes) { r.cancel(); throw new SafeFetchError("size", `answer larger than ${maxBytes} bytes`); }
	const parts: Uint8Array[] = [];
	let sum = 0;
	for await (const part of r.body) {
		sum += part.byteLength;
		if (sum > maxBytes) { r.cancel(); throw new SafeFetchError("size", `answer larger than ${maxBytes} bytes`); }
		parts.push(part);
	}
	return Buffer.concat(parts).toString("utf8");
}

/** Fetches a document under every rule; throws `SafeFetchError` with its `reason`; only status 200 counts. */
export async function safeFetch(value: string | URL, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
	const maxBytes = options.maxBytes ?? FETCH_DEFAULTS.maxBytes, timeMs = options.timeMs ?? FETCH_DEFAULTS.timeMs;
	const maxRedirects = options.maxRedirects ?? FETCH_DEFAULTS.maxRedirects;
	const transport = options.transport ?? httpsTransport;
	const lookup = safeLookup(options.resolver ?? dnsResolver);
	const headers = { "user-agent": options.userAgent ?? FETCH_DEFAULTS.userAgent, accept: "application/json" };

	const start = checkFetchUrl(value);
	const control = new AbortController();
	const clock = setTimeout(() => control.abort(), timeMs);
	const timeError = () => new SafeFetchError("time", `fetch took longer than ${timeMs} ms`);
	const expired = new Promise<never>((_, reject) => control.signal.addEventListener("abort", () => reject(timeError()), { once: true }));
	expired.catch(() => undefined);
	try {
		let url = start;
		for (let step = 0; ; step++) {
			let r: TransportResponse;
			try {
				r = await Promise.race([transport(url, { lookup, signal: control.signal, headers }), expired]);
			} catch (e) {
				if (e instanceof SafeFetchError) throw e;
				if (control.signal.aborted) throw timeError();
				const cause = (e as { cause?: unknown })?.cause;
				if (cause instanceof SafeFetchError) throw cause;
				throw new SafeFetchError("network", "connection failed");
			}
			if ([301, 302, 303, 307, 308].includes(r.status)) {
				r.cancel();
				const target = r.header("location");
				if (!target) throw new SafeFetchError("redirect", "redirect without a target");
				if (step >= maxRedirects) throw new SafeFetchError("redirect", "too many redirects");
				let next: URL;
				try { next = checkFetchUrl(new URL(target, url)); } catch (e) {
					throw e instanceof SafeFetchError && e.reason === "address" ? e : new SafeFetchError("redirect", "redirect target invalid");
				}
				if (next.host !== start.host) throw new SafeFetchError("redirect", "redirect to another host");
				url = next;
				continue;
			}
			if (r.status !== 200) { r.cancel(); throw new SafeFetchError("status", `status ${r.status}`); }
			const text = await Promise.race([readBody(r, maxBytes), expired]);
			return { url: url.href, header: r.header, text };
		}
	} finally {
		clearTimeout(clock);
		if (!control.signal.aborted) control.abort();
	}
}

/** As `safeFetch`, expecting a JSON object. */
export async function safeFetchJson(value: string | URL, options: SafeFetchOptions = {}): Promise<{ url: string; header(name: string): string | null; json: Record<string, unknown> }> {
	const r = await safeFetch(value, options);
	let json: unknown;
	try { json = JSON.parse(r.text); } catch { throw new SafeFetchError("format", "not JSON"); }
	if (!json || typeof json !== "object" || Array.isArray(json)) throw new SafeFetchError("format", "not a JSON object");
	return { url: r.url, header: r.header, json: json as Record<string, unknown> };
}
