# Codemode forum on 2 December 2026: GitHub, security and logic

German version: [de-docs/forum-github-review-2026-12-02.de.md](../de-docs/forum-github-review-2026-12-02.de.md).

Reviewed are the nine commits of the day from `522265d` to `a4ea9ae`, including the GitHub export with code files and the
persons overview. `a4ea9ae` was committed during the review and checked again against the findings and the focused
tests. The review covers the browser, the HTTP routes, the space protocol, the sources process, the git cache, the tests
and the [GitHub plan](forum-github-plan-2026-12-02.en.md). The plan already called phase 4 done; the guarantees below
were still missing.

**Release:** no-go for GitHub write access in the production App until the preview, confidentiality, recovery and the
rules for target repositories are secured. A limited read-only pilot is acceptable once the retention rule for private
sources is settled and implemented. The existing account, room and GitHub permissions are a usable base.

## High priority

### H1 · The confirmation bound neither the version nor the content to the preview

`preview` returned the version, paths and sizes and stored nothing on the server. The final POST called `exportPlan`
again for whatever was chosen then. New results, a version accepted meanwhile or changed cited scripts could give other
bytes or another file list. The target account, the repository's visibility and the target's commit were not part of the
confirmation either. The integration test confirmed the write path with a fresh ID without a preview. The room role
`write`, the CSRF check and the acting person's GitHub token were checked.
[HTTP route](../codemode-forum/server/index.ts#L348) · [Export](../codemode-forum/server/hub.ts#L1120) ·
[UI](../codemode-forum/client/forum/GithubPush.tsx#L63) · [Test](../codemode-forum/tests/github.test.ts#L310)

**Change:** bind a short-lived server-side approval to the person, room, task, GitHub account, repository ID, branch,
target head and a hash of the exact file bytes. Require a new preview on any change. Show existing files, public
targets and the version actually sent. Refuse direct calls without an approval.

### H2 · The export wrote plain text of encrypted rooms into the space

The hub opened the result and put the document, code and scripts as `push.files` into `GithubJob`. The job had no room
field and was missing from the list of sealed types. `GithubPush` was missing there too, although its receipt links the
room, the GitHub target and the commit. The job's lease and the take that follows limit how long the entry is there;
the space log, stored call results and backups have their own retention. The tests looked for OAuth secrets; the
export's content from an encrypted room was outside what they checked.
[Job](../codemode-forum/server/github.ts#L159) · [Sealing](../codemode-forum/server/sealed-space.ts#L133) ·
[Receipt](../codemode-forum/server/hub.ts#L1154) · [Retention](../codemode-forum/server/space-host.ts#L35)

**Change:** block pushes from encrypted rooms until fixed. Then carry orders as a sealed payload or over an
authenticated channel to the sources process. Seal the receipt in the room and define what happens on a room lock or
revocation. Base the acceptance on the raw persisted data, including the log and claims.

### H3 · A retry could make another GitHub commit

The hub first looked for a finished receipt by `(session, pushId)`. It wrote that receipt only after GitHub's ref
change and the sources process's answer. Two concurrent calls could both pass the check. On a timeout or a crash after
the ref change, the effect could exist without a receipt. The worker got a fresh job ID per attempt and did not know the
push ID; the serialization in the sources process did not protect this sequence. The test retried only after a fully
successful call. The receipt's key also lacked the person who asked and the task.
[Hub](../codemode-forum/server/hub.ts#L1123) · [Job ID](../codemode-forum/server/github.ts#L165) ·
[Ref change](../codemode-forum/server/github-host.ts#L221) · [Sequential retry in the test](../codemode-forum/tests/github.test.ts#L307)

**Change:** reserve the order atomically before writing outside, binding the person, the task and the confirmed
payload. Store the commit SHA and the expected starting ref before the ref change. On an unclear outcome, compare the
ref and its history and return the status found. A dropped HTTP connection must not cause a second commit.

### H4 · Path filters and `forum/` limit the effect of existing CI only in part

Model-written code files are exported at their given path from the repository's root; the chosen folder applies to the
document and the cited scripts. `base_tree` keeps other entries but allows existing files to be changed. Where CI already
runs for `forum/*`, changes to project files it runs can affect builds and jobs. The preview showed paths, sizes and a CI
note; a diff, an overwrite check and a target policy were missing. The default-branch check is a snapshot before several
outside calls. `force: false` protects fast-forward but does not enforce the exact confirmed starting commit.
[File choice](../codemode-forum/server/hub.ts#L1135) · [GitHub write path](../codemode-forum/server/github-host.ts#L203) ·
[GitHub refs API](https://docs.github.com/en/rest/git/refs)

**Change:** at first release, limit generated code to chosen export repositories with fitting CI and branch rules.
Check the effect of existing workflows with the repositories' owners. Show diffs and collisions before the
confirmation. Enforce protected branches on GitHub. Separate App permissions for sources and write targets keep the
read-only path small.

### H5 · Private sources had no clear retention and export rule

New tasks check access with the acting person's GitHub token. Existing tasks used the pinned commit from the RAM or git
cache and did not ask GitHub again. Disconnecting deleted the token file and the git cache, but the sources process's
`packs` map remained, so reading after a disconnect depended on whether the commit was still in RAM. Citations and
results already made stay in the room. Whoever may write in the room can export such a result with their own GitHub
account, also to a public target. The plan left the visibility in the room as an open decision.
[Cache](../codemode-forum/server/source-host.ts#L97) · [Read path](../codemode-forum/server/source-host.ts#L120) ·
[Disconnect](../codemode-forum/server/github-host.ts#L175) · [Open decision](forum-github-plan-2026-12-02.en.md#6-decisions-for-the-person)

**Change:** decide per private source between a copy shared with the room for good and a revocable source. On
revocation include RAM, the git cache and open read jobs. The lasting mode needs consent to its reach, including later
room members. Show where private content came from on export and bind passing it outside to a room policy.

## Medium priority and optimization

| Finding | Effect and change |
| --- | --- |
| **The push limit did not fit the transport** | `PUSH_LIMITS.bytes` allowed 10 MB of text, and the job wrote all files into one entry. The forum space does not override `maxEntryBytes`; the core's limit is 64 KiB for JSON fields, with metadata and JSON escaping counted. A preview could accept a package that fails before GitHub is called. Until a separate payload transport exists, limit the actually encoded job. [Job](../codemode-forum/server/github.ts#L83) · [Host](../codemode-forum/server/space-host.ts#L45) · [Core](../spaces/src/core.ts#L62) |
| **The GitHub identity could move across several API calls** | `asked` loaded the account for each call. The single GithubJob worker serializes jobs, `fetchFor` runs beside it; refresh and cache cleanup have different life cycles. When the connection changes, the FORUM person's cache stays although the GitHub account ID may change. Bind the account ID and a connection generation to a whole operation, abort when the generation changes, and scope the cache to account and generation. [Token](../codemode-forum/server/github-host.ts#L109) · [Fetch](../codemode-forum/server/github-host.ts#L245) · [Jobs](../codemode-forum/server/github-host.ts#L261) |
| **Temporary refresh answers could delete the connection** | Every token error received over HTTP became `Ended`, so temporary errors too could delete the token and cache. Treat only definite expiry or revocation as terminal; handle 429 and 5xx with bounded backoff and a message of their own. Bound the answer's size while streaming, since `r.text()` buffered everything before the size check. [Token endpoint](../codemode-forum/server/github-host.ts#L84) · [Refresh](../codemode-forum/server/github-host.ts#L119) |
| **Strengthen the OAuth binding** | Random state, a binding cookie, single use and a sealed code were there; PKCE was missing. The callback did not check a FORUM sign-in matching the stored person and took the start before checking the cookie. After a sign-out or an account change in the browser, the old attempt stayed valid. Add PKCE S256 and consume the start atomically, bound to a checked browser binding and the session. Test the strict-cookie navigation as an integration case of its own. [Flow](../codemode-forum/server/github.ts#L129) · [Callback](../codemode-forum/server/index.ts#L190) · [GitHub on PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) |
| **One slow job kind blocks every person** | The worker waits for all GitHub calls of a job. A slow push or a long repository list delays others' sign-in and disconnect too; the web process's waits are shorter than a possible queue plus outside calls. Work jobs in bounded parallel per person and treat a push as a status operation with a returned receipt. The list paged repositories per installation but fetched only the first page of installations, and the push form did not show `more`. Page installations too and offer search or paged choice for large accounts. [Worker](../codemode-forum/server/github-host.ts#L293) · [List](../codemode-forum/server/github-host.ts#L159) · [Choice](../codemode-forum/client/forum/GithubPush.tsx#L57) · [GitHub installations API](https://docs.github.com/en/rest/apps/installations#list-app-installations-accessible-to-the-user-access-token) |
| **File extraction and path checks were coupled too loosely** | The regex matched blocks without full Markdown fence semantics. Duplicate paths were silently replaced by the last block, collisions with the export files silently skipped. The branch regex and slug allowed names git refuses, such as a trailing `.lock`. Use a stateful fence parser, check unique paths and path prefixes, report conflicts and apply the full git ref rules. [Extraction and rules](../codemode-forum/server/github.ts#L49) · [Collisions](../codemode-forum/server/hub.ts#L1146) |
| **The git cache is bounded only per repository** | Each fetch keeps its commit reachable by a ref. The GitHub path has no overall space budget per person or installation and no cleanup by age. Bound it per person and globally, mind referenced commits before cleanup and coordinate concurrent fetches into the same cache path. [Fetch and retention](../codemode-forum/server/remote.ts#L87) |
| **Private targets appear in room activity and commit metadata** | The forum line named the repository, branch and short SHA in the room; the GitHub commit message named the FORUM room. Each side thus got metadata of the other. Include target and room data in the approval and keep the room reference in outside messages to what is needed. [Commit and room line](../codemode-forum/server/hub.ts#L1149) |

## Other changes of the day

- **Budget and price forecast.** The default is one million tokens. The browser extrapolates a dollar amount from
  `usd.high / tokens.high`, an estimate for the forecast's mix of models and tokens. On a quick change of models or
  budget, an old answer may overwrite a newer one; a start without the red models set aside may run another mix than
  shown. Bind the forecast to its input key, hide it on changes and use the same effective choice as the start. The
  bilingual operations help still says 300,000 tokens.
  [Form](../codemode-forum/client/forum/RunForm.tsx#L76) · [Limits](../codemode-forum/server/limits.ts#L8) · [Operations help](../codemode-forum/client/help/articles.ts#L2904)
- **Run status and open questions.** The day's diff keeps the reason a run at both tables ended without a result and
  shows open questions of both tables. The unit suite checks the choice of the next step; navigation and focus were
  only looked at statically. [Run logic](../codemode-forum/server/run.ts) · [Question list](../codemode-forum/client/forum/OpenQuestions.tsx) · [Unit tests](../codemode-forum/tests/next-step.test.ts)
- **Persons overview.** The API checks the administrator role and returns a projection without session keys, tokens or
  provider IDs. `last` comes from `UserSession` entries still there and measures when they were made; after expiry or
  sign-out an earlier sign-in drops out. `total` is only a lower bound when the list is cut, and other tables may be cut
  without a signal. For larger data read projected data page by page, show a real count or a lower bound, and label the
  column as the newest session still active.
  [API](../codemode-forum/server/index.ts#L383) · [Projection](../codemode-forum/server/people.ts#L17) · [Session life cycle](../codemode-forum/server/auth.ts#L110)
- **Guide, document names and help.** The guide and the task kind are described more clearly. For GitHub, the help,
  README and phase plan must state the same rules on preview, retry, visibility and retention after the fixes.

## Acceptance before release

1. The preview is bound to an unchangeable export. A change of the version, target account, visibility or target head
   requires a new confirmation.
2. A parallel retry and a restart after the outside ref update give at most one visible commit per confirmed, reserved
   order. The receipt stays with the same person and task.
3. Room encryption covers the job and the receipt in the persistent store. Retention and revocation of private sources
   behave the same before and after a restart.
4. Job sizes, branch rules, file collisions, refresh errors and the target installation's permissions are tested at
   their limits. A separate GitHub test repository verifies the real App flow, branch rules and CI effect before
   production write access.

## Test state at review

- Typecheck of FORUM and the repository root passed. `npm test` at the root passed: 24 tests in the shared checks, 665
  passed and 6 skipped in the space package.
- 25 existing tests in `github`, `auth`, `both` and `next-step` passed. At the finally reviewed commit `a4ea9ae` the 15
  GitHub and auth tests passed again with the regular setup.
- The GitHub tests use a fake. It checks the ref option `force` and models refusing a parent commit that does not fit;
  the test makes no concurrent ref change, so the plan's claim about the checked collision went beyond the test.
- No browser check, no real GitHub installation, no CI or production check. The findings on concurrency, plain-text
  persistence and preview rest on the traced code path.

## Recheck after the fix

| Finding | Implementation |
| --- | --- |
| H1 · Preview | The API requires a valid confirmation for the task and the acting person. The digest binds the file bytes and the target. The sources process compares repository ID, visibility, GitHub connection and the starting commit, and checks the target again before the ref update. |
| H2 · Room encryption | The payload travels in checked upload parts. Parts, preview, result, write intent and receipt are encrypted by the space client in encrypted rooms. |
| H3 · Recovery | Before the ref update the sources process stores the commit SHA and its metadata durably. The same confirmed order can complete the receipt from the original commit. Identical trees on an existing branch make no further commit. |
| H4 · Overwrites and CI | The preview marks detected overwrites and incomplete GitHub tree lists. The path filter covers further configuration and credential files. The page names possible CI runs before the confirmation. Repository rules on GitHub can additionally protect the target against administrative changes. |
| H5 · Private sources | A private source is added only with explicit consent to its use by current and later room members (a tick in the task form, checked by the server). Disconnecting deletes RAM and git cache; afterwards the models cannot read the source for anyone in the room until the same GitHub account connects again, which the form, the settings and the help say. Texts already produced stay in the room. Export to a public target needs an explicit confirmation. |
| Transport | The export uses several space entries with an integrity check. The confirmed limit is 200 files and 10 MB. |

Also done: PKCE and the binding to the FORUM session active at the start, telling temporary from final refresh errors,
bounded repository paging and showing cut lists. The behaviour of existing workflows depends on the target repository;
branch protection and the real App have to be checked on each GitHub installation.

The local forum suite passed 245 tests (again 245 after the tick for private sources, whose refusal is checked in the GitHub test). At the root
the 24 shared checks and 665 tests of the space package passed, 6 skipped. After the last transport change the forum
typecheck and all eight GitHub tests passed with the TypeScript and the Rust space. The tests check, among others, the
required preview, refusing a target branch changed since, the retry after a lost ref answer and a multi-part encrypted
export. They use a local imitation of GitHub.
