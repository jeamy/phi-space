"use client";
// The room's defaults for a run, set by its owner (server/settings.ts).
import { useState } from "react";
import { api } from "../lib/api.ts";
import type { ModelEntry, RoomDefaults } from "../lib/forum-types.ts";
import type { Text } from "../lib/texts.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Choice, Field, Tick } from "./controls.tsx";
import type { PageText } from "./texts.ts";

/** The room's defaults for a run, set by its owner within the operator's ceilings (server/settings.ts): the models, the
 *  way, the rounds, agents per model, the budget (also the most a member's run may ask for) and how long the table waits
 *  for the person. */
export function RoomDefaultsForm({ lang, p, t, rid, available, defaults, act }: { lang: Lang; p: PageText; t: Text; rid: string; available: ModelEntry[]; defaults: RoomDefaults; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	const [models, setModels] = useState<Set<string>>(new Set(defaults.models ?? []));
	const [way, setWay] = useState<string>(defaults.way ?? "");
	const [set, setSet] = useState<string>(defaults.set ?? "");
	const [rounds, setRounds] = useState(defaults.rounds === undefined ? "" : String(defaults.rounds));
	const [perModel, setPerModel] = useState(defaults.perModel === undefined ? "" : String(defaults.perModel));
	const [budget, setBudget] = useState(defaults.budgetTokens === undefined ? "" : String(defaults.budgetTokens));
	const [usd, setUsd] = useState(defaults.budgetUsd === undefined ? "" : String(defaults.budgetUsd));
	const [wait, setWait] = useState(defaults.personWaitS === undefined ? "" : String(defaults.personWaitS));
	const [onAccept, setOnAccept] = useState(!!defaults.saveOnAccept);
	const [research, setResearch] = useState(!!defaults.research);
	const [ceil, setCeil] = useState<{ runBudgetTokens: number; runBudgetUsd?: number; personWaitS: number } | null>(null);
	const [saved, setSaved] = useState(false);
	const load = () => api<{ ceilings: { runBudgetTokens: number; runBudgetUsd?: number; personWaitS: number } }>(`/rooms/${rid}/settings`).then((x) => setCeil(x.ceilings)).catch(() => {});
	const num = (v: string) => (v === "" ? undefined : Number(v));
	const save = () => act(async () => {
		setSaved(false);
		await api(`/rooms/${rid}/settings`, { models: [...models], set: set || undefined, way: way || undefined, rounds: num(rounds), perModel: num(perModel), budgetTokens: num(budget), budgetUsd: num(usd), personWaitS: num(wait), saveOnAccept: onAccept, research });
		setSaved(true);
	});
	return (
		<details className="fp-fold" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !ceil) void load(); }}>
			<summary>{p.roomDefaults}</summary>
			<p className="fp-meta">{p.roomDefaultsText}</p>
			{available.length ? (
				<fieldset className="fp-models">
					<legend>{p.models}</legend>
					{available.map((m) => <Tick key={m.label} label={m.label} tip="roomdefaults" lang={lang} checked={models.has(m.label)} onChange={(e) => setModels((cur) => { const n = new Set(cur); if (e.target.checked) n.add(m.label); else n.delete(m.label); return n; })} />)}
				</fieldset>
			) : null}
			<Choice label={p.roomSet} tip="modelset" lang={lang} value={set} onChange={(e) => setSet(e.target.value)}><option value="">{p.setNone}</option><option value="strong">{p.strong}</option><option value="cheap">{p.cheap}</option></Choice>
			<Choice label={t.way} tip="roomdefaults" lang={lang} value={way} onChange={(e) => setWay(e.target.value)}><option value="">{p.noDefault}</option><option value="both">{t.wayBoth}</option><option value="parallel">{t.wayB}</option><option value="turns">{t.wayA}</option></Choice>
			<div className="fp-row">
				<Field label={t.rounds} tip="roomdefaults" lang={lang} type="number" min={0} max={8} value={rounds} onChange={(e) => setRounds(e.target.value)} />
				<Field label={p.perModel} tip="roomdefaults" lang={lang} type="number" min={1} max={3} value={perModel} onChange={(e) => setPerModel(e.target.value)} />
			</div>
			<div className="fp-row">
				<Field label={t.usd} tip="roomdefaults" lang={lang} type="number" min={0.01} step={0.01} max={ceil?.runBudgetUsd || undefined} value={usd} onChange={(e) => setUsd(e.target.value)} />
				<Field label={t.tokens} tip="roomdefaults" lang={lang} type="number" min={1000} step={1000} max={ceil?.runBudgetTokens || undefined} value={budget} onChange={(e) => setBudget(e.target.value)} />
			</div>
			<div className="fp-row">
				<Field label={p.personWait} tip="roomdefaults" lang={lang} type="number" min={0} max={ceil?.personWaitS} value={wait} onChange={(e) => setWait(e.target.value)} />
			</div>
			<Tick label={p.saveOnAccept} tip="saveonaccept" lang={lang} checked={onAccept} onChange={(e) => setOnAccept(e.target.checked)} />
			<Tick label={p.researchRoom} tip="researchroom" lang={lang} checked={research} onChange={(e) => setResearch(e.target.checked)} />
			{ceil ? <p className="fp-meta">{p.ceilings(ceil.runBudgetTokens, ceil.personWaitS, ceil.runBudgetUsd ?? 0)}</p> : null}
			<Act kind="primary" label={p.saveDefaults} tip="roomdefaults" lang={lang} onClick={() => void save()} />
			{saved ? <p className="fp-meta" role="status">{p.saved}</p> : null}
		</details>
	);
}
