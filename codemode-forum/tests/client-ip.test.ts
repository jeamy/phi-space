// The client address behind the reverse proxy (server/index.ts clientIp): believed only from the loopback and from the
// peers of FORUM_PROXY_PEERS (on big the gateway of the bridge network, docker/docker-compose.big.yml).
import test from "node:test";
import assert from "node:assert/strict";
import { clientIp, isProxyPeer } from "../server/index.ts";

const req = (remoteAddress: string, xff?: string) => ({ socket: { remoteAddress }, headers: xff === undefined ? {} : { "x-forwarded-for": xff } }) as never;
const gateway = new Set(["172.31.41.1"]);

test("x-forwarded-for counts from the loopback and from a named proxy peer only", () => {
	assert.equal(clientIp(req("127.0.0.1", "203.0.113.7"), new Set()), "203.0.113.7");
	assert.equal(clientIp(req("::ffff:127.0.0.1", "198.51.100.1, 203.0.113.7"), new Set()), "203.0.113.7");
	assert.equal(clientIp(req("172.31.41.1", "203.0.113.7"), new Set()), "172.31.41.1");
	assert.equal(clientIp(req("172.31.41.1", "203.0.113.7"), gateway), "203.0.113.7");
	assert.equal(clientIp(req("::ffff:172.31.41.1", "2001:db8:1:2:3:4:5:6"), gateway), "2001:db8:1:2::/64");
	// another container of the network is no proxy, whatever it claims
	assert.equal(clientIp(req("172.31.41.5", "203.0.113.7"), gateway), "172.31.41.5");
	assert.equal(clientIp(req("172.31.41.1"), gateway), "172.31.41.1");
});

test("a proxy peer is matched as a whole address", () => {
	assert.ok(isProxyPeer("172.31.41.1", gateway));
	assert.ok(!isProxyPeer("172.31.41.10", gateway));
	assert.ok(!isProxyPeer("2001:db8::1", gateway));
	assert.ok(isProxyPeer("::1", new Set()));
});
