"use client";
// Trading, by what one wants to do: buy (market board, winter store, a notice for what nobody offers), sell (one thing chosen, and every way to
// part with it), jobs (the order board, the village, care) and swapping with people here. What stands on the boards: TradeView
// (server/gateway.ts); every button is a command of the game (engine/commands/trade.ts, depot.ts, village.ts, care.ts).
import { useEffect, useState, type ReactNode } from "react";
import type { CharView, ObjView, StockGiver, TradeView } from "../../shared/frames.ts";
import { raiseTo } from "./wanted.ts";
import { stalls, tabsOf, waiting, type Tab } from "./market.ts";

const TABS: Record<Tab, string> = { kaufen: "Kaufen", verkaufen: "Verkaufen", auftraege: "Aufträge", tausch: "Tauschen" };
const coins = (n: number) => `${n} ${n === 1 ? "Münze" : "Münzen"}`;
/** From how many offers on a board can be searched. */
const SEARCH_FROM = 7;

const Group = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => <section className="trade-group"><h3>{title}</h3>{note && <p className="muted">{note}</p>}{children}</section>;
/** One line: what, what about it, its price, and what one can do. */
const Row = ({ what, about, price, icon, children }: { what: ReactNode; about?: ReactNode; price?: string; icon?: string; children?: ReactNode }) => (
	<li>{icon && <img src={icon} alt="" width={28} height={28} />}<span className="trade-what"><b>{what}</b>{about && <small>{about}</small>}</span>{price && <span className="trade-price">{price}</span>}{children && <span className="trade-do">{children}</span>}</li>
);

/** The player's own notices, wherever they hang: how each stands, and what became of the last ones. */
function MyWanted({ trade, purse, board }: { trade: TradeView; purse: number; board: (line: string) => void }) {
	const lot = (w: { count: number; protoName: string }) => (w.count > 1 ? `${w.count}× ${w.protoName}` : w.protoName);
	const hours = (until: number | null) => { if (until === null) return ""; const h = Math.ceil(Math.max(0, until - Date.now()) / 3_600_000); return h > 48 ? `hängt noch ${Math.floor(h / 24)} Tage` : h > 1 ? `hängt noch ${h} Stunden` : "läuft bald ab"; };
	if (!trade.myWanted.length && !trade.wantedDone.length) return null;
	return <Group title="Meine Gesuche">
		<ul>
			{trade.myWanted.map((w) => { const to = raiseTo(w); return <Row key={w.id} what={lot(w)} price={coins(w.price)} about={<>
				<span>{w.place}</span>
				{w.replies.map((r) => <b key={r.name} className="wanted-state">{r.ask ? `${r.name} liefert ab ${coins(r.ask)}` : `${r.name} hat gerade keins und liefert, sobald etwas da ist`}</b>)}
				{!w.replies.length && <b className="wanted-state">{w.traded ? "wartet auf jemanden, der liefert" : "Kein Händler führt es, nur andere Spieler können liefern."}</b>}
				{w.until !== null && <span>{hours(w.until)}</span>}
				{w.nr !== null && to !== null && purse < to - w.price && <span>{`Zum Erhöhen brauchst du noch ${coins(to - w.price - purse)}.`}</span>}
				{w.nr === null && <span>{`Ändern geht am Marktbrett: ${w.place}`}</span>}
			</>}>{w.nr !== null && <>{to !== null && <button className="primary" disabled={purse < to - w.price} title={purse < to - w.price ? `Dafür brauchst du noch ${coins(to - w.price)}.` : ""} onClick={() => board(`markt suche erhöhe ${w.id} auf ${to}`)}>{`Auf ${coins(to)} erhöhen`}</button>}<button onClick={() => board(`markt suche zurück ${w.id}`)}>Zurücknehmen</button></>}</Row>; })}
			{trade.wantedDone.map((d) => <Row key={d.id} what={lot(d)} {...(d.by ? { price: coins(d.paid) } : {})} about={<><span>{d.place}</span><b className="wanted-state">{d.by ? `✓ erfüllt von ${d.by}` : "abgelaufen, deine Münzen sind zurück"}</b><span>{new Date(d.at).toLocaleDateString()}</span></>} />)}
		</ul>
	</Group>;
}

/** Who gave to the village's stock, with what and its worth. */
function Givers({ of }: { of: StockGiver[] }) {
	return <ul>{of.map((g) => <Row key={g.name} what={g.name} about={<>{g.gave.map((x) => <span key={x.name} className="stock-gift">{`${x.count}× ${x.name}`}</span>)}{g.more && <span className="stock-gift">{g.gave.length ? "und Früheres" : "früher gegeben"}</span>}</>} price={coins(g.n)} />)}</ul>;
}

export function TradePanel({ trade, larder, chars, objs, me, guest, offerTo, setOfferTo, item, send }: { /** what the village's stock takes (ItemUses.larder) */ larder: string[]; /** the thing a tap in the pack brought here */ item: { name: string } | null; trade: TradeView; chars: Map<string, CharView>; objs: Map<string, ObjView>; me: string; guest: boolean; offerTo: string | null; setOfferTo: (n: string | null) => void; send: (line: string, echo?: boolean, opensLog?: boolean) => void }) {
	// the boards' own lines keep them in front: their lists change in place, the answer shows as the notice and in the log
	const board = (line: string) => send(line, true, false);
	const carried = [...objs.values()].filter((o) => o.kind === "item" && o.location === me), others = [...chars.values()].filter((c) => c.charId !== me);
	const kinds = [...carried.reduce((m, o) => m.set(o.name, (m.get(o.name) ?? 0) + 1), new Map<string, number>())].sort(([a], [b]) => a.localeCompare(b, "de"));
	const count = new Map(kinds), has = (name: string) => count.get(name) ?? 0, icon = (name: string) => carried.find((o) => o.name === name)?.icon;
	const wares = kinds.filter(([n]) => n !== "Münze"), purse = has("Münze");

	const swap = trade.offersIn.length > 0 || trade.offersOut.length > 0 || offerTo !== null || (!guest && others.length > 0 && carried.length > 0), tabs = tabsOf(trade, swap);
	const [chosen, setChosen] = useState<Tab | null>(() => { try { return (localStorage.getItem("mmo.trade.tab") as Tab | null) ?? null; } catch { return null; } });
	const choose = (t: Tab) => { setChosen(t); try { localStorage.setItem("mmo.trade.tab", t); } catch { /* private window */ } };
	const tab = chosen && tabs.includes(chosen) ? chosen : tabs[0];
	const [ware, setWare] = useState(""), [many, setMany] = useState("1"), [price, setPrice] = useState("2"), [query, setQuery] = useState("");
	const [give, setGive] = useState(""), [want, setWant] = useState("");
	const [seek, setSeek] = useState(""), [bid, setBid] = useState("2"), [need, setNeed] = useState(""), [needs, setNeeds] = useState("1");
	const [careDays, setCareDays] = useState("7"), [carePay, setCarePay] = useState("6"), [careWhat, setCareWhat] = useState("");
	// a thing tapped in the pack: to sell, or to offer to somebody
	useEffect(() => { if (!item) return; setGive(item.name.toLowerCase()); setWare(item.name); setMany("1"); setChosen(offerTo !== null ? "tausch" : "verkaufen"); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [item]);
	if (!tab) return null;

	// a click on a kind adds one of it to "Du gibst" ("muschel" → "2 muschel"), up to what one carries
	const addGive = (name: string, max: number) => setGive((g) => {
		const parts = g.split(",").map((p) => p.trim()).filter(Boolean), key = name.toLowerCase();
		const i = parts.findIndex((p) => (/^(\d+)\s*x?\s+(.+)$/i.exec(p)?.[2] ?? p).toLowerCase() === key);
		if (i < 0) return [...parts, `1 ${key}`].join(", ");
		parts[i] = `${Math.min(max, Number(/^(\d+)/.exec(parts[i]!)?.[1] ?? 1) + 1)} ${key}`;
		return parts.join(", ");
	});
	// things by kind with their count ("4× Münze"), as the server's messages say it
	const counted = (xs: string[] | Array<{ name: string; count: number }>) => {
		const m = new Map<string, number>();
		for (const x of xs) { const [n, k] = typeof x === "string" ? [x, 1] : [x.name.charAt(0).toUpperCase() + x.name.slice(1), x.count]; m.set(n, (m.get(n) ?? 0) + k); }
		return [...m].map(([n, k]) => (k > 1 ? `${k}× ${n}` : n)).join(", ");
	};
	const pick = has(ware) > 0 ? ware : "", n = Math.max(1, Math.min(has(pick) || 1, Math.floor(Number(many)) || 1));
	const wantedNotes = (w: NonNullable<TradeView["wanted"]>[number]) => {
		const hours = w.until === null ? null : Math.ceil(Math.max(0, w.until - Date.now()) / 3_600_000);
		return [...w.replies.map((r) => `${r.name}: ${r.ask ? `ab ${r.ask}` : "gerade keins"}`), ...(!w.traded && !w.replies.length ? ["kein Händler führt es"] : []), ...(hours === null ? [] : [hours > 1 ? `noch ${hours} h` : "läuft bald ab"])].join(" · ");
	};
	const mine = (trade.listings ?? []).filter((l) => l.mine), offered = stalls(trade.listings ?? [], query), notices = (trade.wanted ?? []).filter((w) => !w.mine);

	const buy = () => <>
		<Group title="Marktbrett">
			{(trade.listings ?? []).filter((l) => !l.mine).length >= SEARCH_FROM && <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Am Brett suchen …" aria-label="Am Brett suchen" />}
			{offered.length ? <ul>{offered.map((l) => <Row key={l.nr} icon={icon(l.itemName)} what={`${l.count > 1 ? `${l.count}× ` : ""}${l.itemName}`} about={<>{l.sellerName}{l.times > 1 && ` · ${l.times} Mal da`}</>} price={coins(l.price)}>
				{!guest && <button className="primary" onClick={() => board(`markt kaufe ${l.count > 1 ? `${l.count} ` : ""}${l.itemName.toLowerCase()} für ${l.price}`)}>Kaufen</button>}</Row>)}</ul>
				: <p className="muted">{query.trim() ? "Das bietet gerade niemand an." : "Das Brett ist leer."}</p>}
		</Group>
		{!guest && <Group title="Winterlager" note="Hier bekommst du vieles sofort, es kostet etwas mehr.">
			<form className="row" onSubmit={(e) => { e.preventDefault(); if (need.trim()) board(`winterlager kaufe ${Math.max(1, Number(needs) || 1)} ${need.trim()}`); }}>
				<input type="number" min={1} max={50} value={needs} onChange={(e) => setNeeds(e.target.value)} aria-label="Wie viele kaufen" title="Wie viele kaufen" className="trade-n" />
				<input value={need} onChange={(e) => setNeed(e.target.value)} placeholder="kaufen, z. B. Schaf" aria-label="Was kaufen" />
				<button type="button" disabled={!need.trim()} onClick={() => board(`winterlager preis ${need.trim()}`)}>Preis</button><button disabled={!need.trim()}>Kaufen</button>
			</form>
		</Group>}
		{trade.wanted && !guest && <Group title="Nicht dabei? Häng ein Gesuch auf" note="Deine Münzen liegen am Brett, bis jemand liefert; zurückgenommen oder abgelaufen bekommst du sie wieder.">
			<form className="row" onSubmit={(e) => { e.preventDefault(); if (seek.trim()) board(`markt suche ${seek.trim()} für ${bid}`); setSeek(""); }}>
				<input value={seek} onChange={(e) => setSeek(e.target.value)} placeholder="suchen, z. B. Ziege" aria-label="Was suchen" />
				<label className="trade-inline">für <input type="number" min={1} max={1000} value={bid} onChange={(e) => setBid(e.target.value)} aria-label="Gebot in Münzen" className="trade-n" /> Münzen</label>
				<button disabled={!seek.trim()}>Aufhängen</button>
			</form>
		</Group>}
	</>;
	const sell = () => <>
		{!guest && <Group title="Was möchtest du verkaufen?">
			{wares.length ? <ul className="carried" aria-label="Was du trägst">{wares.map(([name, k]) => <li key={name}><button type="button" className={pick === name ? "on" : ""} aria-pressed={pick === name} onClick={() => { setWare(pick === name ? "" : name); setMany("1"); }}>{icon(name) && <img src={icon(name)} alt="" width={20} height={20} />}<span>{name}</span><span className="count">{k}×</span></button></li>)}</ul> : <p className="muted">Du trägst nichts zum Verkaufen.</p>}
			{pick && <div className="trade-ways">
				<div className="row"><b>{pick}</b><label className="trade-inline">Wie viele <input type="number" min={1} max={has(pick)} value={many} onChange={(e) => setMany(e.target.value)} aria-label="Wie viele verkaufen" className="trade-n" /></label><button type="button" disabled={n === has(pick)} onClick={() => setMany(String(has(pick)))}>{`alle ${has(pick)}`}</button></div>
				<ul>
					{notices.filter((w) => w.protoName === pick).map((w) => <Row key={`w${w.nr}`} what={`${w.buyerName} sucht ${w.count > 1 ? `${w.count}× ` : ""}${w.protoName}`} price={coins(w.price)}><button className="primary" disabled={has(pick) < w.count} onClick={() => board(`markt liefere ${w.nr}`)}>Liefern</button></Row>)}
					<Row what="Ans Marktbrett" about={<label className="trade-inline">Preis für alle zusammen <input type="number" min={1} max={1000} value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Preis in Münzen" className="trade-n" /></label>}><button onClick={() => { board(`markt biete ${n} ${pick} für ${price}`); setMany("1"); }}>Einstellen</button></Row>
					<Row what="Ans Winterlager" about="Kauft immer alles, sofort."><button onClick={() => { board(`winterlager verkaufe ${n} ${pick}`); setMany("1"); }}>Verkaufen</button></Row>
					<Row what="Ans Handelsschiff" about="Kommt einmal in der Woche und zahlt mehr."><button onClick={() => { board(`handelsschiff verkaufe ${n} ${pick}`); setMany("1"); }}>Verkaufen</button></Row>
					{trade.stock && larder.includes(pick) && <Row what="Dem Dorf spenden" about="Für den Dorfvorrat, ohne Münzen."><button onClick={() => { board(`vorrat gib ${n} ${pick}`); setMany("1"); }}>Spenden</button></Row>}
				</ul>
			</div>}
			<div className="row"><button onClick={() => send("winterlager")}>Was zahlt das Lager?</button><button onClick={() => send("handelsschiff")}>Wann kommt das Schiff?</button></div>
		</Group>}
		{mine.length > 0 && <Group title="Deine Angebote am Brett"><ul>{mine.map((l) => <Row key={l.nr} icon={icon(l.itemName)} what={`${l.count > 1 ? `${l.count}× ` : ""}${l.itemName}`} price={coins(l.price)}><button onClick={() => board(`markt zurück ${l.nr}`)}>Zurückholen</button></Row>)}</ul></Group>}
		{trade.wanted && <Group title="Das wird gesucht">{trade.wanted.some((w) => w.mine) && <ul>{trade.wanted.filter((w) => w.mine).map((w) => <Row key={`m${w.nr}`} what={`${w.count > 1 ? `${w.count}× ` : ""}${w.protoName}`} about={<b className="wanted-state">Dein Gesuch</b>} price={coins(w.price)} />)}</ul>}{notices.length ? <ul>{[...notices].sort((a, b) => Number(has(b.protoName) >= b.count) - Number(has(a.protoName) >= a.count)).map((w) => {
			const have = has(w.protoName) >= w.count;
			return <Row key={w.nr} icon={icon(w.protoName)} what={`${w.count > 1 ? `${w.count}× ` : ""}${w.protoName}`} about={[w.buyerName, wantedNotes(w)].filter(Boolean).join(" · ")} price={coins(w.price)}>{!guest && <button className={have ? "primary" : ""} disabled={!have} title={have ? "" : `Du trägst nicht genug ${w.protoName}`} onClick={() => board(`markt liefere ${w.nr}`)}>Liefern</button>}</Row>;
		})}</ul> : <p className="muted">Niemand sucht gerade etwas.</p>}</Group>}
	</>;
	const jobs = () => <>
		{trade.myOrder && <Group title="Dein Auftrag" {...(trade.myOrder.here ? {} : { note: `Abliefern an einer Auftragstafel: ${trade.myOrder.boards.join(", ")}.` })}><ul><Row what={trade.myOrder.text}>{trade.myOrder.here && <><button className="primary" onClick={() => board("auftrag liefere")}>Liefern</button><button onClick={() => board("auftrag aufgeben")}>Aufgeben</button></>}</Row></ul></Group>}
		{trade.orders && <Group title="Auftragstafel" {...(trade.myOrder && trade.orders.length ? { note: "Erst wenn dein Auftrag erledigt ist, kannst du den nächsten nehmen." } : {})}>{trade.orders.length ? <ul>{trade.orders.map((o) => <Row key={o.nr} what={o.text} price={coins(o.reward)}>{!guest && !trade.myOrder && <button onClick={() => board(`auftrag nimm ${o.nr}`)}>Nehmen</button>}</Row>)}</ul> : <p className="muted">Gerade keine Aufträge.</p>}</Group>}
		{(trade.feast || trade.stock) && <Group title="Für das Dorf">
			{trade.feast && <><p>{trade.feast.text}</p><progress value={trade.feast.have} max={trade.feast.count} aria-label="Geliefert" />
				<ul><Row icon={icon(trade.feast.name)} what="Große Bestellung" about={`${trade.feast.have} von ${trade.feast.count} ${trade.feast.name}`} price={`${coins(trade.feast.pay)} je Stück`}>{!guest && <button disabled={!has(trade.feast.name)} title={has(trade.feast.name) ? "" : `Du trägst nicht genug ${trade.feast.name}`} onClick={() => board("bestellung liefere alle")}>Liefern</button>}</Row></ul></>}
			{trade.stock && <><p><b>Dorfvorrat</b></p><progress value={trade.stock.points} max={trade.stock.goal} aria-label="Wie voll der Dorfvorrat ist" />
				<p className="muted">{Math.floor((100 * trade.stock.points) / trade.stock.goal)} % voll. Ist er voll, feiert die ganze Insel, und an ihren Feuern ist Platz für mehr Bauten.</p>
				<details className="stock-givers" open><summary>Wer gegeben hat</summary>{trade.stock.givers.length ? <Givers of={trade.stock.givers} /> : <p className="muted">In dieser Runde noch niemand.</p>}</details>
				{trade.stock.past.length > 0 && <details className="stock-givers"><summary>Frühere Runden</summary>{trade.stock.past.map((p) => <div key={p.at}><p><b>{`${p.level}. Mal voll`}</b> <span className="muted">{new Date(p.at).toLocaleDateString()}</span></p><Givers of={p.givers} /></div>)}</details>}
				{!guest && wares.some(([x]) => larder.includes(x)) && <ul className="carried" aria-label="Was spenden">{wares.filter(([x]) => larder.includes(x)).map(([x, k]) => <li key={x}><button type="button" onClick={() => board(`vorrat gib 1 ${x}`)} title={`1 ${x} spenden`}>{icon(x) && <img src={icon(x)} alt="" width={20} height={20} />}<span>{x}</span><span className="count">{k}×</span></button></li>)}</ul>}
				{!guest && wares.some(([x]) => larder.includes(x)) && <p className="muted">Ein Tipp spendet ein Stück, mehr auf einmal geht unter „Verkaufen“.</p>}</>}
		</Group>}
		{(trade.listings || trade.care.length > 0) && <Group title="Pflege für Hof und Garten">
			{trade.care.length ? <ul>{trade.care.map((k, i) => <Row key={i} what={`${k.mine ? "Dein Auftrag" : k.ownerName}: ${k.what}`} about={<>{`noch ${k.left} ${k.left === 1 ? "Tag" : "Tage"}`}{k.workerName && !k.taken ? ` · ${k.workerName}` : ""}</>} price={`${coins(k.pay)} am Tag`}>
				{!guest && (k.mine ? <button onClick={() => board("pflegeauftrag ab")}>Beenden</button> : k.taken ? <><button className="primary" onClick={() => board("pflegeauftrag arbeite")}>Hier versorgen</button><button onClick={() => send("pflegeauftrag")}>Wo?</button></> : <button onClick={() => board(`pflegeauftrag nimm ${k.nr}`)}>Übernehmen</button>)}</Row>)}</ul> : <p className="muted">Gerade sucht hier niemand Pflege.</p>}
			{!guest && trade.listings && !trade.care.some((k) => k.mine) && <details><summary>Selbst Pflege suchen</summary>
				<form onSubmit={(e) => { e.preventDefault(); board(`pflegeauftrag biete ${careDays} tage für ${carePay}${careWhat ? ` ${careWhat}` : ""}`); }}>
					<p className="muted">Bist du eine Weile weg? Jemand gießt und füttert für dich, aus deinen Truhen.</p>
					<div className="row"><label className="trade-inline">Tage <input type="number" min={1} max={14} value={careDays} onChange={(e) => setCareDays(e.target.value)} className="trade-n" /></label>
						<label className="trade-inline">Münzen am Tag <input type="number" min={1} max={200} value={carePay} onChange={(e) => setCarePay(e.target.value)} className="trade-n" /></label>
						<select value={careWhat} onChange={(e) => setCareWhat(e.target.value)} aria-label="Was gepflegt wird"><option value="">alles</option><option value="nur beete">nur Beete</option><option value="nur tiere">nur Tiere</option><option value="nur hund">nur Hund und Katze</option></select><button>Pflege suchen</button></div>
				</form></details>}
		</Group>}
	</>;
	const people = () => <>
		{trade.offersIn.length > 0 && <Group title="Angebote an dich"><ul>{trade.offersIn.map((o) => <Row key={o.offerId} what={o.fromName} about={<><span>{`gibt dir ${counted(o.giveNames)}`}</span><br /><span>{o.want.length ? `möchte ${counted(o.want)}` : "als Geschenk"}</span></>}><button className="primary" onClick={() => board(`accept ${o.fromName}`)}>Annehmen</button><button onClick={() => board(`decline ${o.fromName}`)}>Ablehnen</button></Row>)}</ul></Group>}
		{trade.offersOut.length > 0 && <Group title="Deine Angebote"><ul>{trade.offersOut.map((o) => <Row key={o.offerId} what={`Angebot an ${o.toName}`} about={`${counted(o.giveNames)}${o.want.length ? ` für ${counted(o.want)}` : " als Geschenk"}`}><button onClick={() => board("offer zurück")}>Zurücknehmen</button></Row>)}</ul></Group>}
		{!guest && (offerTo === null ? others.length > 0 && carried.length > 0 && <button onClick={() => setOfferTo("")}>Tausch anbieten …</button> : <Group title="Tausch anbieten">
			<form className="trade-form" onSubmit={(e) => { e.preventDefault(); if (!offerTo || !give.trim()) return; send(`offer ${give.trim()} an ${offerTo}${want.trim() ? ` für ${want.trim()}` : ""}`); setGive(""); setWant(""); setOfferTo(null); }}>
				<div className="trade-who"><span>Anbieten an</span>{others.length ? <ul className="carried" aria-label="An wen">{[...others].sort((a, b) => Number(!!a.ai || !!a.settler) - Number(!!b.ai || !!b.settler)).map((c) => <li key={c.charId}><button type="button" className={offerTo === c.name ? "on" : ""} aria-pressed={offerTo === c.name} onClick={() => setOfferTo(c.name)}><span>{c.name}</span></button></li>)}</ul> : <span className="muted">Hier ist niemand.</span>}</div>
				{kinds.length ? <ul className="carried" aria-label="Was du trägst">{kinds.map(([name, k]) => <li key={name}><button type="button" onClick={() => addGive(name, k)} title={`1 ${name} dazugeben`}>{icon(name) && <img src={icon(name)} alt="" width={20} height={20} />}<span>{name}</span><span className="count">{k}×</span></button></li>)}</ul> : <span className="muted">Du trägst nichts.</span>}
				<label>Du gibst <input value={give} onChange={(e) => setGive(e.target.value)} placeholder="z. B. 2 muschel, tang" /></label>
				<label>Dafür (leer: Geschenk) <input value={want} onChange={(e) => setWant(e.target.value)} placeholder="z. B. 2 münze" /></label>
				<div className="row"><button className="primary" disabled={!offerTo || !give.trim()}>Anbieten</button><button type="button" onClick={() => setOfferTo(null)}>Abbrechen</button></div>
				{(!offerTo || !give.trim()) && <p className="muted trade-hint">{!offerTo ? "Tippe oben auf die Person, der du es anbietest." : "Tippe auf etwas, das du gibst."}</p>}
			</form></Group>)}
	</>;
	return (
		<div className="things trade">
			<div className="trade-tabs" role="tablist" aria-label="Handel">{tabs.map((t) => { const k = waiting(t, trade, has); return <button key={t} role="tab" aria-selected={t === tab} onClick={() => choose(t)}><span>{TABS[t]}</span>{k > 0 && <span className="trade-badge">{k}</span>}</button>; })}</div>
			{!guest && <p className="trade-purse"><span>Du hast</span> <b>{coins(purse)}</b></p>}
			{!guest && <MyWanted trade={trade} purse={purse} board={board} />}
			{tab === "kaufen" ? buy() : tab === "verkaufen" ? sell() : tab === "auftraege" ? jobs() : people()}
		</div>
	);
}
