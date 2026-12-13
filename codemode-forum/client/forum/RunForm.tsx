"use client";
// Starting a run (docs/forum-bedienung-plan-2026-11-29.en.md, 4.1 to 4.3): the way of working, the set of models with
// its lights, the budget and the preview of the cost. The fold "Einen Lauf starten" and steps 4 and 5 of the guide
// (Guide.tsx) use it.
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.ts";
import type { Forecast, ModelEntry, Models, RoomDefaults } from "../lib/forum-types.ts";
import { modelSets, providerOf, type SetId } from "../lib/model-sets.ts";
import { DEFAULT_PRESET, PRESET_ROUNDS, presetOf, presetParams, type Preset, type Way } from "../lib/presets.ts";
import type { Text } from "../lib/texts.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Choice, Field, Options, Tick } from "./controls.tsx";
import type { PageText } from "./texts.ts";

/** The token budget a run starts with when the room names none (held to the largest one a member may ask for). */
const DEFAULT_TOKENS = 1_000_000;

/** The browser's permission to notify, asked on a person's click (starting a run), never on its own. */
export function askToNotify(): void {
	try { if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission(); } catch { /* a browser without notifications */ }
}

/** One model's check (server/hub.ts ModelCheck) and its light beside the model. */
export type Check = { model: string; ok: boolean; light: "green" | "yellow" | "red" | "grey"; ms?: number; reason?: string; error?: string; ts: number };
export const LIGHT = { green: "🟢", yellow: "🟡", red: "🔴", grey: "⚪" } as const;
export const lightText = (t: Text, c: Check | undefined) => !c ? t.notChecked : c.ok ? t.modelOk((c.ms ?? 0) / 1000) : `${t.checkWhy[c.reason ?? "other"] ?? t.checkWhy.other}${c.error && (c.reason === "other" || !t.checkWhy[c.reason ?? ""]) ? `: ${c.error}` : ""}`;

/** What the run would cost (server/forecast.ts), under the budget: dollars first where the models have a price, each
 *  model's share (a subscription marked, a model without a price in tokens), and the limit that ends the run first. */
export function CostPreview({ lang, t, cost, models, tooSmall }: { lang: Lang; t: Text; cost: Forecast; models: number; tooSmall: boolean }) {
	const n = (x: number) => Math.round(x).toLocaleString(lang === "de" ? "de-AT" : "en-GB");
	const $ = (x: number) => `$${x.toFixed(2)}`;
	const range = (u: { low: number; high: number }) => `${$(u.low)}–${$(u.high)}`;
	return (
		<div className={"fp-cost" + (tooSmall ? " fp-error" : "")}>
			{cost.usd ? <p>{t.usdIs($(cost.usd.low), $(cost.usd.high), models, cost.sections ?? 0)}{cost.usdPartial ? ` ${t.usdPartial}` : ""}</p> : null}
			<p className="fp-meta">{t.costIs(n(cost.tokens.low), n(cost.tokens.high), "", cost.measured)}{tooSmall ? ` ${t.costTooSmall}` : ""}</p>
			{cost.binding ? <p className="fp-meta">{cost.binding.by === "tokens" ? t.bindTokens(n(cost.binding.tokens), cost.binding.usd ? $(cost.binding.usd) : "") : t.bindUsd($(cost.binding.usd ?? 0), n(cost.binding.tokens))}</p> : null}
			{cost.perModel?.length ? (
				<details className="fp-shares">
					<summary>{t.share}</summary>
					<ul>{cost.perModel.map((m) => <li key={m.label}>{m.label}: {m.usd ? range(m.usd) : `${n(m.tokens.low)}–${n(m.tokens.high)} Tokens`}{m.unknown ? ` · ${t.priceUnknown}` : ""}{m.subscription ? ` · ${t.subscription}` : ""}</li>)}</ul>
				</details>
			) : null}
		</div>
	);
}

/** Starting a run on the task shown: the way of working, the models, the budget, and under "Erweitert" each by itself. */
export function StartRun({ lang, p, t, rid, blockId, available, ownAccess, sets: named, pictures, roundsSoFar, limits, visitorUsd, defaults, active, heading, act, guided, onPick, onStarted }: { lang: Lang; p: PageText; t: Text; rid: string; blockId: string; available: ModelEntry[]; ownAccess?: boolean; sets?: Models["sets"]; pictures: boolean; roundsSoFar: number; limits: { minModels: number; maxModels: number; maxPerModel: number; visitorTokens: number }; visitorUsd: number; defaults: RoomDefaults; active: boolean; heading: string | null; act: (fn: () => Promise<unknown>) => Promise<boolean>;
	/** In the guide: its step 4 (the models) or step 5 (the way, the budget, the start), not a fold. */
	guided?: "models" | "run"; onPick?: (x: { picked: number; red: number }) => void; onStarted?: () => void }) {
	// the room's defaults come first, the page's own otherwise; a member's budget is held to the room's and the largest one
	const [chosen, setChosen] = useState<Set<string>>(new Set(defaults.models ?? []));
	const [way, setWay] = useState<Way>(defaults.way ?? presetParams(DEFAULT_PRESET, defaults.rounds).way);
	const [rounds, setRounds] = useState(defaults.rounds ?? PRESET_ROUNDS);
	const [vote, setVote] = useState(false);
	const [perModel, setPerModel] = useState(defaults.perModel ?? 1);
	const most = Math.min(...[limits.visitorTokens, defaults.budgetTokens ?? 0].filter((x) => x > 0), Infinity);
	const [budget, setBudget] = useState(String(defaults.budgetTokens ?? Math.min(DEFAULT_TOKENS, most)));
	// the budget in dollars (at list prices), held to the room's and the largest one like the tokens
	const mostUsd = Math.min(...[visitorUsd, defaults.budgetUsd ?? 0].filter((x) => x > 0), Infinity);
	const [usd, setUsd] = useState(defaults.budgetUsd ? String(defaults.budgetUsd) : "");
	// the check of the models (hub.checkModels): its lights also make the sets, which leave out red models
	const [checks, setChecks] = useState<Record<string, Check> | null>(null);
	const lights = Object.fromEntries(Object.values(checks ?? {}).map((c) => [c.model, c.light]));
	const made = modelSets({ models: available, lights, pictures, min: limits.minModels, max: limits.maxModels, named });
	// the set: the room's models are its own choice; else the room's set; else Stark when it can be made, else Günstig
	const [setId, setSetId] = useState<SetId | "own">(() => defaults.models?.length ? "own" : defaults.set && !made[defaults.set].why ? defaults.set : !made.strong.why ? "strong" : !made.cheap.why ? "cheap" : "own");
	const own = available.filter((m) => chosen.has(m.label)).map((m) => m.label);
	const picked = setId === "own" ? own : made[setId].models;
	const preset = presetOf(way, rounds, vote);
	const [advanced, setAdvanced] = useState(preset === "own" || setId === "own");
	const [warned, setWarned] = useState(false);
	const [checking, setChecking] = useState(false);
	const [cost, setCost] = useState<Forecast | null>(null);
	const sendWay = vote && way === "both" ? "parallel" : way;
	const key = `${picked.join(",")}|${way}|${rounds}|${vote}|${blockId}|${budget}|${usd}`;
	useEffect(() => {
		if (picked.length < 1) { setCost(null); return; }
		const timer = setTimeout(() => { api<Forecast>(`/rooms/${rid}/forecast`, { blockId, way: sendWay, rounds, vote, models: picked, budgetTokens: budget || undefined, budgetUsd: usd || undefined }).then(setCost, () => setCost(null)); }, 300);
		return () => clearTimeout(timer);
	}, [key]); // eslint-disable-line react-hooks/exhaustive-deps
	// what was checked within the last minutes shows at once (no model is asked); "Prüfen" asks those not checked
	const loadChecks = (models: string[], cached: boolean) => api<{ results: Check[] }>(`/rooms/${rid}/check`, { models, ...(cached ? { cached: true } : {}) }).then((r) => setChecks((cur) => ({ ...(cur ?? {}), ...Object.fromEntries(r.results.map((x) => [x.model, x])) })));
	const check = async () => {
		setChecking(true); setWarned(false);
		try { await loadChecks(picked, false); }
		catch { /* the line below stays as it was */ }
		finally { setChecking(false); }
	};
	const red = picked.filter((m) => checks?.[m]?.light === "red");
	// after the warning: without the red models when enough remain, else with all of them
	const without = picked.filter((m) => !red.includes(m)), dropRed = warned && red.length > 0 && without.length >= limits.minModels;
	// what the token budget costs at the models chosen: their average list price from the forecast (server/forecast.ts);
	// nothing where a model has no price
	const rate = cost?.usd && !cost.usdPartial && cost.tokens.high > 0 ? cost.usd.high / cost.tokens.high : 0;
	const tokensHint = Number(budget) > 0 && rate ? (lang === "de"
		? `${Number(budget).toLocaleString("de-DE")} Tokens ≈ ${(Number(budget) * rate).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ bei diesen Modellen`
		: `${Number(budget).toLocaleString("en-US")} tokens ≈ $${(Number(budget) * rate).toFixed(2)} at these models`) : "";
	const tooSmall = !!cost && ((Number(budget) > 0 && Number(budget) < cost.tokens.low) || (!!cost.usd && !cost.usdPartial && Number(usd) > 0 && Number(usd) < cost.usd.low));
	const start = () => { if (red.length && !warned) { setWarned(true); return; } setWarned(false); askToNotify(); return act(() => api(`/rooms/${rid}/run`, { blockId, way: sendWay, rounds, ...(vote ? { vote: true } : {}), models: dropRed ? without : picked, perModel, budgetTokens: budget || undefined, budgetUsd: usd || undefined })).then((ok) => { if (ok) onStarted?.(); return ok; }); };
	const choosePreset = (x: Preset | "own") => { if (x === "own") { setAdvanced(true); return; } const q = presetParams(x, defaults.rounds); setVote(false); setWay(q.way); setRounds(q.rounds); };
	const chooseSet = (x: SetId | "own") => { if (x === "own") { if (setId !== "own") setChosen(new Set(picked)); setAdvanced(true); } setSetId(x); };
	// a set's models with their lights, or why it cannot be made
	const setDetail = (id: SetId, what: string) => { const r = made[id]; return r.why ? (p.setWhy[r.why.code] ?? p.setWhy.models!)(r.why.n) : <>{r.named ? `${p.namedSet} · ` : `${what} · `}{r.models.map((m) => `${LIGHT[checks?.[m]?.light ?? "grey"]} ${m}`).join(", ")}</>; };
	const providers = new Set(made.strong.models.map(providerOf)).size || 3;
	// the guide: the models of both sets are checked on entering step 4 (once), and it learns what is picked
	const checkedOnEntry = useRef(false);
	useEffect(() => {
		if (guided !== "models" || checkedOnEntry.current || !available.length) return;
		checkedOnEntry.current = true;
		const both = [...new Set([...made.strong.models, ...made.cheap.models, ...picked])].slice(0, limits.maxModels);
		if (both.length) { setChecking(true); void loadChecks(both, false).catch(() => {}).finally(() => setChecking(false)); }
	}, [guided]); // eslint-disable-line react-hooks/exhaustive-deps
	const redCount = red.length;
	useEffect(() => { onPick?.({ picked: picked.length, red: redCount }); }, [picked.join(","), redCount]); // eslint-disable-line react-hooks/exhaustive-deps
	const presetChoice = (
		<>
			<Options label={p.preset} tip="preset" lang={lang} value={preset} onChange={choosePreset} options={[
				{ value: "quick", label: p.quick, detail: p.quickIs },
				{ value: "thorough", label: p.thorough, detail: p.thoroughIs(preset === "thorough" ? rounds : defaults.rounds ?? PRESET_ROUNDS) },
				...(preset === "own" ? [{ value: "own" as const, label: p.ownSetting, detail: p.ownSettingIs }] : []),
			]} />
			{roundsSoFar > 0 && !vote ? <p className="fp-meta">{p.goesOn(roundsSoFar + 1, rounds)}</p> : null}
		</>
	);
	const noneYet = ownAccess ? <p className="fp-empty">{p.noOwnModels} <a href="/settings#access">{p.toAccess}</a></p> : <p className="fp-empty">{p.noModels}</p>;
	const setChoice = (
		<Options label={p.modelSet} tip="modelset" lang={lang} value={setId} onChange={chooseSet} options={[
			{ value: "strong", label: p.strong, detail: setDetail("strong", p.strongIs(providers)), disabled: !!made.strong.why },
			{ value: "cheap", label: p.cheap, detail: setDetail("cheap", p.cheapIs), disabled: !!made.cheap.why },
			{ value: "own", label: p.own, detail: setId === "own" && own.length ? own.join(", ") : p.ownIs },
		]} />
	);
	const usdField = (
		<div className="fp-row">
			<Field label={t.usd} tip="budgetusd" lang={lang} type="number" min={0.01} step={0.01} max={Number.isFinite(mostUsd) ? mostUsd : undefined} value={usd} onChange={(e) => setUsd(e.target.value)} />
			{tokensHint ? <span className="fp-meta">{t.tokens}: {tokensHint}</span> : null}
		</div>
	);
	const more = (
		<details className="fp-fold fp-advanced" open={advanced} onToggle={(e) => setAdvanced((e.target as HTMLDetailsElement).open)}>
			<summary>{p.advanced}</summary>
			<fieldset className="fp-models">
				<legend>{t.pick(limits.minModels, limits.maxModels)}</legend>
				{available.map((m) => <Tick key={m.label} label={`${LIGHT[checks?.[m.label]?.light ?? "grey"]} ${m.label}`} title={lightText(t, checks?.[m.label])} tip="models" lang={lang} checked={setId === "own" ? chosen.has(m.label) : picked.includes(m.label)} disabled={setId === "own" && !chosen.has(m.label) && own.length >= limits.maxModels} onChange={(e) => { const n = new Set(setId === "own" ? chosen : picked); if (e.target.checked) n.add(m.label); else n.delete(m.label); setChosen(n); setSetId("own"); }} />)}
			</fieldset>
			<Tick label={t.voteOnly} tip="vote" lang={lang} checked={vote} onChange={(e) => { setVote(e.target.checked); if (e.target.checked && way === "both") setWay("parallel"); }} />
			<Choice label={t.way} tip="way" lang={lang} value={way} onChange={(e) => setWay(e.target.value as Way)}>{vote ? null : <option value="both">{t.wayBoth}</option>}<option value="parallel">{t.wayB}</option><option value="turns">{t.wayA}</option></Choice>
			<div className="fp-row">
				<Field label={t.rounds} tip="rounds" lang={lang} type="number" min={0} max={8} disabled={vote} value={vote ? 1 : rounds} onChange={(e) => setRounds(Math.min(8, Math.max(0, Number(e.target.value) || 0)))} />
				{ownAccess ? null : <Field label={p.perModel} tip="advanced" lang={lang} type="number" min={1} max={limits.maxPerModel} value={perModel} onChange={(e) => setPerModel(Math.min(limits.maxPerModel, Math.max(1, Number(e.target.value) || 1)))} />}
				<Field label={t.tokens} tip="budget" lang={lang} type="number" min={1000} step={1000} max={Number.isFinite(most) ? most : undefined} value={budget} onChange={(e) => setBudget(e.target.value)} />
				{tokensHint ? <span className="fp-meta">{tokensHint}</span> : null}
			</div>
		</details>
	);
	const checkPart = (
		<>
			{picked.length < limits.minModels ? <p className="fp-meta">{t.need(limits.minModels)}</p> : null}
			<div className="fp-row">
				<Act label={checking ? t.checkingModels : t.checkModels} tip="modelcheck" lang={lang} disabled={checking || !picked.length} onClick={() => void check()} />
			</div>
			{checks ? <ul className="fp-checks">{picked.filter((m) => checks[m]).map((m) => { const c = checks[m]!; return <li key={m} className={c.light === "red" ? "fp-error" : "fp-meta"}>{LIGHT[c.light]} {m}: {lightText(t, c)} <span className="fp-meta">· {t.checkedAgo(Math.max(0, Math.round((Date.now() - c.ts) / 60_000)))}</span></li>; })}</ul> : null}
		</>
	);
	const preview = cost ? <CostPreview lang={lang} t={t} cost={cost} models={picked.length} tooSmall={tooSmall} /> : null;
	const startRow = (
		<>
			{warned && red.length ? <p className="fp-error" role="alert">{t.redWarn(red.map((m) => `${m}: ${lightText(t, checks?.[m])}`).join("; "))}</p> : null}
			<div className="fp-row">
				<Act kind="primary" label={warned ? (dropRed ? t.startWithout : t.startAnyway) : t.start} tip="start" lang={lang} disabled={active || picked.length < limits.minModels} onClick={() => void start()} />
				{guided ? null : <Act kind="danger" label={t.stop} tip="stop" lang={lang} disabled={!active} onClick={() => void act(() => api(`/rooms/${rid}/stop`, {}))} />}
			</div>
		</>
	);
	// the guide (Guide.tsx) shows the models in step 4 and the way, the budget and the start in step 5, from one form
	if (guided) return (
		<div className="fp-step">
			{!available.length ? noneYet : guided === "models" ? <>{setChoice}{checkPart}{more}</> : <>{presetChoice}{usdField}{preview}{startRow}</>}
		</div>
	);
	return (
		<details className="fp-fold" id="fp-startrun" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && available.length) void loadChecks(available.slice(0, 16).map((m) => m.label), true).catch(() => {}); }}>
			<summary>{heading ?? p.startRun}</summary>
			{available.length ? <>{presetChoice}{setChoice}{usdField}{more}{checkPart}{preview}</> : noneYet}
			{startRow}
		</details>
	);
}
