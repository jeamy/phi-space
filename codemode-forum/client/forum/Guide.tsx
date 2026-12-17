"use client";
// The guided path for a new room (docs/forum-bedienung-plan-2026-11-29.en.md, 4.6): a bar of five steps, one step
// shown, "Zurück" and "Weiter", and on every step "Alle Bereiche zeigen", which leaves the guide for the room's panes.
// The steps use the forms of the folds (RoomLink.tsx, TaskForm.tsx, RunForm.tsx); client/lib/guide.ts says where the
// guide begins and when "Weiter" is open.
import { useEffect, useState } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { api, firstLine } from "../lib/api.ts";
import type { Block, ModelEntry, Models, Snapshot } from "../lib/forum-types.ts";
import { nextOpen, STEPS, stepState, type GuideStep } from "../lib/guide.ts";
import type { Text } from "../lib/texts.ts";
import type { Lang } from "../lib/theme.ts";
import { Act } from "./controls.tsx";
import type { RoomRow } from "./ForumPage.tsx";
import { RoomLinkForm } from "./RoomLink.tsx";
import { StartRun } from "./RunForm.tsx";
import { NewTask } from "./TaskForm.tsx";
import type { PageText } from "./texts.ts";

type Access = { owner: { id: string; name: string }; members: Array<{ id: string; name: string }>; viewers: Array<{ id: string; name: string }> };

export function Guide({ lang, p, t, room, rid, login, row, snap, blocks, block, available, ownAccess, sets, limits, start, forTask, skipped, onSkip, onLeave, onMade, onDone, act }: {
	lang: Lang; p: PageText; t: Text; room: string; rid: string; login: boolean; row: RoomRow | null | undefined; snap: Snapshot; blocks: Block[]; block: Block | null;
	available: ModelEntry[]; ownAccess?: boolean; sets?: Models["sets"]; limits: Snapshot["limits"]; start: GuideStep; forTask: boolean; skipped: boolean;
	onSkip: () => void; onLeave: () => void; onMade: (blockId: string) => void; onDone: () => void; act: (fn: () => Promise<unknown>) => Promise<boolean>;
}) {
	const [step, setStep] = useState<GuideStep>(start);
	const [made, setMade] = useState<string | null>(null);
	const [pick, setPick] = useState({ picked: 0, red: 0 });
	const [anyway, setAnyway] = useState(false);
	// linked here: "Weiter" opens at once, before the room's snapshot says so
	const [linkedHere, setLinkedHere] = useState(false);
	const owner = !login || row?.role === "owner";
	const linked = !!snap.link || linkedHere;
	// the guide for a task goes on with the task made in it; a new room's guide with the room's task
	const task = forTask ? (made ? blocks.find((b) => b.blockId === made) ?? null : null) : block;
	const progress = { linked, skipped, taskMade: !!task, picked: pick.picked, red: pick.red, min: limits.minModels, anyway };
	const open = nextOpen(step, progress);
	const go = (s: number) => setStep(Math.min(5, Math.max(1, s)) as GuideStep);
	return (
		<section className="fp-guide" aria-label={p.guide}>
			<h2>{p.guideTitle} <HelpTip id="guide" lang={lang} label={p.guideTitle} /></h2>
			<ol className="fp-guidebar">
				{STEPS.map((s) => <li key={s} className={`fp-guidestep fp-guidestep--${stepState(s, step)}`} aria-current={s === step ? "step" : undefined}><span className="fp-guiden">{s}</span> {p.steps[s - 1]}</li>)}
			</ol>
			{block?.direct ? <p className="fp-meta" role="note">{p.directGuide(block.direct)} <Act label={p.allPanes} tip="directcalls" lang={lang} onClick={onLeave} /></p> : null}
			<div className="fp-guidebody">
				{step === 1 ? <RoomStep lang={lang} p={p} room={room} login={login} row={row} /> : null}
				{step === 2 ? (
					<>
						<p className="fp-meta">{p.wsStep}</p>
						{owner ? <RoomLinkForm lang={lang} p={p} rid={rid} act={act} guided onLinked={setLinkedHere} /> : linked ? null : <p className="fp-meta">{p.ownerLinks}</p>}
						{linked ? <p role="status">{p.isLinked}</p> : <div className="fp-row"><Act label={p.skipWs} tip="guide" lang={lang} onClick={() => { onSkip(); go(3); }} /></div>}
					</>
				) : null}
				{step === 3 ? (task ? <p role="status">{p.taskMade(task.name ?? firstLine(task.brief, 60))}</p> : (
					<NewTask lang={lang} p={p} t={t} rid={rid} open linked={linked} guided others={blocks.filter((b) => b.doc).map((b) => ({ blockId: b.blockId, label: b.name ?? firstLine(b.brief, 50) }))} act={act} onMade={(id) => { setMade(id); onMade(id); go(4); }} />
				)) : null}
				{(step === 4 || step === 5) && task ? (
					<StartRun key={task.blockId} lang={lang} p={p} t={t} rid={rid} blockId={task.blockId} available={available} ownAccess={ownAccess} sets={sets} pictures={(task.images ?? 0) > 0} roundsSoFar={0} limits={limits} visitorUsd={snap.visitorUsd ?? 0} defaults={snap.defaults ?? {}} active={!!snap.run?.active} heading={null} act={act}
						guided={step === 4 ? "models" : "run"} onPick={setPick} onStarted={onDone} />
				) : null}
				{step === 4 && pick.red > 0 && !anyway ? <div className="fp-row"><Act label={p.goOnAnyway} tip="guide" lang={lang} onClick={() => { setAnyway(true); go(5); }} /></div> : null}
			</div>
			<div className="fp-row fp-guidenav">
				<Act label={p.backStep} tip="guide" lang={lang} disabled={step === 1} onClick={() => go(step - 1)} />
				{/* step 3 without a task: "Aufgabe anlegen" goes on by itself, so no second, greyed-out "Weiter" beside it */}
				{step === 3 && !task ? <span className="fp-meta">{p.createGoesOn}</span>
					: step < 5 ? <Act kind="primary" label={p.nextStep} tip="guide" lang={lang} disabled={!open} onClick={() => go(step + 1)} /> : null}
				<span className="fp-spacer" />
				<Act label={p.allPanes} tip="guide" lang={lang} onClick={onLeave} />
			</div>
		</section>
	);
}

/** Step 1: the room's name, the person's role, who is in it (for its owner) and where to invite people. */
function RoomStep({ lang, p, room, login, row }: { lang: Lang; p: PageText; room: string; login: boolean; row: RoomRow | null | undefined }) {
	const [access, setAccess] = useState<Access | null>(null);
	const owner = login && row?.role === "owner";
	useEffect(() => { if (owner) api<Access>(`/rooms/${encodeURIComponent(room)}/access`).then(setAccess).catch(() => {}); }, [owner, room]);
	return (
		<div className="fp-step">
			<p><b>{room}</b>{row ? <span className="fp-meta"> · {p.role[row.role]}</span> : null}</p>
			<p className="fp-meta">{p.roomStep}</p>
			{access ? <p className="fp-meta">{p.inRoom([access.owner, ...access.members, ...access.viewers].map((x) => x.name).join(", "))}</p> : null}
			{owner ? <p><span className="act"><a className="b" href="/settings">{p.invitePeople}</a><HelpTip id="invite" lang={lang} label={p.invitePeople} /></span></p> : null}
		</div>
	);
}
