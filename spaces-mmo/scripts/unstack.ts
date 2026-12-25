// The way back from stacks (docs/stapel-plan-2026-12-25.en.md): every thing of every stack of a space as an entry of its
// own again. Run it with the stacking sweep off (SPACES_MMO_STACKS unset in the world worker), once per region's space,
// before going back to a game that does not know stacks.
//   node --experimental-strip-types --no-warnings scripts/unstack.ts <space address>
import { connectSpace } from "../server/space.ts";
import { unstackAll } from "../server/engine/stacks.ts";

const address = process.argv[2];
if (!address) throw new Error("usage: unstack.ts <space address>");
const conn = connectSpace(address);
try { console.log(`${await unstackAll(conn.space)} things out of stacks, ${await conn.space.count({ type: "Stack" })} stacks left`); }
finally { conn.close(); }
