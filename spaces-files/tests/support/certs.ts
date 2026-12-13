// A self-signed P-256 certificate for localhost and 127.0.0.1, made with openssl (a system tool, as in
// spaces/test/test-netcup-fencing.test.ts); the tests of the adapters, the standby and the replica processes share it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Writes `<name>.pem` and `<name>.key` into `dir` (valid two days, common name `cn`) and returns them with their paths. */
export function certIn(dir: string, name: string, cn: string): { cert: string; key: string; certFile: string; keyFile: string } {
	const certFile = join(dir, `${name}.pem`), keyFile = join(dir, `${name}.key`);
	execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", keyFile, "-out", certFile,
		"-days", "2", "-subj", `/CN=${cn}`, "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { stdio: "ignore" });
	return { cert: readFileSync(certFile, "utf8"), key: readFileSync(keyFile, "utf8"), certFile, keyFile };
}
