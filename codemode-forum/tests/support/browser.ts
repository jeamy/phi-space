// A browser without a browser for the tests with a sign-in (auth.test.ts, rooms-crypt.test.ts): a cookie jar, our
// origin on every request unless told otherwise, the sign-in at the development provider, the CSRF token.
import assert from "node:assert/strict";
import http from "node:http";
import type { DevIdp } from "./dev-idp.ts";

export const ORIGIN = "http://localhost:4100";
export type Res = { status: number; headers: http.IncomingHttpHeaders; body: string; json?: any };

/** A browser without a browser: a cookie jar, our origin on every request unless told otherwise. */
export class Browser {
	jar = new Map<string, string>();
	csrf = "";
	readonly base: string;
	constructor(base: string) { this.base = base; }
	request(method: string, path: string, o: { body?: unknown; headers?: Record<string, string>; origin?: string | null } = {}): Promise<Res> {
		const u = new URL(path, this.base);
		const body = o.body === undefined ? undefined : JSON.stringify(o.body);
		const headers: Record<string, string> = { ...(body ? { "content-type": "application/json" } : {}), ...(o.origin === null ? {} : { origin: o.origin ?? ORIGIN }), ...(this.jar.size ? { cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...(o.headers ?? {}) };
		return new Promise((ok, fail) => {
			const req = http.request(u, { method, headers }, (res) => {
				let s = "";
				res.on("data", (c) => (s += c));
				res.on("end", () => {
					for (const c of ([] as string[]).concat(res.headers["set-cookie"] ?? [])) {
						const [kv] = c.split(";"); const i = kv!.indexOf("=");
						const k = kv!.slice(0, i), v = kv!.slice(i + 1);
						if (v === "" || /Max-Age=0/.test(c)) this.jar.delete(k); else this.jar.set(k, v);
					}
					let json: unknown; try { json = JSON.parse(s); } catch { /* a page */ }
					ok({ status: res.statusCode ?? 0, headers: res.headers, body: s, json });
				});
			});
			req.on("error", fail);
			req.end(body);
		});
	}
	/** /auth/login, the provider's form as `subject`, the callback; then the session's CSRF token. */
	async signIn(idp: DevIdp, subject: string): Promise<Res> {
		const start = await this.request("GET", "/auth/login");
		assert.equal(start.status, 302);
		const back = new URL(await idp.authorize(new URL(String(start.headers.location)).searchParams, subject));
		const cb = await this.request("GET", back.pathname + back.search);
		const me = await this.request("GET", "/api/me");
		if (me.status === 200) this.csrf = me.json.csrf;
		return cb;
	}
	post(path: string, body: unknown, o: { csrf?: string; origin?: string | null } = {}) {
		return this.request("POST", path, { body, headers: { "x-forum-csrf": o.csrf ?? this.csrf }, ...(o.origin !== undefined ? { origin: o.origin } : {}) });
	}
}

