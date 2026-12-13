// The guided path for a new room (docs/forum-bedienung-plan-2026-11-29.en.md, 4.6): whether it shows and where it
// begins for each room state and role, a skipped workspace goes on, a red model holds step 4 until the person goes on
// anyway, and a viewer has no guide.
import test from "node:test";
import assert from "node:assert/strict";
import { hadRun, nextOpen, showGuide, startStep, stepState, type GuideState, type StepProgress } from "../client/lib/guide.ts";

const room = (o: Partial<GuideState> = {}): GuideState => ({ canWrite: true, tasks: 0, ran: false, linked: false, skipped: false, left: false, forTask: false, ...o });
const progress = (o: Partial<StepProgress> = {}): StepProgress => ({ linked: false, skipped: false, taskMade: false, picked: 0, red: 0, min: 3, anyway: false, ...o });

test("the step for each room state: new, linked or skipped, a task without a run, the guide for a task", () => {
	assert.deepEqual([showGuide(room()), startStep(room())], [true, 1]);
	assert.equal(startStep(room({ linked: true })), 3);
	assert.equal(startStep(room({ skipped: true })), 3);
	assert.deepEqual([showGuide(room({ tasks: 1 })), startStep(room({ tasks: 1, linked: true }))], [true, 4]);
	// once a run started, or the person left it, the room shows its panes; the guide for a task still opens at step 3
	assert.equal(showGuide(room({ tasks: 1, ran: true })), false);
	assert.equal(showGuide(room({ left: true })), false);
	assert.deepEqual([showGuide(room({ tasks: 2, ran: true, left: true, forTask: true })), startStep(room({ tasks: 2, ran: true, forTask: true }))], [true, 3]);
});

test("a viewer has no guide, not even for a task", () => {
	assert.equal(showGuide(room({ canWrite: false })), false);
	assert.equal(showGuide(room({ canWrite: false, forTask: true })), false);
});

test("Weiter: at once on step 1; a skipped workspace goes on; the task must be there; step 5 starts instead", () => {
	assert.equal(nextOpen(1, progress()), true);
	assert.equal(nextOpen(2, progress()), false);
	assert.equal(nextOpen(2, progress({ skipped: true })), true);
	assert.equal(nextOpen(2, progress({ linked: true })), true);
	assert.equal(nextOpen(3, progress()), false);
	assert.equal(nextOpen(3, progress({ taskMade: true })), true);
	assert.equal(nextOpen(5, progress({ taskMade: true, picked: 3 })), false);
});

test("a red model holds step 4 until the person goes on anyway; fewer than three models hold it too", () => {
	assert.equal(nextOpen(4, progress({ picked: 3 })), true);
	assert.equal(nextOpen(4, progress({ picked: 2 })), false);
	assert.equal(nextOpen(4, progress({ picked: 3, red: 1 })), false);
	assert.equal(nextOpen(4, progress({ picked: 3, red: 1, anyway: true })), true);
	assert.equal(nextOpen(4, progress({ picked: 2, anyway: true })), false);
});

test("a room has had a run: its run is shown, or a task has a document (a run no longer remembered)", () => {
	assert.equal(hadRun(null, []), false);
	assert.equal(hadRun(null, [{ doc: null, heads: {} }]), false);
	assert.equal(hadRun({ runId: "r1" }, [{ doc: null, heads: {} }]), true);
	assert.equal(hadRun(null, [{ doc: null, heads: { B: 3 } }]), true);
});

test("the bar of steps", () => {
	assert.deepEqual([1, 2, 3, 4, 5].map((s) => stepState(s as 1, 3)), ["done", "done", "now", "next", "next"]);
});
