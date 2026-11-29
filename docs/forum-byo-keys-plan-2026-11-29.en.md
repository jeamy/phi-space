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
| 1 | The operator's credentials for administrators only (decision 1) | a non-admin cannot start a run, a check or a description on the operator's models; the run form says why and points to "My model access"; an admin's runs unchanged |
| 2 | Credentials per person: "My model access" on `/settings` (API key or provider login, test, remove), kept by the model process | A's key never serves B's run; a member's run books to the member; removing a provider ends its use at the next call; a person never sees the operator's providers or another's; the web process never holds a key |
| 3 | Runs on the starter's credentials: the run form offers only the models the starter reaches, the calls carry the starter, the model process resolves that person's credentials and never falls back to the operator's for a non-admin; the shared call gate counted per payer | a run of three models on B's keys; B's day allowance not touched by calls on B's own key, the run's budget still holds; the operator's 500 calls a day not used by B |
| 4 | The other costs: web search, PDF sandbox, storage (decision 3) | each limit at its edge for a non-admin |
| 5 | Registration: the realm, the "Create account" link (`prompt=create` through the existing PKCE flow of `server/oidc.ts`), what spaces-files shows an unknown account | a new account signs up from the forum's sign-in page and lands back signed in, with no rooms and no model access; on spaces-files the same account gets the no-tenant refusal, no home |
| 6 | Help DE and EN: registration, "My model access", where keys are kept and who could read them; deploy on big | the articles; on big: a test account registers, adds a key, runs a small task |

## 2. Credentials per person (phases 2 and 3)

- **Where:** one credential file per person in the model process's volume, named by a hash of the person's ID
  (issuer and subject), mode 600, beside the operator's file. Never in the Space (the dashboard, backups and room
  exports see the Space). pi-ai's `fileModels` takes a file, so each person gets a Models instance of their own, cached
  in the model process.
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
- **Backups:** the credentials are not in the Space backups. Whether `deploy/forum-backup.sh` copies the credential
  directory is checked in phase 2; a person's keys are not part of any backup (lost on a lost volume: log in again).
- **Honest note for the help:** the keys lie on the server, readable by its operator; the forum uses them only for runs
  the person starts.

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
| 3 | Costs other than model calls for a person on their own keys | Web search only with a search key of their own (else off); at most 20 rooms per person; uploads within the limits that hold today. |
