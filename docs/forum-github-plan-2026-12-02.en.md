# FORUM: private GitHub repositories through a GitHub App (plan, 2026-12-02)

Asked by the person (2026-12-02): FORUM agents should get an overview of existing apps by reading their repositories,
private ones included. A person signs in at GitHub as usual and chooses there which repositories FORUM may read; no
token is created or pasted by hand.

What exists today: an **administrator** can name a **public** remote repository as a task's source (`server/remote.ts`,
README "Remote repositories"); other persons cannot name remote repositories at all. The sources process fetches it once, one commit, shallow, into a bare cache. Credentials are refused by
design (no user or password in the address, `credential.helper=`, `core.askPass=`, `GIT_ASKPASS=/bin/false`). On big,
`FORUM_GIT_HOSTS=github.com` has been set since 2026-12-02 15:04 UTC.

## 1. Why a GitHub App and not an OAuth App

| | Classic OAuth App | GitHub App, user authorization |
|---|---|---|
| Rights on private code | scope `repo` only: read **and write** on every repository of the person | `Contents: read` (plus the compulsory `Metadata: read`), nothing else |
| Which repositories | all | only those the person chose when installing the App, and only where the person has access themselves |
| Token lifetime | until revoked | user token 8 h, refresh token 6 months (with "expire user authorization tokens" on) |
| Where the person chooses | nowhere | on GitHub's install page, changed at any time under GitHub → Settings → Applications |

A GitHub App gives FORUM read-only access to the repositories the person picked, and nothing more. In an
organization only an owner installs an App; a member can request it there.

## 2. The App (registered once, by the operator)

- Registered under the operator's GitHub account (decision 1), "Any account" may install it.
- Permissions: Repository → Contents: Read-only, Metadata: Read-only. No account permissions, no webhook.
- Callback URL: `https://codeforum.eibrain.org/github/callback`; "Expire user authorization tokens" on.
- "Request user authorization (OAuth) during installation" **off**: GitHub would then send a code back without the
  `state` FORUM began, and such a code is refused. Setup URL (after installing or changing the repositories):
  `https://codeforum.eibrain.org/settings#github`, "Redirect on update" on.
- Configuration of the sources process only: `FORUM_GITHUB_CLIENT_ID`, `FORUM_GITHUB_CLIENT_SECRET`,
  `FORUM_GITHUB_APP_SLUG` (for the install link). The secret never reaches the web process, a room or the Space. The
  operator writes it into big's `.env`; it is never pasted into a chat.

## 3. The flow

1. `/settings` → "GitHub": "Connect GitHub" goes to `/github/connect`, which writes a `GithubStart` (a `state` and the
   hash of a binding, single-use, ten minutes), sets the binding as a Lax cookie and sends the browser to GitHub's
   authorization `https://github.com/login/oauth/authorize?client_id=…&redirect_uri=…&state=…`.
2. The person signs in at GitHub (as usual, with 2FA etc.) and agrees. Which repositories FORUM reaches they choose
   with "Choose repositories on GitHub" (the App's install page, `…/apps/<slug>/installations/new`), before or after;
   GitHub returns them to the Setup URL.
3. GitHub returns to `/github/callback?code=…&state=…`. The web process takes the `GithubStart` of that `state` once and
   checks the browser's binding cookie against it (the session cookie is SameSite=Strict and does not come with a
   navigation from GitHub; the person is the start's, never the request's), seals
   `code` to the sources process's key (`seal.ts`, as provider answers are sealed to the model process) and puts a
   `GithubLink` request into the Space. It never exchanges the code itself.
4. The sources process opens the code and exchanges it at `https://github.com/login/oauth/access_token` with the client
   secret. It keeps the user token and refresh token in one file per person (`FORUM_GITHUB_DIR`, mode 600, named by the
   person's ID as in `own-access.ts`), never in the Space. It answers with the GitHub login name and the number of
   repositories reached, nothing else.
5. `/settings` shows "Connected as <login>", the repositories reached (`GET /user/installations` and
   `/user/installations/{id}/repositories`), a link "Choose repositories on GitHub" (the installation's settings page)
   and "Disconnect".
6. **Disconnect** removes the file and the person's cache and revokes the grant at GitHub
   (`DELETE /applications/{client_id}/grant`). Removing the App on GitHub ends access as well: the next refresh fails
   and the connection shows as ended.

The token is refreshed by the sources process when it expires. A failed refresh (revoked, six months unused) ends the
connection, and the page asks the person to connect again.

## 4. A private repository as a source

- The source form offers the person's reached repositories as a list (plus free entry of an address). Only the
  person who connected can add their private repository, and only to a task they create. Unlike a public remote
  repository today, this is not for administrators only: any signed-in person names their own.
- **Fetch with the token, never in the address or argv:** git gets the header through the environment
  (`GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0=http.https://github.com/.extraHeader`/`GIT_CONFIG_VALUE_0=Authorization: Basic
  <x-access-token:token>`), so it is not in `/proc/<pid>/cmdline`, not in the bare repository's config and not in a
  log. Everything else in `remote.ts` stays: https only, no redirect, the limits, no checkout.
- **Cache per person:** today the cache is keyed by the address alone (`remoteDir`, `remote.ts:57`). A repository
  fetched with a token goes into a directory keyed by person **and** address, so a second person who knows the address
  never reads it from the cache. Public fetches keep the shared cache.
- **Access is checked on every new task:** before a cached private commit is used for a new task, an `ls-remote` with
  the person's current token must succeed. A task already created keeps reading its fixed commit.
- **Visible to the room:** what agents read from the repository becomes part of the room, and every member of the
  room can see it. The form says this when a private repository is added; the source shows a "private" mark in the
  room.

## 5. Phases

| Phase | What | Exit evidence |
|---|---|---|
| 1 ✓ | Connect/disconnect on `/settings`: state, sealed code, exchange and refresh in the sources process, the per-person file, the list of reached repositories, revocation | against a fake GitHub (OAuth endpoints and API on this machine, `tests/github-fake.ts`): connect, expiry and refresh, a revoked refresh ends the connection, a forged or reused `state` is refused, the secret and the tokens appear in no Space entry, no log line and no page; disconnect removes the file and the cache. Done (2026-12-02, not deployed): `server/github.ts`, `server/github-host.ts`, `client/forum/GithubAccess.tsx`, the help's section `own_access#github`, the volume `forum-github`; `tests/github.test.ts` (a start taken by another browser, reused or forged; a token refused early is refreshed once, one near its end by its own clock before use, never on every call; revoked on GitHub the connection ends and is forgotten; the secret, codes and tokens in none of the space's files and no answer of the web process) |
| 2 ✓ | Private repositories as a source: the list in the form, the fetch with the header through the environment, the per-person cache, the access check on each new task | the fake git server refuses without the header; A's private repository is never served from the cache to B, who names the same address; after access is withdrawn a new task is refused and an existing task keeps its commit; the token is not in the bare repository's config or a process's argv. Done (2026-12-02, not deployed): `fetchFor` in `server/github-host.ts` (`GET /repos/<owner>/<name>` with the person's token, then `fetchRemote` with the token as git's `http.extraHeader` from `GIT_CONFIG_*`, into `<cache>/people/<person>`), `repo: { github }` in `hub.createTask` for any signed-in person, `via`/`private` on the PlanSource, the choice under **More** in `client/forum/TaskForm.tsx`; `tests/github.test.ts` (bob names alice's repository and is refused, her cache untouched; a repository taken off on GitHub refuses a new task while the old one reads on; the token in no config file of the cache and no output). Disconnect now invalidates cached packs in memory and on disk. The pinned source reference remains and can be reopened after reauthorization. Derived records remain in the room. |
| 3 | Page and help (DE/EN): the GitHub section, the warning on room visibility, README changelog; deploy on big with the user's word; one real connection by the person themselves with a test repository | the help articles; on big: connect, pick one repository, a task reads it, disconnect |

## 5a. Phase 4: writing to a branch (asked 2026-12-02)

The review of this phase and its fixes: [forum-github-review-2026-12-02.en.md](forum-github-review-2026-12-02.en.md).

The person wants the models' work committed to their repository: the document as Markdown **and the code with it**.
The code FORUM has is the scripts a version cites (`script:<id>`, `server/scripts.ts`); saving to the project folder
already writes the document and, for an accepted version, those scripts into `scripts/` (`hub.#save`). A push writes
exactly the same files, into a branch of the person's repository, and with them the code files the document holds
(decision 3 below, taken 2026-12-02): where the brief asks for code, the writers put each file whole in a fenced block
whose first line names the language and the path, `` ```c file=src/ruler.c `` (`server/checks.ts` `CONVENTIONS`);
`server/github.ts` `codeFilesIn` takes each such block as a file at that path from the repository's root, the later
block of a path wins, a path `pushPathProblem` refuses is named in the preview and not written.

- **The App:** Repository → Contents: **Read and write** (the operator changes it on GitHub; every account or
  organization that installed the App approves the new permission there). Pull requests and Workflows stay off.
  GitHub then lets a person's token write only where the person may write themselves.
- **Whose token:** always the person who clicks (the job's owner from the session), never the person a source came by
  (`via`). Without a connection of their own the push is refused.
- **Through GitHub's Git Data API, not `git push`:** `GET /repos/{r}` (default branch), the branch's ref or else the
  default branch's, its commit's tree, `POST git/trees` with `base_tree` and the files' contents, `POST git/commits`
  with one parent and no author (GitHub names the token's user), then `POST git/refs` for a new branch or
  `PATCH git/refs/heads/<b>` with `force: false`. No working copy, the token never in git's config or argv, never a
  force push.
- **Guards, in the sources process:** the branch matches `forum/<letters, digits, . _ ->` and is never the default
  branch; paths are relative, without `..`, never under `.github/` (so no workflow is written and the Workflows
  permission is never needed); at most 200 files and 10 MB together; the person's GitHub quota; a push ID, so a retry
  is the push already made.
- **Two steps on the page and API:** the preview binds the acting person, task, file bytes, GitHub account and
  connection, repository identity and visibility, and the starting commit. It marks existing destination paths
  and indicates a partial GitHub tree listing. Confirming a public target requires an explicit publication action.
- **Recovery:** the sources process stores the intended commit before updating the ref. Repeating the same
  confirmed push ID can recover the receipt using the original commit even if the preview expires or the
  document changes. GitHub enforces non-force ref updates. Configure repository rules on GitHub to protect refs
  from concurrent administrative changes. Parts, previews and receipts use the room's encryption when enabled.
- **Risk:** a push to any branch can start the repository's own CI (`on: push`) with code the models wrote. The page
  and the help say so.

| Phase | What | Exit evidence |
|---|---|---|
| 4 ✓ | Push the task's document and its cited scripts to a `forum/…` branch of a repository the person's connection reaches, after a preview | against the fake GitHub: a new branch and a second commit on it; bob cannot push with alice's connection; the default branch, `.github/` and `..` are refused; a non-fast-forward is refused; a read-only App gives the message that names the permission; a retry makes no second commit; the token in no entry, log or answer. Done (2026-12-02, not deployed): `push` in `server/github-host.ts`, `githubPush` in `server/hub.ts`, `pushProblem`/`pushBranchOf` in `server/github.ts`, `client/forum/GithubPush.tsx` (**To GitHub** in the plan pane), the help's `help.topic.github#push`; `tests/github.test.ts` (a non-fast-forward is refused by the fake and never forced: `forced` stays empty) |

## 6. Decisions for the person

1. Under which GitHub account (personal or an organization) the App is registered. The person registers it and
   writes the client secret into big's `.env` themselves.
2. Private repositories are a room source with the connecting person’s explicit consent, including for members
   invited later. Disconnect removes cached source material. It preserves room records already produced from it.
3. Whether models may write implementation files of their own into the branch (beyond the scripts they ran).
   Decided 2026-12-02: yes, "also other files, such as c, ts": the code files of the document (section 5a), listed
   in the preview before the commit.
