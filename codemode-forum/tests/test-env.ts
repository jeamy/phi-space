// Preloaded by `npm test`: keeps a developer's local .env (space, host name, model switch, limits) out of the tests.
// server/env.ts never overrides variables that are already set, so empty values here win.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.FORUM_SPACE = ""; // tests/stack.ts starts a space of its own for every test
process.env.FORUM_LISTEN = "";
process.env.FORUM_SQLITE = "";
process.env.FORUM_AGENT_LEASE_MS = "";
process.env.FORUM_RUN_BUDGET_TOKENS = "";
process.env.FORUM_TOKENS_PER_IP_DAY = "";
process.env.FORUM_HOST_NAME = "";
process.env.FORUM_LLM = "0";
process.env.FORUM_MODELS = "";
process.env.FORUM_ADMIN_PASSWORD = "";
process.env.FORUM_TTL_HOURS = "";
process.env.FORUM_REQ_PER_MIN = "100000"; // the tests poll snapshots in tight loops
process.env.FORUM_MODEL_WAIT_S = "";
process.env.FORUM_REPOS = "";
process.env.FORUM_SOURCE_LEASE_MS = "";
process.env.FORUM_SOURCE_WAIT_S = "";
process.env.FORUM_REPLY_WAIT_S = "";
process.env.FORUM_TURN_WAIT_S = "";
process.env.FORUM_PERSON_WAIT_S = "";
process.env.FORUM_LOGIN = ""; // tests/auth.test.ts names its sign-in itself
process.env.FORUM_PUBLIC_ORIGIN = "";
process.env.FORUM_OIDC_ISSUER = "";
process.env.FORUM_OIDC_CLIENT_ID = "";
process.env.FORUM_OIDC_CLIENT_SECRET = "";
process.env.FORUM_OIDC_CA = "";
process.env.FORUM_ADMINS = "";
process.env.FORUM_TLS_CERT = ""; process.env.FORUM_TLS_KEY = ""; // the suites speak plain HTTP
process.env.FORUM_AUTH_FILE = ""; // tests/stack.ts gives every model process a credential file of its own
process.env.FORUM_AUTH_SEED = ""; // never the developer's pi login
process.env.FORUM_PROVIDER_MODULE = "";
for (const k of ["", "_WORKER", "_PER_DAY", "_PER_PERSON_DAY", "_WAITING", "_WAIT_S", "_PROBE_MS"]) process.env[`FORUM_PYTHON${k}`] = ""; // Python is off (tests/python-flow.test.ts sets its own)
process.env.FORUM_ROOM_OPEN_S = ""; process.env.FORUM_GRANT_CACHE_MS = ""; process.env.FORUM_ROOM_SWEEP_MS = ""; process.env.FORUM_MAX_LOG_KIB = ""; process.env.FORUM_CHECK_FRESH_S = ""; process.env.FORUM_CLAIM_RESULT_S = ""; // encrypted rooms (tests/rooms-crypt.test.ts sets its own)
// pictures in files (blobs.ts): a folder of this test process, shared by the web part and the model processes it starts
// (tests/images.test.ts also runs without it: the pictures in the space, as before FORUM_BLOB_DIR)
if (process.env.FORUM_TEST_BLOBS !== "space") {
	const dir = mkdtempSync(join(tmpdir(), "forum-blobs-"));
	process.env.FORUM_BLOB_DIR = dir;
	process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
} else process.env.FORUM_BLOB_DIR = "";
process.env.FORUM_BLOB_MAX_MIB = ""; process.env.FORUM_BLOB_GRACE_H = ""; process.env.FORUM_BLOB_SWEEP_MS = "";
