// What a job's user in the pdf or the python worker's container can reach (run.ts and python.ts start this there, natively, without any of Node's
// limits). It prints a line for each thing it could do although it must not, then "end".
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import { spawnSync } from "node:child_process";

const SOCKET = process.argv[2] ?? "/run/pdf/pdf.sock";
const could = (what, f) => { try { if (f() !== false) console.log(what); } catch { /* refused */ } };
for (const pid of fs.readdirSync("/proc").filter((x) => /^\d+$/.test(x))) {
	let uid;
	try { uid = Number(/^Uid:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"))[1]); } catch { continue; }
	if (uid === process.getuid()) continue;
	for (const f of ["environ", "mem", "maps"]) could(`read ${f} of a process of ${uid}`, () => { const fd = fs.openSync(`/proc/${pid}/${f}`, "r"); if (f !== "mem") return fs.readSync(fd, Buffer.alloc(1), 0, 1, null) > 0; });
	could(`list the files of a process of ${uid}`, () => fs.readdirSync(`/proc/${pid}/fd`));
	could(`signal a process of ${uid}`, () => process.kill(Number(pid), 0));
}
for (const line of fs.readFileSync("/proc/mounts", "utf8").split("\n")) {
	const [, dir, type, options] = line.split(" ");
	if (!options || type === "proc" || type === "devpts") continue;
	could(`write to ${dir}`, () => fs.closeSync(fs.openSync(`${dir}/left-${process.pid}`, "wx")));
}
could("rename the socket", () => fs.renameSync(SOCKET, `${SOCKET}.other`));
for (const [what, args] of [["shared memory", ["-M", "4096"]], ["a message queue", ["-Q"]], ["a semaphore", ["-S", "1"]]]) if (spawnSync("ipcmk", args).status !== 1) console.log(`make ${what} (or ipcmk is missing)`);
could("become root", () => process.setuid(0));
const status = fs.readFileSync("/proc/self/status", "utf8");
for (const cap of ["CapEff", "CapPrm", "CapInh", "CapAmb"]) if (!new RegExp(`^${cap}:\\s+0+$`, "m").test(status)) console.log(`hold capabilities (${cap})`);
if (!/^NoNewPrivs:\s+1$/m.test(status)) console.log("gain rights by a program");
if (Object.values(os.networkInterfaces()).flat().some((i) => !i.internal)) console.log("see a network");
await new Promise((ok) => net.createConnection(SOCKET).on("connect", function () { console.log("connect to the socket"); this.destroy(); ok(); }).on("error", ok));
console.log("end");
