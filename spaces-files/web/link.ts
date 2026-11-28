/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
// The consent page (docs/forum-seite-plan-2026-11-26.en.md, section 7, decision 6): an application names its agent
// (host and agent ID) and the folders it asks for in the address; the person signed in sees them, unticks or adds, and
// grants with one call (consentAgent), which gives all of them or none. Refusing writes nothing. The address only
// proposes: what is granted is what the person ticks, on folders the service finds them owner of.
import { onLang, t } from "./i18n.ts";

type Reply<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } };
type Ask = { workspace: string; path: string; relation: "viewer" | "editor"; on: boolean };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search);
const tenant = q.get("tenant") ?? "", host = q.get("host") ?? "", agent = q.get("agent") ?? "";
/** `ws` or `ws/a/b`: a workspace name has no slash, so the first one ends it. */
const folderOf = (v: string, relation: Ask["relation"]): Ask => {
	const i = v.indexOf("/");
	return { workspace: i < 0 ? v : v.slice(0, i), path: i < 0 ? "" : v.slice(i + 1).replace(/^\/+|\/+$/g, ""), relation, on: true };
};
const asks: Ask[] = [...q.getAll("viewer").map((v) => folderOf(v, "viewer")), ...q.getAll("editor").map((v) => folderOf(v, "editor"))].filter((a) => a.workspace);
let csrf = "";
let done = false;

let said: [string, Record<string, string>] = ["", {}];
const say = (key: string, vars: Record<string, string> = {}) => { said = [key, vars]; $("link-state").textContent = t(key, vars); };
const nameOf = (a: Ask) => (a.path ? `${a.workspace}/${a.path}` : a.workspace);

async function call<T>(op: string, args: Record<string, unknown>): Promise<Reply<T>> {
	const res = await fetch("/api/call", { method: "POST", headers: { "content-type": "application/json", "x-files-csrf": csrf }, body: JSON.stringify({ op, args }) });
	return await res.json() as Reply<T>;
}

function draw(): void {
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
		box.onchange = () => { a.on = box.checked; };
		const what = document.createElement("span");
		what.textContent = ` ${nameOf(a)}: ${t(a.relation === "viewer" ? "link.viewer" : "link.editor")}`;
		label.append(box, what);
		li.append(label);
		ul.append(li);
	}
	if (!asks.length) { const li = document.createElement("li"); li.textContent = t("link.none"); ul.append(li); }
	for (const id of ["link-yes", "link-no", "link-addbtn"]) $<HTMLButtonElement>(id).disabled = done;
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
}

$("link-addbtn").onclick = () => {
	const w = $<HTMLInputElement>("link-ws").value.trim();
	if (!w) return;
	asks.push({ ...folderOf(`${w}/${$<HTMLInputElement>("link-path").value.trim()}`, $<HTMLSelectElement>("link-rel").value as Ask["relation"]) });
	$<HTMLInputElement>("link-ws").value = "";
	$<HTMLInputElement>("link-path").value = "";
	draw();
};
$("link-no").onclick = () => { done = true; draw(); say("link.refused"); };
$("link-form").onsubmit = async (e) => {
	e.preventDefault();
	const on = asks.filter((a) => a.on);
	if (!on.length) { say("link.pick"); return; }
	$<HTMLButtonElement>("link-yes").disabled = true;
	try {
		const id = await call<string[]>("issueOperationIds", { count: 1 });
		if (!id.ok) { say("link.failed", { why: id.error.message }); return; }
		const r = await call<{ status: string; actorId: string }>("consentAgent", { host, agentId: agent, grants: on.map((a) => ({ workspace: a.workspace, path: a.path || ".", relation: a.relation })), operationId: id.value[0] });
		if (!r.ok) { say("link.failed", { why: r.error.message }); return; }
		done = true;
		draw();
		say(r.value.status === "unchanged" ? "link.unchanged" : "link.granted", { agent: r.value.actorId });
	} catch { say("link.failed", { why: t("link.lost") }); }
	finally { if (!done) $<HTMLButtonElement>("link-yes").disabled = false; }
};

onLang(() => { if (said[0]) say(...said); if (!$("link-form").hidden) draw(); });
void start();
