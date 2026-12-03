// The store contract of the MCP authorization server (docs/mcp-contract.en.md, section 6) held to `spaceAuthStore`:
// on a PhiSpaces in this process, and over RemoteSpace against the service under test (the TypeScript one, or the
// server of PHI_SPACES_SERVER_CMD).
import { PhiSpaces } from "../src/index.ts";
import { spaceAuthStore } from "../src/mcp/auth/index.ts";
import { storeContractTests } from "../src/mcp/testing.ts";
import { remoteSpace } from "./support/client-under-test.ts";
import { ctx } from "./support/persistent.ts";
import { openTestHost } from "./support/host.ts";
import { underTest } from "./support/service-under-test.ts";

const IDENTITIES = { "peer-a": { principal: { peerId: "peer-a", agentId: "w1" }, roles: ["member"] } };

storeContractTests(async () => spaceAuthStore(new PhiSpaces(await openTestHost(ctx), ctx)), { name: "PhiSpaces: " });

storeContractTests(async (t) => {
	const u = await underTest({ identities: IDENTITIES });
	t.after(() => u.close());
	return spaceAuthStore(remoteSpace(u.transport("peer-a"), { sleep: () => Promise.resolve(), backoffMs: 1 }));
}, { name: "RemoteSpace: " });
