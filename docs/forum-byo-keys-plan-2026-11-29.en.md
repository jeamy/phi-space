# FORUM: open registration, each person with their own model access (plan, 2026-11-29)

Asked by the person (2026-11-29): a registration link for FORUM, and every person who registers brings their own API
keys or provider logins. Today FORUM has no registration (the realm `phi` of id.eibrain.org has `registrationAllowed:
false`; accounts are made by hand in the console), and every signed-in person's runs use the operator's credentials:
the model process keeps one credential file (`FORUM_AUTH_FILE`, `server/llm.ts`), filled by the administrator's logins
(`server/providers.ts`, the admin page), and a visitor's runs count only against `FORUM_TOKENS_PER_IP_DAY` (1,000,000
per person and day on big, no dollar limit).

## 1. Order

Registration is opened last. Opened first, every stranger would get the day's allowance on the operator's credentials.

| Phase | What | Exit evidence |
|---|---|---|
| 1 ✓ | The operator's credentials for administrators only (decision 1) | a non-admin cannot start a run, a check or a description on the operator's models; the run form says why and points to "My model access"; an admin's runs unchanged. Done (2026-11-29): with a sign-in, `check` and `run` answer 403 to anyone else (`server/index.ts`), and the model process refuses a call that names such a person before any model is called (`server/model-host.ts`); the forecast stays. `tests/auth.test.ts`, `tests/forecast.test.ts`; the forum's suite 174 of 174, encrypted 171 and 3 skipped. The run form's note and the place the refusal names come with phase 2, so phases 1 to 3 are deployed together |
| 2 ✓ | Credentials per person: "My model access" on `/settings` (API key or provider login, test, remove), kept by the model process | A's key never serves B's run; a member's run books to the member; removing a provider ends its use at the next call; a person never sees the operator's providers or another's; the web process stores no key (it receives what is typed and seals it at once). Done (2026-11-29), API keys only: section 2.1 |
| 3 ✓ | Runs on the starter's credentials: the run form offers only the models the starter reaches, the calls carry the starter, the model process resolves that person's credentials and never falls back to the operator's for a non-admin; the shared call gate counted per payer | a run of three models on B's keys; B's day allowance not touched by calls on B's own key, the run's budget still holds; the operator's 500 calls a day not used by B. Done (2026-11-29): section 2.1 |
| 4 | The other costs: web search, PDF sandbox, storage (decision 3) | each limit at its edge for a non-admin |
| 5 | Registration: the realm, the "Create account" link (`prompt=create` through the existing PKCE flow of `server/oidc.ts`), what spaces-files shows an unknown account | a new account signs up from the forum's sign-in page and lands back signed in, with no rooms and no model access; on spaces-files the same account gets the no-tenant refusal, no home |
| 6 | Help DE and EN: registration, "My model access", where keys are kept and who could read them; deploy on big | the articles; on big: a test account registers, adds a key, runs a small task |

## 2. Credentials per person (phases 2 and 3)

- **Where:** one credential file per person in the model process's volume, named by a hash of the person's ID
  (issuer and subject), mode 600, beside the operator's file. Never in the Space (the dashboard, backups and room
  exports see the Space). pi-ai's `fileModels` takes a file, so each person gets a Models instance of their own, cached
  in the model process.
- **Never the operator's by accident** (found in pi-ai 1.6.1 and `spaces/agent/src/live-models.ts`, 2026-11-29):
  - `fileModels` fills a new credential file from the pi CLI's `auth.json` unless it is told not to. A person's store is
    made with `seedFrom: null`; a test makes one beside a filled `auth.json` and finds it empty.
  - pi-ai asks the environment for a key when nothing is stored (`auth/resolve.js`). A person's Models get an
    `authContext` that knows no variable and no file (`fileModels` has to pass it on); a test sets a provider's
    variable in the model process and finds the provider unconfigured for the person.
  - Some API modules and `utils/provider-env.js` read `process.env` by themselves (Azure, Bedrock, Vertex among them),
    whatever the `authContext` says. Persons get a fixed list of providers, each read for this before it is added;
    cloud providers that take ambient credentials, and providers whose address a person could set (a request from the
    server to an address of their choice), are not on it.
- **Sign-ins at a provider:** some open a callback server on a fixed port, so two people signing in at once can
  collide; phase 2 checks each one on the list and runs them one after the other where needed. Whether a provider's
  terms allow a personal subscription on a hosted service is not checked yet; until it is, the list has API keys only.
- **Logins:** `ProviderJob`, `ProviderLogin` and `ProviderPrompt` get an owner: the operator (the admin page as today)
  or a person. A person may start, answer, test and remove only their own; the answers stay sealed to the model
  process's key (`seal.ts`), so the web process never holds a key.
- **Device ID:** the sign-in with ChatGPT names an installation (`deviceId()` beside the credential file); a person's
  logins get one of their own.
- **Calls:** `RunParams.client` and `LlmCall.client` carry the starter's ID besides `ip` and `admin`. The model process
  takes that person's credentials; for an administrator, the operator's (or their own, when they choose).
- **Models:** the administrator's allowlist (`setAllowedModels`, `FORUM_MODELS`) governs the operator's credentials
  only. On their own credentials a person chooses among the models they reach.
- **Limits:** the per-person day allowance and `FORUM_LLM_PER_DAY`/`_PER_MIN` count the operator's credentials; calls on
  a person's own key are counted per payer (a lower ceiling against runaway runs stays, e.g. per minute). The run's
  budget, the forecast and the cost preview work as before; a subscription login shows no dollars, as today.
- **Kept per person, not per model:** `ModelCheck` is kept by model alone, so one person would see the check of
  another's key; it becomes per payer. The model list, the sets, a room's default models and the forecast come from
  the operator's `ModelInfo`; for anyone else they come from what that person reaches.
- **Calls in flight:** the two slots of a model process are shared too; they become per payer, so one person's runs do
  not hold up another's.
- **Backups:** the credentials are not in the Space backups. Whether `deploy/forum-backup.sh` copies the credential
  directory is checked in phase 2; a person's keys are not part of any backup (lost on a lost volume: log in again).
- **Honest note for the help:** the keys lie on the server, readable by its operator; the forum uses them only for runs
  the person starts.

### 2.1 As built (2026-11-29)

- **Files:** `server/own-access.ts` (the model process: one file per person, `people/<userId>.json` beside the
  operator's, `FORUM_OWN_AUTH_DIR`), `server/payer.ts` (whose access pays, for every process), the owner of each job,
  login, prompt and result in `server/providers.ts` and `provider-host.ts`, the routes `/api/me/access*`, the page
  `client/forum/OwnAccess.tsx`. `fileModels` (`spaces/agent/src/live-models.ts`) has `only`, `ambient: false` and
  `reread`: a person's file is read again on every use, so a key removed during another login does not come back.
- **Providers:** anthropic, openai, google, mistral, openrouter, groq, xai, deepseek, each with a fixed address. Their
  SDKs read some variables by themselves (OpenAI's organization, project, headers and admin key, Anthropic's headers,
  Google's switch to Vertex). While one is set in the model process, the providers that use that SDK are not offered
  and the process says so when it starts. The token of an Anthropic subscription typed in as a key is refused.
- **Calls** on a person's access are `OwnCall` entries with six workers of their own (`FORUM_OWN_PARALLEL`), two calls
  of a person at once. A person whose minute is full leaves their calls in the Space (`FORUM_OWN_PER_MIN` 20,
  `FORUM_OWN_PER_DAY` 500), so they hold up neither the operator's calls nor anyone else's. A call in the queue that
  does not fit its payer is refused. Booked on `own:<userId>`, which the operator's allowance does not count.
- **Models:** what a person reaches is published as `OwnAccess` (per provider, never the key) and shown to them only. They
  choose at most 40, and the start form, sets, forecast, checks and room defaults use that choice. Which models get
  pictures follows what they reach. The administrator's switch for model calls holds for both.
- **One model process**, or all sharing the directory: one without a person's file refuses their call.
- **Not built:** sign-ins with a subscription (the terms are not checked), and an administrator's choice to use keys of
  their own (administrators always use the operator's).
- **Backups:** `deploy/forum-backup.sh` copies the Space's store and Keycloak's database, not the credentials.
- **Evidence:** `tests/own-access.test.ts` (8 tests: real pi-ai credential files; the test provider logs the key each
  test call used; the store's files searched for the keys; a whole run, with fake model answers, booked to the member).
  Forum 182 of 182, encrypted 179 and 3 skipped; agent 117 of 117; root checks 24 of 24, root suites 663 and 6 skipped;
  typecheck of the forum, the root and the agent package. No real provider was called.
- **Shared still:** the agents' slots (`FORUM_AGENT_SLOTS`, 16 per agents process). Many runs at once can hold up
  others. To be settled before registration opens.

## 3. Registration (phase 5)

- **The realm:** `registrationAllowed` is read from `phi.json` only on the realm's first import, so on big it is turned
  on in the console (ssh tunnel to `127.0.0.1:4300`, realm `phi`, Realm settings, Login, User registration). The
  person does this; nobody else types the console's password. `idp/realm/phi.json` and `idp/README.md` follow.
- **E-mail:** the realm has no SMTP server, so registration without e-mail verification (decision 2).
- **The link:** Keycloak 26.8 accepts `prompt=create` on the authorization request. The forum's sign-in offers "Create
  account", which starts the same flow as "Sign in" with that parameter; the person returns signed in.
- **spaces-files** shares the realm: a new account gets no tenant and no home. Checked locally against Keycloak with
  registration on before big.

## 4. Decisions (asked 2026-11-29)

| # | Question | Decided (2026-11-29, as recommended) |
|---|---|---|
| 1 | Do invited members who are not administrators keep using the operator's credentials? | No: the operator's credentials for `FORUM_ADMINS` only. |
| 2 | E-mail verification at registration? | Without, for now (no SMTP); accounts unverified. With SMTP later. |
| 3 | Costs other than model calls for a person on their own keys | Web search only with a search key of their own (else off); at most 20 rooms per person; uploads within the limits that hold today. Found afterwards: the forum searches DuckDuckGo's HTML page (`server/search.ts`), there is no search key to bring, so "else off" holds: no web search in a run of someone who is not an administrator. |
