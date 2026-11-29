// The guided path for a new room (docs/forum-bedienung-plan-2026-11-29.en.md, 4.6): five steps, 1 Raum · 2 Workspace ·
// 3 Aufgabe · 4 Modelle · 5 Lauf. Whether the guide shows, where it begins or resumes, and when "Weiter" is open, from
// the room's state and the person's choices so far. Pure: client/forum/Guide.tsx shows it, tests/guide.test.ts holds it.
export type GuideStep = 1 | 2 | 3 | 4 | 5;
export const STEPS: readonly GuideStep[] = [1, 2, 3, 4, 5];

export type GuideState = {
	/** The person may write here (a viewer gets no guide, only the status line). */
	canWrite: boolean;
	/** The room's tasks. */
	tasks: number;
	/** A run was started in the room (the snapshot's run, active or ended). */
	ran: boolean;
	linked: boolean;
	/** The person went on without a workspace (kept per room in the browser). */
	skipped: boolean;
	/** The person left the guide for the room's panes (kept per room in the browser). */
	left: boolean;
	/** "Neue Aufgabe, geführt" in a room with tasks: the guide for one more task, from step 3. */
	forTask: boolean;
};

/** Whether a room has had a run: its last run is shown, or a task has a document (a room whose run is no longer
 *  remembered, worked on before the guide existed, does not open on it). */
export const hadRun = (run: unknown, blocks: ReadonlyArray<{ doc: unknown; heads: object }>) => !!run || blocks.some((b) => !!b.doc || Object.keys(b.heads).length > 0);

/** A new room opens on the guide; so does a room with tasks but no run yet (it resumes), and the guide for a task. */
export function showGuide(s: GuideState): boolean {
	if (!s.canWrite) return false;
	if (s.forTask) return true;
	return !s.left && !s.ran;
}

/** Where the guide begins, or resumes after a reload: a task without a run at step 4, a linked or skipped workspace at
 *  step 3, else step 1; the guide for a task at step 3. */
export function startStep(s: GuideState): GuideStep {
	if (s.forTask) return 3;
	if (s.tasks > 0) return 4;
	if (s.linked || s.skipped) return 3;
	return 1;
}

export type StepProgress = {
	linked: boolean;
	skipped: boolean;
	/** The task of this guide is there (created here, or the room's for a resumed guide). */
	taskMade: boolean;
	/** Step 4: the models picked, the red ones among them, whether the person goes on anyway. */
	picked: number;
	red: number;
	min: number;
	anyway: boolean;
};

/** Whether "Weiter" is open on a step. Step 5 has none: starting the run ends the guide. */
export function nextOpen(step: GuideStep, x: StepProgress): boolean {
	switch (step) {
		case 1: return true;
		case 2: return x.linked || x.skipped;
		case 3: return x.taskMade;
		case 4: return x.picked >= x.min && (x.red === 0 || x.anyway);
		case 5: return false;
	}
}

/** What the bar of steps shows: each step done (before the one shown), shown, or to come. */
export const stepState = (step: GuideStep, shown: GuideStep): "done" | "now" | "next" => (step < shown ? "done" : step === shown ? "now" : "next");

/** The keys the browser keeps per room (inside try and catch: without them the guide shows again, which is harmless). */
export const guideKey = (room: string, what: "left" | "skipped") => `forum-guide-${what}:${room}`;
