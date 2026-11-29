# FORUM: simpler to operate (plan, 2026-11-29)

Status: proposed on 2026-11-29; phase 0 done (9e9d35b), phases 4, 5, 1, 2, 3 and 6 done (2026-11-29, below). Starting point: `codemode-forum/` as of commit `78b8b3a` on master,
phases 0 to 5 of `docs/forum-seite-plan-2026-11-26.en.md` done and its page as described in section 3 below.
Depends on a change being made at the same time (section 2, *Dependency*), which this plan does not plan again.

## 1. Goal

A person who opens a new room reaches a running table without knowing the page's sections, sees at any time in one
line what the room is doing and what it waits for, chooses between two ways of working and two sets of models instead
of a list of options, sets the budget in dollars with a preview of the cost, learns before the start which model will
not answer, and takes a result over in one step. The expert's sections stay where they are, one click away.

## 2. What is given

**The person's wishes (2026-11-29):**

| # | Wish | Section |
|---|---|---|
| 1 | A guided path room → workspace → task → models → run, one step at a time with "Weiter", for a new room; the expert sections stay reachable | 4.6 |
| 2 | A status line at the top of a room: the next step in plain words, a button for the obvious action | 4.5 |
| 3 | Fewer ways of working: "Schnell" (table B, 2 rounds) and "Gründlich" (both tables, then the comparison); table A and the fine settings under "Erweitert" | 4.3 |
| 4 | Model sets instead of ticks ("Stark (3 Anbieter)", "Günstig"); every model checked before the start (a roll call without budget) as a traffic light; provider failures (quota, HTTP 429, a rejected parameter) visible before the run | 4.1, 4.3 |
| 5 | The budget in dollars instead of tokens, with a preview of the cost before the start | 4.2 |
| 6 | "Ergebnis übernehmen" as one step: accept the version, save it into the project folder, download it | 4.4 |
| 7 | The administrator's model list for a ChatGPT sign-in (`openai-codex`) shows only the models that sign-in reaches, and "Testen" uses one of them | 4.1 |

**What use showed** (room sternhimmel, 2026-11-28/29):

- Runs often ended at the budget during a revision, without a final ballot.
- Every new run began again at round 1.
- The page did not say why a run ended.
- The choice of models failed at the roll call several times: an Anthropic key at its limit, a Mistral tier without
  Large, OpenAI models not in the ChatGPT catalog, a model refusing `reasoning_effort`, HTTP 429. Each time only after
  Start, and each time paid from the run's budget.
- The headings of the page's sections stayed the same during a run ("Einen Lauf starten" while a run was going). This
  plan reads that as the headings of the page's folds, not the sections of the document; section 4.5 answers it.

**Dependency (being implemented now by the person, in `server/run.ts` and the client):** rounds counted across runs
(a new run on a task goes on from the round where the last one stopped), a final-ballot mode with a budget reserve (a
run keeps a share of its budget for the last ballot instead of spending it in the revision), and the end reason shown
on the page. This plan builds on all three and does not change `server/run.ts` beyond what section 4.2 names, which is
agreed with that change first: the budget reserve is a share of the budget and holds the same whether the budget is
tokens or dollars.

## 3. The page today

Read from `client/forum/RoomPlace.tsx`, `client/forum/AdminPlace.tsx`, `client/forum/SaveDocs.tsx`, `client/panes.tsx`
and `client/lib/use-room.ts` at `78b8b3a`.

**The room's bar** (`fp-roombar`): the room's name, live or offline, the person's role, and on a medium screen the
button "Dateien zeigen". Nothing about the run.

**Three panes.** Above 1100 px side by side (Dateien, Tisch, Plan); from 760 px Tisch and Plan, Dateien as a drawer;
below that one pane with a bar of the three at the bottom (the Tisch tab carries the number of open questions to the
person).

| Pane | What is in it, top to bottom |
|---|---|
| Dateien | the task's sources (a line each); fold "Dateien der Kopie" (open); fold "Dateien in den Projektordner" (closed, only when linked); fold "Bilder für die Modelle" (open when there are pictures); Skripte; Quellenregister |
| Tisch | the task choice (when more than one); the brief and criteria; fold "Neue Aufgabe" (open only when the room has no task); the run panel (only when the run is on the task shown); fold "Einen Lauf starten" (closed; only once a task exists); fold "Workspace" (owner only, closed); fold "Voreinstellungen des Raums" (owner only, closed); an error line; the discussion (decisions, understandings, ballots, objections, threads, the field to say something) |
| Plan | the table choice (when both tables have a document); the comparison panel; fold "In den Projektordner speichern" (when linked); the document: the version choice, "vergleichen mit", the size, the check chip, the accepted chip, the links "Ergebnis mit Anhang (.md)" and "diese Fassung (.md)", the findings, "👍 Diese Fassung annehmen", the objection row, the sections |

**From a new room to a running table** (an owner who wants the workspace's material, the room without defaults):

1. On the rooms page: the name, "Raum anlegen" (2 actions).
2. In the room the fold "Neue Aufgabe" is open, but the material of the workspace is offered only once the room is
   linked, and the fold "Workspace" that links it sits below it, below "Einen Lauf starten" and the run panel when they
   are there. So: open "Workspace" (1), wait for it to load, fill up to four fields (workspace and path to read,
   workspace and path of the project folder), "Einwilligung erbitten" opens spaces-files in another tab where the
   folders' owner grants them, back on the page "Prüfen" (1) and "Verbinden" (1).
3. Back up to "Neue Aufgabe": kind, name, brief (at least 20 characters), the document's language, outline, criteria,
   documents, pictures and the tick "Material aus dem Workspace mitnehmen", then "Aufgabe anlegen" (at least 2).
4. Open "Einen Lauf starten" (1); tick three to five models out of every allowed model (3 or more); choose one of
   three ways of working (default: both tables); rounds; the budget in tokens; "Lauf starten" (1).

That is a dozen actions or more in four folds, in an order on screen that is the reverse of the order of doing it.
With room defaults the models are ticked already. A member who is not the owner sees no "Workspace" fold at all and
cannot tell whether the room is linked except by the material line.

**During a run** the state is in the run panel in the Tisch pane only, as pills: running or ended, the table, phase
and round, whose turn, sections written, items, tokens against the budget (dollars beside it when the provider
reports them), approvals, and an end pill. At `78b8b3a` that pill knows budget, too few models, no majority and failed
checks, and shows every other reason (`pictures`, `other`, `stalled`) as "festgefahren"; phase 0 (section 2) replaces
this. The last failure of a model is a note line,
one at a time. The panel shows only when the run is on the task shown. Whether a question waits for the person is a
number on the Tisch tab on a phone, and a thread marked "Frage an dich" somewhere in the discussion.

**Ways of working:** a choice of three in "Einen Lauf starten" (both tables, table B, table A), with rounds and budget
beside it; the room defaults repeat the same three, plus agents per model and the waiting time.

**Models:** every allowed model as a tick, by its label `provider/id`, with nothing about price, provider state or
whether it answers. Failures appear only after Start, at the roll call, which is the first work item of the run and
is paid from its budget; a run with fewer than three answering models ends ("zu wenige Modelle").

**Budget:** tokens, in a number field, capped for a member by the administrator's largest run budget
(`FORUM_RUN_BUDGET_TOKENS`, default 300 000) and the room's. The server takes a dollar budget already
(`startRun` reads `budgetUsd`; `overBudget` in `server/run.ts` ends at tokens or dollars, whichever comes first), but
the page never sends one. No estimate of the cost before the start.

**Taking a result over** is three places: "👍 Diese Fassung annehmen" in the document (it accepts the version shown,
which is the result after a run with both tables, else the newest, and stops a run on that task); the fold "In den
Projektordner speichern" (file name, "Speichern"); and the link "Ergebnis mit Anhang (.md)", which opens the Markdown in
a new tab rather than downloading it. A room with "Beim Annehmen in den Projektordner speichern" saves on acceptance by
itself (`hub.ts` `#saveAccepted`, save ID `acc-<block>-<table>-<version>`).

**Administration** (settings page, administrators only): the card "Modelle und Anbieter" per model process, each
provider with "Schlüssel eintragen", the sign-in, "Testen", "Entfernen"; the card "Erlaubte Modelle", one fold per
provider with a tick per model of pi-ai's `getAvailable()`; "Recherche"; "Grenzen" in calls and tokens.
For `openai-codex` (the ChatGPT sign-in) pi-ai 1.6.1 has a fixed catalog of ten models
(`providers/data/openai-codex.json`); pi-ai has a hook for catalogs fetched from the provider (`refreshModels`), but in
1.6.1 only one provider uses it, not `openai-codex`. So the list shows all ten whether the account reaches them or
not, and "Testen" (`providerTest` in `server/llm.ts`) asks the cheapest of them by list price, which need not be one the
sign-in reaches.

## 4. The changes

Common to all of them: every new control is a wrapper of `client/forum/controls.tsx` with a label and a tip; a tip's
ID is lowercase letters only (`tests/page.test.ts` holds `tip="[a-z]+"`), has a German and an English text in
`client/lib/tips.ts` and links to a section of an article in `client/help/articles.ts` that exists in both languages
(`tests/help.test.ts`). The decisions of each change live in a pure module under `client/lib/` that the tests import
under node, as `tests/help.test.ts` imports `client/lib/tips.ts`; the components only show what those modules return.
`client/panes.tsx` and `client/lib/use-room.ts` are shared with the expert view (`/expert`), which has to keep working.
The page's style sheet sets no width above 360 px. The Rust space server (`codemode-forum/rust/forum-space`) knows no
entry type of the forum, so no change here needs Rust work.

### 4.1 The check of the models before the start, and what a sign-in reaches (wishes 4 and 7)

**What the person sees.** Beside every model of a run, in the set and in "Erweitert", a light:

| Light | Meaning, as the page says it |
|---|---|
| green | "antwortet (1,2 s)" |
| yellow | "gerade zu viele Anfragen beim Anbieter (429), gleich noch einmal prüfen" |
| red | one sentence for the cause: "Kontingent des Schlüssels aufgebraucht", "dieses Modell gehört nicht zum Katalog der Anmeldung", "lehnt einen Parameter ab (reasoning_effort)", "Zugang ungültig", or the provider's message cut to a line |
| grey | "noch nicht geprüft" |

The check runs by itself when the models step of the guide (4.6) opens and when a set is chosen, and again with
"Prüfen" (tip `modelcheck`); a result is kept for some minutes and shown with its age. A red model in the choice makes
"Lauf starten" say so ("M2 antwortet nicht: …; ohne es starten?"), and a set replaces it with the next model of the same
set when there is one.

The administrator sees in "Erlaubte Modelle", for a sign-in such as ChatGPT, only the models that sign-in reaches; the
others sit in a closed fold "mit dieser Anmeldung nicht erreichbar (n)", each with its reason, and "Erreichbarkeit neu
prüfen" (tip `reach`). "Testen" asks the cheapest model that was reached.

**How it works.** One check machine serves both:

- `server/llm.ts`: `llmCheck(model)`, one call of a few tokens with the same call options as `llmText` (the shared call
  gate, `reasoning: "low"` and `THINKING_ROOM` for a model that must think, the same timeouts), so a model that refuses
  a parameter the run sends is red in the check too. The options `llmText` builds go into one helper both use. Which
  models it may ask differs by caller: a room's check takes them from the allowed list (`whitelist`), the reach check
  from `getAvailable(provider)`, as `providerTest` does today, since right after a sign-in no model of it is allowed
  yet. `providerTest` uses the cheapest reached model.
- `server/llm-errors.ts` (new, pure): `classify(message, status)` turns a provider's failure into `quota`, `rate`,
  `param`, `catalog`, `auth` or `other`, with the plain sentence.
- `server/model-host.ts`: takes `ModelCheck` jobs from the space (as `provider-host.ts` takes provider jobs), runs
  `llmCheck`, writes the result as a `ModelCheck` entry (label, light, cause, message, ms, ts) with a lease of some
  minutes, and books what the call used as a `Spend` of kind `check` on the person's address. A check counts against
  the person's day like their runs, never against a run's budget.
- The reach of a sign-in: after a sign-in by a provider whose access is a subscription (pi-ai's `isSubscription`, which
  `openai-codex` sets) and on the administrator's "Erreichbarkeit neu prüfen", the model process checks every model of
  that provider's catalog, cheapest first, and keeps a `ProviderReach` entry (process, provider, reached, refused with
  cause, ts) for good, replaced by the next check. `adminModels()` marks the refused ones; `llmInfo()` leaves them out,
  so no member ever picks one. When a later pi-ai fetches the `openai-codex` catalog from the provider (its
  `refreshModels` hook), that list replaces the check.
- `server/hub.ts` and `server/index.ts`: `POST /api/rooms/<room>/check` (members and owners; models among the allowed;
  at most a few checks per person and minute, at most one per model while its result is fresh) and the check results in
  the snapshot or in `GET /api/models`; `POST /api/admin/providers/job` takes the kind `reach`.

**Files.** `server/llm.ts`, `server/llm-errors.ts` (new), `server/model-host.ts`, `server/provider-host.ts`,
`server/providers.ts`, `server/models.ts`, `server/hub.ts`, `server/index.ts`; `client/forum/AdminPlace.tsx`,
`client/forum/ModelLights.tsx` (new), `client/lib/forum-types.ts`, `client/lib/tips.ts`, `client/help/articles.ts`.

**Tests.**

- `tests/fakes.ts`: per model a failure mode (a quota message, HTTP 429, "unsupported parameter: reasoning_effort",
  "model not found"), chosen by the room as the fakes are now.
- `tests/checks-models.test.ts` (new): each mode gives its light and sentence; a check is booked as `Spend` kind `check`
  and not on any run; a second check while the first is fresh calls no model; the limit per person holds; a red model
  in the choice is named by the start.
- `tests/llm-errors.test.ts` (new): the classification of real messages as providers send them (kept as strings in the
  test, without keys or account data).
- `tests/providers.ts`: the made-up provider gets a catalog larger than what its sign-in answers; `tests/providers.test.ts`:
  after a sign-in the administrator's list shows only what was reached, "Testen" asks a reached model, the reach is
  kept across a restart of the model process, and a new sign-in checks again.

**State of 4.1 (2026-11-29):** done, with these differences.
- The check goes the way of a run's call: an `LlmCall` of kind `ping` that the model process answers through
  `llmText`, the same call options and call gate as every other call. It is booked as a `Spend` of kind `ping` on
  the day of whoever asked, never on a run. There is no separate `llmCheck` and no `ModelCheck` job.
- `server/llm-errors.ts` (`classify`, `lightOf`, `oneLine`).
- `server/hub.ts` keeps each result as a `ModelCheck` entry. It stands for `FORUM_CHECK_FRESH_S` (300 s); a 429 stands
  30 s, so the check can ask again soon. While a result stands, a check asks no model. `cached: true` asks none; the
  start form uses it when it opens. A check that asks a model counts against four a minute.
- The lights are drawn in the start form of `RoomPlace.tsx`, not in a `ModelLights.tsx`. A red model in the choice
  makes "Lauf starten" warn first; the second click starts without it when enough models remain ("Ohne sie
  starten"), else with all of them. Phase 3's sets will replace a red model.
- The reach: `reachCheck` in `server/llm.ts` (the cheapest first, one after the other), `ProviderReach` by host and
  provider (`server/model-host.ts`, kept for good), the job kind `reach`, `ProviderView.subscription`.
  `whitelist()` leaves out the models a sign-in does not reach, so `llmInfo` and `llmModels` do too.
  `adminModels().unreachable` feeds the closed fold in "Erlaubte Modelle". `providerTest` asks the reached models
  first.
- Help: the lights in `help.topic.runs_and_tables#models`, `help.topic.models_and_providers#reach`; tip `reach`.
- Tests: `tests/llm-errors.test.ts`, `tests/checks-models.test.ts` (the fakes' scenario `lights`), and in
  `tests/providers.test.ts` the made-up provider's sign-in, which does not reach its model "wide".
- Still open:
  - the administrator's list in a process without fakes: covered since by `tests/providers.test.ts` ("the
    administrator's list from a model process without fakes"), pi-ai's Models with the made-up provider's sign-in;
  - the check by hand with a real ChatGPT sign-in: on big (2026-11-29) "Test" of OpenAI answers through the sign-in
    ("Answers (openai/gpt-6.1-terra, 3.6 s)"), and the live run of phase 2 had `openai/gpt-6.1-terra` through it at the
    table. The list of allowed models on big shows all 37 OpenAI models open, without the fold of those not reached:
    the reach check runs only after a sign-in on the page or on "Erreichbarkeit neu prüfen", and none is in the model
    process's log since its start. After "Erreichbarkeit neu prüfen" the list shows 10 models and "not reachable with
    this sign-in (27)": done. Found by it, and fixed (1791be9, 80078d7): the list changed only after a reload, a test
    or reach check said nothing while it ran, and the help did not tell the two buttons apart.

### 4.2 The budget in dollars, with a preview of the cost (wish 5)

**What the person sees.** "Budget" is a dollar field (tip `budgetusd`). Under it, before the start:
"Voraussichtlich $0,60 bis $1,40 für Schnell mit 3 Modellen (Material 12 kB, Dokument 8 Abschnitte)", per model its
share, and which limit ends the run first when that is not the dollar figure ("die Grenze des Betriebs von 300 000
Tokens endet den Lauf vorher, bei etwa $0,90"). A model whose access is a subscription is marked: "ChatGPT-Abo:
Listenpreis zur Orientierung, nicht berechnet; zählt gegen das Kontingent des Abos". A model without a price in the
catalog says "Preis unbekannt", and the preview counts it in tokens. The run panel shows dollars first, tokens second;
after the run the preview stays beside what the run used. The room's defaults and the administrator's limits get their
dollar fields beside the token fields.

**How it works.**

- `server/llm.ts`: `llmInfo()` publishes for each allowed model its price per million tokens (input, output, cache
  read, from pi-ai's `cost`) and whether its provider's access is a subscription. The 64 KiB packing of `models.ts`
  applies to the administrator's list of every model with credentials, not to this list of the allowed ones.
- `server/forecast.ts` (new, pure): `forecast({ way, rounds, round reached so far, models with prices, brief, material
  and document sizes, sections, perModel, reserve })` gives a low and a high estimate in dollars and tokens and the
  calls behind them, work kind by work kind as `server/run.ts` plans them (roll call, kickoff, outline, sections,
  ballots, revisions, comparison, final round). Its token profile per kind is set from the records of real runs that
  `tests/live/collect.ts` gathers, and checked again whenever such records are collected.
- `server/hub.ts` / `server/index.ts`: `POST /api/rooms/<room>/forecast` with the request a start would send. `startRun`
  writes the forecast as an entry of its own (`ForumForecast`, keyed by the run's ID) in the transaction that starts the
  run, so the page can show it beside the usage without a change to `RunInfo` in `server/run.ts`.
- `server/limits.ts` and `server/settings.ts`: `FORUM_RUN_BUDGET_USD` and `FORUM_USD_PER_IP_DAY` (0: none) beside the
  token ceilings, the administrator's `runBudgetUsd` and `personUsdPerDay` within them, the room's `budgetUsd`.
  Tokens stay a hard cap where the operator set one; a member's run is held to both. `spentToday` adds dollars too.
- `server/run.ts`: nothing beyond what the dependency (section 2) brings; its reserve for the final ballot is a share
  of whatever the budget is, and that is agreed with the person before this phase begins.

**Files.** `server/llm.ts`, `server/forecast.ts` (new), `server/limits.ts`, `server/settings.ts`, `server/models.ts`,
`server/hub.ts`, `server/index.ts`; `client/forum/RoomPlace.tsx` (the start and the room's defaults),
`client/forum/AdminPlace.tsx` (the limits), `client/panes.tsx` (the run panel), `client/lib/forum-types.ts`, tips and
help.

**Tests.**

- `tests/forecast.test.ts` (new): the estimate grows with rounds, models, material and the way; "Gründlich" costs more
  than "Schnell"; a subscription model is marked; a model without a price is counted in tokens; the binding limit is
  named.
- `tests/forum.test.ts`: a run with a dollar budget only ends at it (the fakes report `costUsd`, `use()` in
  `tests/fakes.ts`); a member's dollar budget above the room's or the administrator's is cut; the tokens still cap a
  member's run when the operator set them.
- `tests/providers.test.ts` (beside its test of the ceilings): the dollar ceilings are refused above the
  operator's, cut when lowered later, as `checkLimits` does for tokens.

**State of 4.2 (2026-11-29):** done, with these differences.
- `server/forecast.ts` came with phase 1. Phase 2 adds `priced` and `limits` to its input, and `perModel`,
  `usdPartial` and `binding` to its output.
  - Each model gets an equal share of the tokens, at its own price.
  - The dollar figure counts only the models with a price, and says so.
  - `binding` is the limit reached first on the way to the high estimate.
  - The token profile per kind is the installation's measured `Spend` averages, else the defaults; those of draft,
    revise and review come from the live run below. Neither the material's size nor the rounds already reached enter
    it.
- `llmInfo` marks a model `subscription` when its provider's credential is a sign-in that pi-ai calls a
  subscription.
- `startRun` keeps the forecast as a `ForumForecast` entry. The snapshot carries it as `forecast`, and the largest
  member's dollar budget as `visitorUsd`.
- `spentTodayUsd` (`server/models.ts`) is the dollars of an address's day. When `FORUM_USD_PER_IP_DAY` or the
  administrator's `personUsdPerDay` is used up, a member's start is refused.
- The page:
  - The start form has "Budget $" beside "Budget Tokens" (tip `budgetusd`). Whichever is reached first stops the run.
  - Under them `CostPreview` (`RoomPlace.tsx`) shows the preview, with "Anteil je Modell" as a fold.
  - The run panel shows the dollars first, then the tokens, then "erwartet" with the stored forecast.
  - The room's defaults and the administrator's limits have their dollar fields.
- `server/run.ts` is unchanged. Before the first call of a run has booked, a call's dollars are not known (its
  `estimate`), so the calls admitted at the start, the roll call, all go out even when a dollar budget alone is smaller.
  `tests/forum.test.ts` holds that a run ends at the dollars after the roll call.
- Tests:
  - `tests/forecast.test.ts`: the shares, a subscription, an unknown price, both tables against one, and the
    binding limit in either unit.
  - `tests/forum.test.ts`:
    - a run with a dollar budget only;
    - a member's $5 cut to `FORUM_RUN_BUDGET_USD` with the tokens' default kept;
    - the dollars per address and day used up;
    - the stored forecast.
  - `tests/providers.test.ts`: the dollar ceilings.
- The live run (phase 2's evidence), on this machine, a stack of its own on a new store:
  - The website brief (`docs/live/brief-website.md` with `website-requirements.md`), Schnell (table B, 2 rounds),
    budget $2, three models: `openrouter/mistralai/codestral-2508`, `openrouter/openai/gpt-6.1-terra` and
    `openai/gpt-6.1-terra` through the ChatGPT sign-in (a subscription). Made by `tests/live/run.ts`, read by
    `tests/live/collect.ts`.
  - Before it, the preview said 22 to 36 calls, 68 900 to 150 900 tokens, $0.09 to $0.20, with 5 sections guessed.
  - The run took 10.1 minutes and ended after its rounds, with no majority. It made 55 calls, used 391 027 tokens and
    cost $0.34 at list prices; the subscription's share, $0.15, is a list price, not charged. It wrote 8 sections.
  - Why it was out by 2.6 times:
    - The default tokens of a call were too low. A revision used 13 900 on average (default 5 000), a review 13 500
      (7 000), a draft 5 100 (3 500): each reads the whole document.
    - The section guess was 5 against 8 written.
    - The discussion's replies (7 calls, 11 000 tokens) are not counted.
  - After it, with the run's calls measured, the same task's preview says 111 400 to 303 500 tokens and $0.15 to
    $0.41. The dollars hold the run; the tokens stay under it by the sections.
  - Two changes came of it:
    - The defaults of draft, revise and review are the measured ones (5 000, 14 000, 13 500).
    - The preview says "nach den Aufrufen der letzten Zeit" only when a kind of work the run makes was measured. The
      checks of the models (`ping`) and the roll call alone left it saying so before the first run, which was wrong.
  - Done since: a task without an outline takes the average sections of the documents the installation's last runs
    wrote (`sectionsGuess`, the newest 20 `ForumRunDone`), else 8 (`DEFAULT_SECTIONS`); table B's discussion counts
    (each model answers the kickoff at least; at most two more kickoffs each and an answer each in every round).
    `tests/forecast.test.ts` holds that this run lies within the forecast made of its own averages (55 calls in 29 to
    60, 391 027 tokens in about 145 000 to 423 000). Still open: table A and the comparison were not measured (a run
    with Gründlich).

### 4.3 Two ways of working and two sets of models (wishes 3 and 4)

**What the person sees.** "Einen Lauf starten" (and the run step of the guide) opens with two choices side by side:

- **Schnell**: "Tisch B: alle schreiben, prüfen einander, 2 Runden".
- **Gründlich**: "Beide Tische, dann Blindvergleich und gemeinsame Schlussrunde".

Under them the model sets: **Stark (3 Anbieter)** and **Günstig**, each with its models and lights (4.1) and its
preview (4.2). The fold "Erweitert" (tip `advanced`) holds what is there today: table A, the rounds, agents per model,
the budget in tokens, and "Eigene Auswahl" with the ticks. A room's defaults name a way and a set the same way; one
that names something else shows "eigene Einstellung" and opens "Erweitert". With rounds counted across runs
(section 2), "2 Runden" means two more rounds from where the table stands, and the page says so.

**How the sets are made.** From the allowed models with their providers, prices, whether they take pictures, and their
lights:

- "Stark": from each of three providers its most expensive model. Price is only a stand-in for strength, so the
  administrator may name the set's models instead (below).
- "Günstig": the three cheapest models, from different providers where there are enough.

Each set has at least `MIN_MODELS` different models, includes a model that takes pictures when the task has pictures
(the start refuses otherwise, `hub.ts`), and leaves out red models, taking the next one. A set that cannot be made says
why ("nur zwei Anbieter mit Zugang").

**How it works.**

- `client/lib/presets.ts` (new, pure): a way to `{ way, rounds }` and back (`Schnell` = `parallel`, 2; `Gründlich` =
  `both`, the room's or 2 rounds).
- `client/lib/model-sets.ts` (new, pure): the two sets from the model list, the task's pictures and the lights.
- A choice of two as large buttons needs a wrapper of its own: `Options` in `client/forum/controls.tsx` (a group of
  radio buttons with a label and a tip), added to the regular expression in `tests/page.test.ts`.
- The server needs no change for the ways (`way` and `rounds` stay). For the administrator's sets: a `ForumSetting`
  `sets` in `server/settings.ts` (checked against the allowed models), a card "Modellsätze" in `AdminPlace.tsx`, and
  the room's defaults may name a set (`RoomDefaults.set`), which `startRun` turns into models when the request names
  none.

**Files.** `client/forum/controls.tsx`, `client/lib/presets.ts` (new), `client/lib/model-sets.ts` (new),
`client/forum/RoomPlace.tsx` (the start, the room's defaults), `client/forum/AdminPlace.tsx`,
`client/lib/forum-types.ts`, `server/settings.ts`, `server/hub.ts`, `tests/page.test.ts`, tips (`preset`, `modelset`,
`advanced`, `sets`) and help.

**Tests.** `tests/presets.test.ts` (new): both ways map there and back, a room's way that is neither is "eigene
Einstellung". `tests/model-sets.test.ts` (new): three providers give a strong set of three; two providers give none, with
the reason; a red model is replaced; a task with pictures gets a model that takes them. `tests/forum.test.ts`: a start
with the room's set and no models starts with the set's models; the administrator's set is refused with a model not
allowed. `tests/page.test.ts`: `Options` has a label and a tip wherever it is used.

**State of 4.3 (2026-11-29):** done, with these differences.
- `client/lib/presets.ts`: `presetParams`, `presetOf`.
  - "Gründlich" is the page's way when neither the room nor the person names one (`DEFAULT_PRESET`), as "both" was
    before.
  - A vote, table A, or table B with other rounds is "Eigene Einstellung".
- `client/lib/model-sets.ts`: `modelSets`, shared by the start form and the server.
  - A model without a price counts as the cheapest for "Stark" and comes after every priced one for "Günstig". Ties go
    by label.
  - An administrator's set keeps its allowed, not red models and is filled from the made order.
- The administrator's sets:
  - They are the setting `sets`: `checkSets`, `readSets`, `saveSets` in `server/settings.ts`.
  - They are set under `/api/admin/sets`, behind the administrators' guard, from the card "Modellsätze" in
    `AdminPlace.tsx`.
  - `/api/models` carries them, so the start form of a member shows them too.
  - They replace "Stark" and "Günstig" by name. There are no further named sets.
- `RoomDefaults.set` (`strong` or `cheap`):
  - `startRun` turns it into models only when neither the request nor the room names models. It is made from the
    allowed models, the lights that stand (`ModelCheck`) and the task's pictures, before every check of the models.
  - A set that cannot be made is refused with the reason.
- The start form:
  - The two `Options` groups, the dollar budget, then "Erweitert" (tip `advanced`): the ticks, the vote, the way, the
    rounds, agents per model (new on the page) and the tokens.
  - Ticking a box makes the choice "Eigene Auswahl".
  - The preview is that of the set chosen, not one for each set.
  - "Weiter ab Runde n" shows when the last run on the task ended with rounds.
- Tests:
  - `tests/presets.test.ts` and `tests/model-sets.test.ts`;
  - `tests/forum.test.ts`: the administrator's set, refused with a model not allowed and with two models, and a start
    without models that takes the room's set, while the room's own models come first;
  - `tests/page.test.ts` holds `Options` to a label and a tip.

### 4.4 "Ergebnis übernehmen" in one step (wish 6)

**What the person sees.** At the top of the Plan pane, and as the status line's button when a run ended with a
version (4.5), one button "Ergebnis übernehmen" (tip `adopt`). It names what it takes: "Fassung 44 von Tisch B". One click
accepts that version, saves it into the project folder and downloads the Markdown with its appendix. The answer is one
line: "Fassung 44 angenommen · gespeichert als plan.md (Dateiversion 3) · heruntergeladen". During a run on that task
the button reads "Diese Fassung jetzt übernehmen (beendet den Lauf)". The old controls stay in the document and in the
fold "In den Projektordner speichern" for choosing another version or file name.

**What version.** The result, not the head: after a run with both tables whose final round did not agree, the result
is an older version of the base (`block.result`, `resultOf` in `use-room.ts`), and that is the one taken. Otherwise the
version the status line names, which is the newest of the task's table.

**How it works.**

- `server/hub.ts`: `adopt(room, { blockId, table, version })` accepts (as `accept` does, with the person's name) and then
  saves with the same save ID `#saveAccepted` uses (`acc-<block>-<table>-<version>`), so a room that saves on acceptance
  and the button write one file version together, whichever comes first, and a second click is the same save. A
  conflict (the file changed in the workspace) stops after the acceptance and returns the conflict; a room without a
  project folder accepts and answers `notLinked`.
- `server/index.ts`: `POST /api/rooms/<room>/adopt`.
- The download is the existing `/api/plan/<room>/<block>.md` with `version`, `table` and `download=1` (the server sends
  it as an attachment already); the page starts it after the answer.
- `client/forum/Adopt.tsx` (new): the button and its line; on a conflict it opens the fold "In den Projektordner
  speichern" on its existing conflict view (`SaveDocs.tsx`); on `notLinked` the line says "nicht gespeichert: der Raum hat
  keinen Projektordner" with a link to the workspace step (4.6).

**Files.** `server/hub.ts`, `server/index.ts`, `client/forum/Adopt.tsx` (new), `client/forum/RoomPlace.tsx`,
`client/forum/SaveDocs.tsx` (opened from outside), tips and help.

**Tests.** `tests/save.test.ts`: adopting once is one acceptance and one file version; adopting twice is the same; with
"save on acceptance" on, still one file version; a file changed in the workspace is accepted and not written, and the
conflict comes back; an unlinked room accepts and says `notLinked`. `tests/both.test.ts`: after "a final round that does
not agree" the button's version is the base's result, and adopting accepts that one, not the head. `tests/export.test.ts`:
the download of the adopted version is that version with its appendix.

**State of 4.4 (2026-11-29):** done as described. `server/hub.ts` `adopt`, `POST /api/rooms/<room>/adopt`;
`client/lib/adopt.ts` (`adoptTarget`: the result unless a run on the task is active, else the newest version of the
task's table; `adoptFile`), `client/forum/Adopt.tsx` at the top of the Plan pane; saves under one save ID are joined
in the hub (`#saving`), so the button and the save on acceptance write one file version. On a conflict the line points
at the fold "In den Projektordner speichern" rather than opening it. Help: section `#adopt` of `help.topic.plan`, tip
`adopt`. Tests: `tests/save.test.ts` (the cases above, with the download of the adopted version), `tests/both.test.ts`
(the result of a final round that did not agree).

### 4.5 The status line (wish 2)

**What the person sees.** In the room's bar, so it shows on a phone in every pane: one line with the room's state and
the next step, and at most one button (tip `status`). Examples:

| State | Line | Button |
|---|---|---|
| no task | "Noch keine Aufgabe. Schreib, wofür der Plan ist." | "Aufgabe anlegen" |
| no model allowed | "Keine Modelle frei; eine Administratorin schaltet sie frei." | none |
| a question to the person | "Wartet auf deine Antwort: M2 fragt nach der Zielgruppe." | "Zur Frage" |
| roll call | "Appell: 2 von 3 Modellen da." | "Stopp" in the run panel, not here |
| ballots | "Abstimmung Runde 2: 1 von 3 dafür, Einwände bei Phase 3." | "Zum Plan" |
| revision | "Überarbeitung Runde 2: 3 Einwände offen (Phase 3, Risiken)." | "Zum Plan" |
| ended at the budget | "Lauf endete: Budget erreicht, Fassung 44 liegt vor. Übernehmen?" | "Ergebnis übernehmen" |
| ended without a majority | "Lauf endete: keine Mehrheit in 4 Runden, Fassung 44 liegt vor." | "Weiterarbeiten" (a new run that goes on from round 5) |
| ended, too few models | "Lauf endete: nur 2 Modelle antworteten (M3: Kontingent aufgebraucht)." | "Modelle prüfen" |
| accepted, saved | "Fassung 44 angenommen, gespeichert als plan.md." | "Herunterladen" |
| accepted, not saved | "Fassung 44 angenommen, noch nicht im Projektordner." | "Speichern" |

The folds' headings follow the state: "Einen Lauf starten" becomes "Lauf · Abstimmung Runde 2" while a run is going.
The end reasons themselves, and their names on the run panel, are phase 0's (section 2); the status line takes them as
that change delivers them.

**How it works.**

- `client/lib/next-step.ts` (new, pure): `nextStep({ snap, block, talk, lights, canWrite })` gives the tone, the line
  and the action; every row of the table above is a case of it. The section names of open objections come from the
  discussion `use-room.ts` already fetches for the table shown; the end reason and the round across runs come from the
  dependency (section 2), as its `RunInfo` carries them.
- `client/forum/StatusLine.tsx` (new): the line and its button in `fp-roombar`; "Zur Frage" switches to the Tisch pane
  and puts the cursor into the open question's answer field.
- No server change: what the line needs is in the snapshot (`run` is the last `ForumRunDone` after a run) and the
  discussion.

**Files.** `client/lib/next-step.ts` (new), `client/forum/StatusLine.tsx` (new), `client/forum/RoomPlace.tsx`,
`client/forum/texts.ts`, tips and help.

**Tests.** `tests/next-step.test.ts` (new): one case per row of the table, built from snapshot shapes like the ones
`server/hub.ts` sends; a question to the person outranks a running ballot; a viewer gets the line without a button.
`tests/page.test.ts`: the status line sits in the room's bar. The screenshots (`tests/screenshots.ts`) get a room with
an open question and one after a run that ended at the budget.

**State of 4.5 (2026-11-29):** done. `client/lib/next-step.ts` (`nextStep`, `openQuestion`, `runHeading`) and
`client/forum/StatusLine.tsx` in `fp-roombar`, a row of its own. The buttons open the fold they lead to (`fp-newtask`,
`fp-startrun`, `fp-save`) or go to the pane; "Zur Frage" focuses the open question's answer field; "Ergebnis
übernehmen" is the button of 4.4. The status line also says what a task without a document waits for ("Lauf starten")
and names a version that is there but not accepted. A viewer gets no button, also not "Herunterladen". The start form's
fold is named after the run while it goes. Help: section `#status` of `help.topic.table`, tip `status`. Tests:
`tests/next-step.test.ts`, `tests/page.test.ts`. Screenshots (`codemode-forum/docs/screenshots/`): a room waiting for
the person's answer (`room-table-*` of `talk-fragen`, the line with "Zur Frage") and a room whose run ended
(`room-plan-*` of `both-sternenhimmel`). That run ends done, not at its budget; the fakes have no scenario that ends at
the budget in the screenshots' stack.

### 4.6 The guided path for a new room (wish 1)

**What the person sees.** A room without a task opens on a guide instead of the three panes (tip `guide`): a bar of five
steps "1 Raum · 2 Workspace · 3 Aufgabe · 4 Modelle · 5 Lauf", one step shown, "Zurück" and "Weiter", and on every step
"Alle Bereiche zeigen", which leaves the guide for the room as it is today. A room with tasks offers "Neue Aufgabe,
geführt", which starts the guide at step 3.

| Step | What is on it | "Weiter" when |
|---|---|---|
| 1 Raum | the name, who is in the room, "Personen einladen" (to the settings, optional) | at once |
| 2 Workspace | for the owner: the two folders, "Einwilligung erbitten", "Prüfen", "Verbinden" (today's fold, in that order, with the steps as a list); for a member: whether the room is linked, or "die Besitzerin verbindet den Workspace"; for both: "Ohne Workspace weiter" | linked, or skipped |
| 3 Aufgabe | plan or document, its name, the brief, the language, "Material aus dem Workspace mitnehmen" (ticked when linked); outline, criteria, documents and pictures under "Mehr" | the task is created (the step's button is "Aufgabe anlegen") |
| 4 Modelle | the two sets with their lights, checked on entering (4.1, 4.3); "Eigene Auswahl" under "Erweitert" | at least three models, none red, or the person starts anyway |
| 5 Lauf | Schnell or Gründlich, the budget in dollars, the preview (4.2), "Lauf starten" | the run is started; the guide ends and the room shows its panes with the status line |

On reload the guide resumes from the room's state: linked or skipped goes to step 3, a task without a run to step 4.
Whether a person left the guide is kept per room in the browser (inside try and catch; without it the guide shows
again, which is harmless). A viewer gets no guide; they see the status line.

**How it works.**

- `client/lib/guide.ts` (new, pure): `guideStep(room state, role, choices so far)` gives the step, what is done and
  whether "Weiter" is open.
- `client/forum/Guide.tsx` (new): the steps. It uses the same forms as the folds, so these move out of
  `client/forum/RoomPlace.tsx` into files of their own first: `TaskForm.tsx` (today's `NewTask`), `RunForm.tsx`
  (`StartRun`), `RoomLink.tsx` (`RoomLinkForm`), `RoomDefaults.tsx` (`RoomDefaultsForm`). That move is made after the
  person's change to the client (section 2) is in, so the two do not collide.
- The order of the folds in the Tisch pane follows the order of doing: "Workspace" before "Neue Aufgabe" before "Einen
  Lauf starten".
- No server change: every step uses an endpoint that exists or that 4.1 to 4.3 add.

**Files.** `client/lib/guide.ts` (new), `client/forum/Guide.tsx` (new), `client/forum/TaskForm.tsx`,
`client/forum/RunForm.tsx`, `client/forum/RoomLink.tsx`, `client/forum/RoomDefaults.tsx` (moved), `client/forum/RoomPlace.tsx`,
`client/forum/ForumPage.tsx` (a new room opens on the guide), `client/forum/texts.ts`, `client/styles/page.css`, tips and
help (an article "Der erste Lauf" / "The first run" with the five steps).

**Tests.** `tests/guide.test.ts` (new): the step for each room state and role; a skipped workspace goes on; a red model
holds step 4 until the person starts anyway; a viewer has no guide. `tests/forum.test.ts` (or a new
`tests/guide-flow.test.ts`): the requests of the five steps against the stack with the fakes (create the room, create the
task, check, forecast, start) start a run with the set's models and the way's `way` and `rounds`; with the files
fixture of `tests/files.test.ts` the workspace step links the room. `tests/page.test.ts` holds the moved files like the
others. The screenshots get the five steps on a desk and on a phone.

**State of 4.6 (2026-11-29):** done, with these differences.
- The forms moved out of `RoomPlace.tsx` first:
  - `TaskForm.tsx` (`NewTask`), `RunForm.tsx` (`StartRun`, `CostPreview`, the lights, `askToNotify`), `RoomLink.tsx`
    and `RoomDefaults.tsx`.
  - Each takes `guided`: not a fold. In the task form the outline, criteria, documents and pictures go under "Mehr".
  - In the Tisch pane the folds follow the order of doing: "Workspace", "Neue Aufgabe", "Einen Lauf starten".
- The run form makes steps 4 and 5 from one form, so the choice of step 4 holds in step 5.
  - Step 4 checks the models of both sets once on entering (at most five, a few tokens each).
  - "Trotzdem weiter" lets a red model through.
- The guide shows in `RoomPlace.tsx`, not `ForumPage.tsx`:
  - for a room the person may write in, that has had no run and that the person did not leave;
  - for "Neue Aufgabe, geführt" (from step 3), until its run starts.
  - "left" and "skipped" are kept in the browser per room (`guideKey`). Step 1 lists who is in the room for its owner
    and links to the settings for inviting.
- Help:
  - the article `help.topic.first_run` ("Der erste Lauf" / "The first run"), linked from the first plan's step 1, and
    tip `guide`;
  - the words "Listenpreis" and "Kontingent" (`listprice`, `quota`) in "Wörter, die hier vorkommen", linked in the
    article on what a run costs.
- Tests:
  - `tests/guide.test.ts`;
  - `tests/guide-flow.test.ts`: the requests of the five steps against the stack, with the fakes, start a run with
    the cheap set and Schnell's way and rounds; against the spaces-files fixture the workspace step links the room,
    the guide resumes at the task, and the task takes the material;
  - `tests/page.test.ts` holds the moved files with the others (it reads every file of `client/forum/`).
- Screenshots: `guide-1` to `guide-5` at 1280 px (dark) and 390 px (light) in `codemode-forum/docs/screenshots/`, taken
  by `tests/screenshots.ts` in rooms of the fakes' scenario `roll` (a new room, one whose workspace was skipped, one
  with a task; steps 2 and 5 by pressing "Weiter").
- Found by the screenshots: the reason a set cannot be made read "nur 1 Modell, die antworten"; now "nur 1 Modell, das
  antwortet" (EN "only 1 model that answers").

## 5. Help

Each phase brings its tips and the sections they link to, in German and English: the check and its lights (what each
colour means, what it costs, why a ChatGPT sign-in reaches fewer models than its catalog lists), the dollar budget and
the preview (that it is an estimate, what a subscription's list price means), the two ways and the two sets, taking a
result over, the status line, and the article of the first run. The words that are new to a layperson ("Kontingent",
"Listenpreis") go into "Wörter, die hier vorkommen" / "Words used here" with their entries (`tests/help.test.ts`).

## 6. Phases

Each phase is tested with the fake models, keeps the forum runnable and is one commit with its help. Checks after each:
`npm --prefix codemode-forum run typecheck`, `npm run test:codemode-forum`, and the root's `npm run typecheck` and
`npm test`. No phase changes `spaces/` or the Rust space server.

| Phase | Content | Exit evidence |
|---|---|---|
| 0 (the person, in progress) | rounds counted across runs, the final-ballot mode with its budget reserve, the end reason on the page (section 2) | as the person sets it; this plan starts after it |
| 1 | the check machine and the reach of a sign-in (4.1): `llmCheck` on the run's call path, the classification, `ModelCheck` and `ProviderReach`, the lights at the start, the administrator's list and "Testen" | `tests/checks-models.test.ts`, `tests/llm-errors.test.ts`, the extended `tests/providers.test.ts` pass; by hand with the person's real ChatGPT sign-in: the list shows only what it reaches and "Testen" answers |
| 2 | prices, the dollar budget and the preview (4.2), agreed first with phase 0's reserve | `tests/forecast.test.ts` and the dollar cases of `tests/forum.test.ts` pass; the preview of a real run beside what it used, from `tests/live/collect.ts` |
| 3 | the two ways and the two sets (4.3), the `Options` wrapper, the administrator's sets | `tests/presets.test.ts`, `tests/model-sets.test.ts`, the new cases of `tests/forum.test.ts` and `tests/page.test.ts` pass |
| 4 | "Ergebnis übernehmen" (4.4) | the new cases of `tests/save.test.ts`, `tests/both.test.ts` and `tests/export.test.ts` pass |
| 5 | the status line and the folds' headings (4.5) | `tests/next-step.test.ts` covers every row of its table; the screenshots of a waiting room and of an ended run |
| 6 | the guided path (4.6), after the forms moved out of `RoomPlace.tsx` | `tests/guide.test.ts` and the guide's flow against the stack pass; the screenshots of the five steps on a desk and a phone |

Phases 4 and 5 need only phase 0 and can come before 1 to 3 if the person wants the status line first; the status
line's button for an ended run then points at the document's "Diese Fassung annehmen" until phase 4 is in. Phase 6
comes last because its steps are made of the others.

## 7. Risks

| Risk | Answer |
|---|---|
| The check costs tokens and takes slots of the shared call gate | a few tokens per model; one check per model while its result is fresh; a limit per person and minute; booked on the person's day, never on a run |
| A model answers the check and fails later in the run (a quota that runs out during the run, a 429 at load) | the check says "jetzt", not "für den ganzen Lauf"; the run's own roll call and retries stay as they are |
| The classification misreads a provider's new wording | an unknown failure is red with the provider's message cut to a line, never green; new wordings go into `tests/llm-errors.test.ts` |
| The preview is wrong by a factor | it is shown as a range; the run keeps its preview beside its use; the profile is set again from real runs |
| A subscription's list price looks like a bill | the mark on every such model and in the preview |
| Price as a stand-in for strength picks the wrong "Stark" | the administrator's own sets |
| The reach check of a sign-in runs ten calls at every sign-in | only for subscription providers, cheapest first, kept for good until the next sign-in or a new check by hand |
| The guide hides what an expert needs | "Alle Bereiche zeigen" on every step; the folds stay as they are, only in the order of doing |
| The move of the forms collides with the person's change to the client | it is made after that change is in (phase 6) |

## 8. Not part of this plan

- Rounds across runs, the final-ballot mode and its reserve, the end reason (the person's change, section 2).
- Changing how a run works in `server/run.ts` beyond the dollar budget, which it takes already.
- A model that refuses a parameter is shown red; calling it without that parameter is a later change to `server/llm.ts`
  of its own.
- Deploying to the servers: each phase goes there only on the person's word.
