/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// The consent page (docs/forum-seite-plan-2026-11-26.en.md, section 7, decision 6): an application names its agent
// (host and agent ID) and the folders it asks for in the address; the person signed in sees them, unticks or adds, and
// grants with one call (consentAgent), which gives all of them or none. Refusing writes nothing. The address only
// proposes: what is granted is what the person ticks, on folders the service finds them owner of. A missing folder the
// agent is to edit is made only on the person's click, with their own rights, apart from the grant (client/folders.ts):
// it stays even when they refuse. Read on a whole workspace, without which the agent does not reach a folder in it, is
// proposed unticked.
import { canMake, grantsOf, holdsRoot, lookAt, makeFolders, readBelowRoot, unreached, withRoots, type Ask, type Look, type Reply } from "../client/folders.ts";
import { onLang, t } from "./i18n.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search);
const tenant = q.get("tenant") ?? "", host = q.get("host") ?? "", agent = q.get("agent") ?? "";
/** `ws` or `ws/a/b`: a workspace name has no slash, so the first one ends it. */
const folderOf = (v: string, relation: Ask["relation"]): Ask => {
	const i = v.indexOf("/");
	return { workspace: i < 0 ? v : v.slice(0, i), path: i < 0 ? "" : v.slice(i + 1).replace(/^\/+|\/+$/g, ""), relation, on: true };
};
let asks: Ask[] = [...q.getAll("viewer").map((v) => folderOf(v, "viewer")), ...q.getAll("editor").map((v) => folderOf(v, "editor"))].filter((a) => a.workspace);
let csrf = "";
let done = false, making = false, made = false;
/** Set when the page said that the agent would reach nothing in a workspace: a second Grant grants anyway (a group
 *  may let it read there). Any change of the ticks clears it. */
let warned = false;
/** What was found of each folder, by its name, and the workspaces whose root the agent holds already. */
const looks = new Map<string, Look>(), held = new Set<string>(), asked = new Set<string>();

let said: [string, Record<string, string>] = ["", {}];
const say = (key: string, vars: Record<string, string> = {}) => { said = [key, vars]; $("link-state").textContent = t(key, vars); };
const nameOf = (a: Ask) => (a.path ? `${a.workspace}/${a.path}` : a.workspace);

async function call<T>(op: string, args: Record<string, unknown>): Promise<Reply<T>> {
	const body = JSON.stringify({ op, args });
	const send = () => fetch("/api/call", { method: "POST", headers: { "content-type": "application/json", "x-files-csrf": csrf }, body });
	let res = await send();
	// a 403 is the adapter's origin or CSRF check (a token from before a restart of the service): the same call once more
	// with a fresh token, as the main page does (a consent keeps its operation ID, so it still applies once)
	if (res.status === 403) {
		const r = await fetch("/api/session");
		if (r.ok) { csrf = ((await r.json()) as { value: { csrf: string } }).value.csrf; res = await send(); }
	}
	return await res.json() as Reply<T>;
}

/** Looks at every folder and workspace not looked at yet (all of them with `again`), then draws. Writes nothing. */
async function look(again = false): Promise<void> {
	if (again) { looks.clear(); asked.clear(); }
	for (const a of [...asks]) {
		try {
			if (!looks.has(nameOf(a))) looks.set(nameOf(a), await lookAt(call, a));
			if (a.path && !asked.has(a.workspace)) { asked.add(a.workspace); if (await holdsRoot(call, a.workspace, agent)) held.add(a.workspace); else held.delete(a.workspace); }
		} catch { /* no answer: nothing is said of it, and the grant says what is wrong */ }
	}
	draw();
}

/** Makes the missing levels of one folder, on the person's click. */
async function make(a: Ask, paths: string[]): Promise<void> {
	if (making || done) return;
	making = true;
	draw();
	let r: Awaited<ReturnType<typeof makeFolders>> | null = null;
	try { r = await makeFolders(call, a.workspace, paths); } catch { /* no answer: looked at again below */ }
	if (r?.made.length) made = true;
	making = false;
	await look(true);
	const now = looks.get(nameOf(a));
	if (now?.is === "there") say("link.made", { name: nameOf(a) });
	else say("link.notMade", { name: r?.failed ? `${a.workspace}/${r.failed.path}` : nameOf(a), why: r?.failed?.why ?? (r ? t("link.taken") : t("link.noAnswer")) });
}

/** What is said of a folder below its name, with the button that makes a missing one. */
function note(a: Ask): HTMLElement | null {
	const l = looks.get(nameOf(a));
	const p = document.createElement("p");
	p.className = "consent-note";
	if (a.extra) { p.textContent = t("link.rootWhy", { ws: a.workspace }); return p; }
	if (l?.is === "there" && a.on) {
		const below = readBelowRoot(asks, looks, held);
		if (below.covered.includes(a)) { p.textContent = t("link.covered", { ws: a.workspace }); return p; }
		if (below.alone.includes(a)) { p.textContent = t("link.alone", { ws: a.workspace }); return p; }
	}
	if (!l || l.is === "there") return null;
	p.textContent = l.is === "noWorkspace" ? t("link.noWs", { ws: a.workspace }) : l.is === "refused" ? t("link.noFolder", { why: l.why })
		: canMake(a, l) ? t("link.missing", { paths: l.paths.map((x) => `${a.workspace}/${x}`).join(", ") }) : t("link.absent");
	if (!canMake(a, l) || done) return p;
	const b = document.createElement("button");
	b.type = "button";
	b.className = "consent-make";
	b.textContent = t("link.make");
	b.title = t("tip.link.make");
	b.setAttribute("aria-label", `${t("link.make")}: ${nameOf(a)}`);
	b.disabled = making;
	b.onclick = () => void make(a, l.paths);
	const box = document.createElement("div");
	box.append(p, b);
	return box;
}

function draw(): void {
	asks = withRoots(asks, held);
	$("link-asks").textContent = t("link.asks", { agent, host });
	const ul = $("link-grants");
	ul.replaceChildren();
	for (const a of asks) {
		const li = document.createElement("li");
		const label = document.createElement("label");
		const box = document.createElement("input");
		box.type = "checkbox";
		box.checked = a.on;
		box.disabled = done;
		box.onchange = () => { a.on = box.checked; warned = false; draw(); };
		const what = document.createElement("span");
		what.textContent = ` ${nameOf(a)}: ${t(a.relation === "viewer" ? "link.viewer" : "link.editor")}`;
		label.append(box, what);
		li.append(label);
		const n = note(a);
		if (n) li.append(n);
		ul.append(li);
	}
	if (!asks.length) { const li = document.createElement("li"); li.textContent = t("link.none"); ul.append(li); }
	const lost = unreached(asks, held);
	$("link-reach").hidden = !lost.length || done;
	$("link-reach").textContent = lost.length ? t("link.reach", { ws: lost.join(", ") }) : "";
	for (const id of ["link-yes", "link-no", "link-addbtn"]) $<HTMLButtonElement>(id).disabled = done || making;
}

async function start(): Promise<void> {
	const here = `${location.pathname}${location.search}`;
	const signIn = (key: string) => {
		say(key, { tenant });
		const a = $<HTMLAnchorElement>("link-signin-a");
		a.href = `/auth/login?${new URLSearchParams({ ...(tenant ? { tenant } : {}), next: here })}`;
		$("link-signin").hidden = false;
	};
	if (!host || !agent) { say("link.bad"); return; }
	const r = await fetch("/api/session");
	if (r.status === 401) { signIn("link.signin"); return; }
	const s = await r.json() as Reply<{ tenantId: string; actor: { kind: string; id: string }; csrf: string }>;
	if (!s.ok) { say("link.failed", { why: s.error.message }); return; }
	csrf = s.value.csrf;
	$("who").textContent = `${s.value.actor.id} in ${s.value.tenantId}`;
	if (tenant && s.value.tenantId !== tenant) { signIn("link.otherTenant"); return; }
	const ws = await call<string[]>("workspaces", {});
	if (ws.ok) $("link-dl").replaceChildren(...ws.value.filter((w) => !w.startsWith("@")).map((w) => Object.assign(document.createElement("option"), { value: w })));
	say("link.question");
	$("link-form").hidden = false;
	draw();
	await look();
}

$("link-addbtn").onclick = () => {
	const w = $<HTMLInputElement>("link-ws").value.trim();
	if (!w) return;
	asks.push({ ...folderOf(`${w}/${$<HTMLInputElement>("link-path").value.trim()}`, $<HTMLSelectElement>("link-rel").value as Ask["relation"]) });
	$<HTMLInputElement>("link-ws").value = "";
	$<HTMLInputElement>("link-path").value = "";
	draw();
	void look();
};
$("link-no").onclick = () => { done = true; draw(); say(made ? "link.refusedMade" : "link.refused"); };
$("link-form").onsubmit = async (e) => {
	e.preventDefault();
	const on = asks.filter((a) => a.on);
	if (!on.length) { say("link.pick"); return; }
	const first = on.find((a) => canMake(a, looks.get(nameOf(a))));
	if (first) { say("link.makeFirst", { name: nameOf(first) }); return; }
	// read below a workspace's root is granted only on a restricted folder; where the root is ticked it is given by it
	const alone = readBelowRoot(asks, looks, held).alone[0];
	if (alone) { say("link.aloneFirst", { name: nameOf(alone), ws: alone.workspace }); return; }
	const grants = grantsOf(asks, looks, held);
	const lost = unreached(grants, held);
	if (lost.length && !warned) { warned = true; say("link.reachFirst", { ws: lost.join(", ") }); return; }
	$<HTMLButtonElement>("link-yes").disabled = true;
	try {
		const id = await call<string[]>("issueOperationIds", { count: 1 });
		if (!id.ok) { say("link.failed", { why: id.error.message }); return; }
		const r = await call<{ status: string; actorId: string }>("consentAgent", { host, agentId: agent, grants: grants.map((a) => ({ workspace: a.workspace, path: a.path || ".", relation: a.relation })), operationId: id.value[0] });
		if (!r.ok) { say("link.failed", { why: r.error.message }); return; }
		done = true;
		draw();
		say(r.value.status === "unchanged" ? "link.unchanged" : "link.granted", { agent: r.value.actorId });
	} catch { say("link.failed", { why: t("link.lost") }); }
	finally { if (!done) $<HTMLButtonElement>("link-yes").disabled = false; }
};

onLang(() => { if (said[0]) say(...said); if (!$("link-form").hidden) draw(); });
void start();
