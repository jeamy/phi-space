<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Links to a running game: always the LAN address

Lux tests from other computers in the local network, where `localhost` is their own machine. After every start or
restart, give him the link with this machine's LAN address, never `localhost` or `127.0.0.1`:
`http://192.168.8.27:<PORT>` (3900 by default, the trade test world 3930).

- The local `.env` sets `SPACES_MMO_BIND=192.168.8.27`, so `npm start` listens there and logs the right link
  (`[web] spaces-mmo listening on http://192.168.8.27:3900`). Do not override it with `127.0.0.1` in a start script.
- Open the link (`curl <link>/healthz`) before you pass it on. The game does not answer on `localhost` then, on this
  machine either.
- Docker test beds: `HOST_BIND=192.168.8.27 npm run docker:local:up`, link `http://192.168.8.27:3910`.
- Local network only: never `0.0.0.0`, which also opens it on the VPN interfaces. If the address has changed, see
  `ip -br -4 addr`.
- The encrypted chat needs https or `localhost` and does not work at this link. To test it from another machine:
  `ssh -N -L 3930:192.168.8.27:3930 lux@192.168.8.27`, then `http://localhost:3930` there.
- Automated tests ignore `.env` and stay on `127.0.0.1`; big and nano stay behind their nginx.

## Before every deploy to big that starts the worlds anew: the rehearsal

Lux has decided it on 2 January 2027, for every agent. Run `npm run rehearse` in the checkout of exactly the commit that goes live. It starts the world
servers on a copy of the real game, twice, and says `The rehearsal passed` or what is wrong. It reads big only, takes some minutes, and deletes the copies.

- Failed: no deploy, whoever has said yes. Fix it, commit, rehearse again.
- It does not replace the yes of Lux or imgrid, the backup before the switch or the look at the four regions, the fires and the belongings after it.
- A swap of the web process alone needs no rehearsal.
- Push the commit first, and check on big after `git pull` that it is the one that was rehearsed.

## Tests: only those that fit the change

Lux has decided it, for every agent: no full `npm test` after small changes. Typecheck, then the test files that cover the change
(`node --no-warnings --experimental-strip-types --import ./tests/test-env.ts --test tests/<file>.test.ts`). The full suite at most once
before a new world version goes live, and never while the machine is busy. The rule in full: "Commands" in the root `AGENTS.md`.
