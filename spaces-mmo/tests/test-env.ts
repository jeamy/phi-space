// Preloaded by `npm test`: keeps a developer's local .env out of the tests. server/env.ts never overrides variables
// that are already set, so empty values here win.
process.env.SPACES_MMO_BIND = "127.0.0.1"; // the local .env names the LAN address (AGENTS.md)
process.env.SPACES_MMO_SPACE = ""; // tests/stack.ts starts spaces of its own for every test
process.env.SPACES_MMO_ACCOUNTS = "";
process.env.SPACES_MMO_LISTEN = "";
process.env.SPACES_MMO_ACCOUNTS_LISTEN = "";
process.env.SPACES_MMO_DATA = "";
process.env.SPACES_MMO_WORLD = "";
process.env.SPACES_MMO_SETUP_TOKEN = "";
process.env.SPACES_MMO_GUEST_TTL_MS = "";
process.env.SPACES_MMO_PENDING_MS = "";
process.env.SPACES_MMO_WEB_SESSION_MS = "";
process.env.SPACES_MMO_SESSION_LEASE_MS = "";
process.env.SPACES_MMO_CLEANUP_MS = "";
process.env.SPACES_MMO_MSG_LEASE_MS = "";
process.env.SPACES_MMO_REQ_PER_MIN = "100000"; // the tests call in tight loops; the login limit has its own test
process.env.SPACES_MMO_GUESTS_PER_HOUR = "100000";
process.env.SPACES_MMO_REGISTRATIONS_PER_DAY = "100000";
process.env.SPACES_MMO_CMD_BURST = "100000"; // likewise for typed commands; tests/collision.test.ts tests the limit with a web process of its own
process.env.SPACES_MMO_CMD_PER_SEC = "100000";
process.env.SPACES_MMO_YEAR_DAYS = "0"; // the tests run on a clock of their own; tests/seasons.test.ts sets a year
process.env.SPACES_MMO_TICK_FLOORS = "0"; // the tests' clocks run thousands of times faster: their jobs keep the world's pace (tests/weltzeit.test.ts tests the floors)
process.env.SPACES_MMO_WIND = "0"; // a mill grinds by the wind: the tests that time one need it still; tests/wind.test.ts moves it itself
process.env.SPACES_MMO_LLM = ""; // never a real model in the tests: a test that wants one names tests/fake-llm.ts
process.env.SPACES_MMO_LLM_MODULE = "";
process.env.SPACES_MMO_TEST = "";
process.env.SPACES_MMO_DURABLE_NPCS = "0";
process.env.SPACES_MMO_DURABLE_STORE = "";
process.env.SPACES_MMO_DURABLE_MODELS_MODULE = "";
// the three roles of the earlier phases; the people of the islands (server/npc/economy.ts) would walk through their
// tests, and tests/economy.test.ts plays them itself
process.env.SPACES_MMO_NPCS = "ines,bo,fremder";
// no settlers (server/npc/settlers.ts) unless a test asks for them: they would play through every test's world
process.env.SPACES_MMO_SETTLERS_MIN = "0";
// nor the tide's staples (engine/fire.ts): the tests build on fixed cells and count what the tide brings
process.env.SPACES_MMO_STAPLES = "0";
// nor the rooms' growth to twice their size (engine/commands/growth.ts): the tests build on fixed cells; tests/growth.test.ts asks for it
process.env.SPACES_MMO_LAND_MIN = "0";
// a pack carries 40 load in the game (engine/pack.ts); the tests hand out dozens of things and then gather more: tests/pack.test.ts tests the limit
process.env.SPACES_MMO_PACK_MAX = "100000";
process.env.SPACES_MMO_COMMONS = "0"; // no community beds of the world's own where a test counts its own; tests/commons.test.ts lays them
