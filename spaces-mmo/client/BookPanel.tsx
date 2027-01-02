"use client";
// The book of a player, one behind the book button: "Ich" (GET /api/ich: points, rank, what a day still counts), "Natur" (the
// nature book, NaturePanel.tsx) and "Ziel" (GET /api/ziel: the island in the fog, engine/commands/goal.ts). The page last
// opened is kept in the browser.
import { useCallback, useEffect, useState } from "react";
import { tr } from "./i18n/index.ts";
import type { HoldingsView, IslandView, StoresView, GoalView, MeView } from "../shared/frames.ts";
import { NaturePanel } from "./NaturePanel.tsx";

type Page = "ich" | "natur" | "ziel";
const PAGES: Array<[Page, string]> = [["ich", "Ich"], ["natur", "Natur"], ["ziel", "Ziel"]];

/** What GET `path` answers, read again when `again` changes. */
export function useView<T>(path: string, again = 0): { view: T | null; error: string } {
	const [view, setView] = useState<T | null>(null), [error, setError] = useState("");
	useEffect(() => {
		let gone = false;
		void fetch(path).then(async (r) => {
			const d = await r.json();
			if (!r.ok) throw new Error((d as { error?: string }).error ?? `HTTP ${r.status}`);
			if (!gone) { setView(d as T); setError(""); }
		}).catch((e) => { if (!gone) setError((e as Error).message); });
		return () => { gone = true; };
	}, [path, again]);
	return { view, error };
}
const Bar = ({ have, count }: { have: number; count: number }) => <span className="book-bar" aria-hidden="true"><i style={{ width: `${count ? Math.min(100, (100 * have) / count) : 0}%` }} /></span>;

export function BookPanel({ guest, owner, send, carried }: { guest: boolean; /** the player's name */ owner: string; send: (line: string, echo?: boolean) => void; /** the things carried */ carried: Array<{ name: string; icon?: string }> }) {
	const pack = carried.map((c) => c.name);
	const [page, setPageState] = useState<Page>(() => { try { const p = localStorage.getItem("mmo.book"); return p === "natur" || p === "ziel" ? p : "ich"; } catch { return "ich"; } });
	const setPage = (p: Page) => { setPageState(p); try { localStorage.setItem("mmo.book", p); } catch { /* private window */ } };
	return (
		<div className="book">
			<div className="renderer-tabs book-tabs" role="group" aria-label="Seiten des Buchs">{PAGES.map(([p, name]) => <button key={p} aria-pressed={page === p} onClick={() => setPage(p)}>{name}</button>)}</div>
			{page === "ich" ? <Me carried={carried} /> : page === "natur" ? <NaturePanel guest={guest} owner={owner} send={send} /> : <Goal guest={guest} send={send} pack={pack} />}
		</div>
	);
}

function Me({ carried }: { carried: Array<{ name: string; icon?: string }> }) {
	const { view: m, error } = useView<MeView>("/api/ich");
	if (error) return <div className="panel nature"><h2>Ich</h2><p className="error">{error}</p></div>;
	if (!m) return <div className="panel nature"><h2>Ich</h2><p className="muted">Wird aufgeschlagen …</p></div>;
	return (
		<div className="panel nature">
			<h2 data-no-tr>{m.name}</h2>
			<div className="stat-grid">
				<div className="stat-tile"><b>{m.total}</b><span>Punkte Ruf</span></div>
				<div className="stat-tile"><b>{m.pages.found}</b><span>{`von ${m.pages.of} Seiten Natur`}</span></div>
			</div>
			<section>
				<h3><span>Rang</span> <small>{m.rank ?? "noch keiner"}</small></h3>
				{m.next && <><Bar have={m.total} count={m.total + m.next.missing} /><p className="muted">{`Noch ${m.next.missing} Punkte bis ${m.next.name}.`}</p></>}
				<ol className="rank-list">{m.ranks.map((r) => <li key={r.name} className={m.total >= r.points ? "got" : ""}><span>{m.total >= r.points ? "✓" : "○"}</span><b>{r.name}</b><small>{`ab ${r.points} Punkten`}</small></li>)}</ol>
			</section>
			{!m.guest && <Stores carried={carried} />}
			{!m.guest && <Holdings />}
			<section>
				<h3><span>Hilfe heute in dieser Gegend</span></h3>
				<Bar have={m.help.most - m.help.left} count={m.help.most} />
				<p className="muted">{m.help.left ? `Für Hilfe bei anderen gibt es hier heute noch bis zu ${m.help.left} Punkte.` : `Hier hast du heute schon alle ${m.help.most} Punkte fürs Helfen bekommen. In einer anderen Gegend zählt deine Hilfe noch, und um Mitternacht beginnt ein neuer Tag.`}</p>
			</section>
			<section>
				<h3><span>Woher deine Punkte kommen</span></h3>
				{m.points.length ? <dl className="stat-detail" style={{ marginLeft: 0 }}>{m.points.map((p) => <div key={p.label} style={{ display: "contents" }}><dt>{p.label}</dt><dd>{p.n}</dd></div>)}</dl>
					: <p className="muted">Noch keine. Leg Holz in ein Leuchtfeuer, gieß ein Gemeinschaftsbeet oder hilf beim gemeinsamen Ziel.</p>}
			</section>
			{m.guest && <p className="muted">Als Gast bleibt das nicht. Registriere dich, damit deine Punkte bleiben.</p>}
		</div>
	);
}

/** How many of a thing to give: all one may at first, fewer if one wants to keep some. */
function Give({ most, give }: { most: number; give: (n: number) => void }) {
	const [n, setN] = useState(String(most)), k = Math.min(most, Math.max(1, Math.floor(Number(n) || 1)));
	return <span className="give">{most > 1 && <input type="number" min={1} max={most} value={n} onChange={(e) => setN(e.target.value)} aria-label="Wie viele geben" />}<button disabled={most < 1} onClick={() => give(k)}>{most > 0 ? `${k} geben` : "Geben"}</button></span>;
}

/** What one has and where: what one carries, every chest of one's own, and a search over all of them. */
function Stores({ carried }: { carried: Array<{ name: string; icon?: string }> }) {
	const { view } = useView<StoresView>("/api/lager", 0), [find, setFind] = useState("");
	if (!view) return null;
	const mine = new Map<string, { name: string; icon?: string; n: number }>();
	for (const c of carried) { const t = mine.get(c.name); if (t) t.n++; else mine.set(c.name, { ...c, n: 1 }); }
	const all = [{ id: "me", name: "Bei dir", place: "", island: "", things: [...mine.values()].sort((a, b) => tr(a.name).localeCompare(tr(b.name))) }, ...view.places];
	const q = find.trim().toLowerCase(), places = all.map((p) => ({ ...p, shown: q ? p.things.filter((t) => tr(t.name).toLowerCase().includes(q) || t.name.toLowerCase().includes(q)) : p.things })).filter((p) => !q || p.shown.length);
	return <section className="stores">
		<h3><span>Meine Sachen</span></h3>
		<>
			<input type="search" value={find} placeholder="Ding suchen" aria-label="Ding in deinen Lagern suchen" onChange={(e) => setFind(e.target.value)} />
			{places.map((p) => <details key={p.id} open={!!q || p.id === "me"}>
				<summary><b>{p.place ? `${p.name}, ${p.place}` : p.name}</b> <small>{p.things.length ? `${p.things.reduce((n, t) => n + t.n, 0)} Dinge` : "leer"}</small></summary>
				<ul>{p.shown.map((t) => <li key={t.name}>{t.icon && <img src={t.icon} alt="" width={24} height={24} />}<span>{t.name}</span> <small>{`${t.n}×`}</small></li>)}</ul>
			</details>)}
			{q && !places.length && <p className="muted">Das hast du nicht: Es liegt in keiner deiner Truhen, und du trägst es nicht bei dir.</p>}
			{!view.places.length && <p className="muted">Du hast noch keine Truhe. Eine Hütte hat eine.</p>}
		</>
	</section>;
}

type Holding = HoldingsView["items"][number];
const SORTS: Array<[string, string, Array<Holding["kind"]>]> = [["all", "Alles", []], ["built", "Bauten", ["building", "site", "ruin"]], ["beds", "Beete", ["bed"]], ["fields", "Äcker", ["field"]], ["trees", "Bäume", ["tree"]]];
const many = (list: Holding[]) => list.reduce((n, x) => n + x.n, 0);

/** What one has built, dug and planted, place by place. */
function Holdings() {
	const { view } = useView<HoldingsView>("/api/bauten", 0), [sort, setSort] = useState("all");
	if (!view) return null;
	const kinds = SORTS.find(([k]) => k === sort)![2], places = new Map<string, Holding[]>();
	for (const x of view.items) if (!kinds.length || kinds.includes(x.kind)) { const k = `${x.island}|${x.place}`; places.set(k, [...(places.get(k) ?? []), x]); }
	return <section className="stores holdings">
		<h3><span>Meine Bauten und Gärten</span> <small>{many(view.items)}</small></h3>
		{view.items.length ? <>
			<div className="holdings-sorts" role="group" aria-label="Was die Liste zeigt">{SORTS.map(([k, label, of]) => { const n = many(of.length ? view.items.filter((x) => of.includes(x.kind)) : view.items); return (n > 0 || k === "all") && <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)}><span>{label}</span> <small>{n}</small></button>; })}</div>
			{[...places].map(([k, list]) => <details key={k} open={places.size <= 3}>
				<summary><b>{list[0]!.place}</b> <small>{list[0]!.island}</small> <small>{many(list)}</small></summary>
				<ul>{list.map((x) => <li key={x.id}>
					<b>{x.n > 1 ? `${x.n}× ${x.name}` : x.name}</b>{x.kind === "site" && <small>Baustelle</small>}{x.x !== undefined && <small>{`(${x.x} ${x.y})`}</small>}
					{x.notes.map((t) => <small key={t} className="holding-note">{t}</small>)}
					{x.things.map((t) => <small key={t.name}>{x.kind === "field" ? t.name : `${t.n}× ${t.name}`}</small>)}
				</li>)}</ul>
			</details>)}
		</> : <p className="muted">Du hast noch nichts gebaut oder gepflanzt. Am Feuer ist Platz für eine Hütte und ein Beet.</p>}
	</section>;
}

/** The island one stands on: how far it is to its next stage, and what it lacks (engine/commands/balance.ts). */
function Island() {
	const { view: i } = useView<IslandView | null>("/api/insel", 0);
	if (!i) return null;
	return <div className="panel nature">
		<h2>{`Diese Insel: ${i.island}`}</h2>
		{i.next ? <><Bar have={Math.min(i.points, i.next.points)} count={i.next.points} /><p className="muted">{`${i.stage}, ${i.points} Punkte. Ab ${i.next.points} Punkten: ${i.next.stage}.`}</p></> : <p className="muted">{`${i.stage}, ${i.points} Punkte. Mehr geht nicht!`}</p>}
		{i.lacks.length > 0 && <p><span>Der Insel fehlt noch:</span> <b>{i.lacks.map((l) => l.name).join(", ")}</b>. <span>Wer so etwas baut, bekommt einen Punkt extra.</span></p>}
	</div>;
}

function Goal({ guest, send, pack }: { guest: boolean; send: (line: string, echo?: boolean) => void; pack: string[] }) {
	const [again, setAgain] = useState(0), { view: g, error } = useView<GoalView | null>("/api/ziel", again);
	const give = useCallback((line: string) => { send(line, false); for (const ms of [900, 2_500]) setTimeout(() => setAgain((n) => n + 1), ms); }, [send]);
	if (error) return <div className="panel nature"><h2>Ziel</h2><p className="error">{error}</p></div>;
	if (!g) return <div className="panel nature"><h2>Ziel</h2><p className="muted">Wird aufgeschlagen …</p></div>;
	const has = (name: string) => pack.filter((x) => x === name || (name === "Treibholz" && x === "Scheit")).length;
	return <><Island />{[g, ...(g.more ?? [])].map((g) => (
		<div className="panel nature" key={g.name}>
			<h2>{`Unser Ziel: ${g.name}`}</h2>
			<p>{g.text}</p>
			{g.parts.map((p, i) => <section key={p.name} className={`goal-part ${p.state}`}>
				<h3><span>{`${i + 1}. ${p.name}`}</span> <small>{p.state === "done" ? "befreit" : p.state === "now" ? "jetzt" : "noch im Nebel"}</small></h3>
				<p className="muted">{p.desc}</p>
				{p.state === "now" && <>
					{p.needs.map((n) => { const mine = Math.min(has(n.name), n.count - n.have, g.left); return <div key={n.name} className="goal-need">
						<img src={n.icon} alt="" width={32} height={32} />
						<div><span>{n.name}</span> <small>{`${n.have} von ${n.count}`}</small><Bar have={n.have} count={n.count} /></div>
						{!guest && n.have < n.count && <Give key={mine} most={mine} give={(k) => give(`ziel gib ${k} ${n.name}`)} />}
					</div>; })}
					<p className="muted">{guest ? "Als Gast kannst du noch nichts beisteuern. Registriere dich, dann hilfst du mit." : g.left ? `Du kannst heute noch ${g.left} Stück geben, von jedem Ort aus. So können alle mithelfen.` : `Du hast heute schon ${g.perDay} Stück gegeben. Der Tag zählt von Mitternacht an, ab dann kannst du wieder geben.`}</p>
				</>}
				{p.helpers.length > 0 && <p className="muted"><span>Geholfen haben:</span> <span data-no-tr>{p.helpers.map((h) => `${h.name} (${h.n})`).join(", ")}</span></p>}
			</section>)}
		</div>
	))}</>;
}
