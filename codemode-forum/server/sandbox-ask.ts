// The callers' side of the sandbox (sandbox-host.ts): the entries a PDF's reading is asked and answered with, and
// askPdf for the sources process. It holds nothing that runs hostile input, so any process may import it; the
// sandbox process itself (and with it script-runner.ts and pi-codemode) is never imported by web, agents, model or
// sources (tests/scripts.test.ts).
import { createHash, randomBytes } from "node:crypto";
import { NO_WAIT, peek, type SpaceLike } from "phi-spaces";
import type { PdfText } from "./pdf-extract.ts";
import type { PythonFor } from "./scripts.ts";

/** Base64 characters a PdfPart holds. */
export const PDF_PART = 40_000;
/** The bytes of a PDF the sources process sends at most (pdfjs reads a PDF whole). */
export const PDF_MAX_BYTES = 16 * 1024 * 1024;

export type PdfRequest = { jobId: string; session: string; parts: number; hash: string; bytes: number; maxPages: number; maxText: number; ts: number };
export type PdfResult = { jobId: string; session: string; result: PdfText | { ok: false; code: "sandbox"; message: string }; ms: number; ts: number };
/** `scripts`: it also runs scripts (scripts.ts), pi-codemode could be loaded. `pythonFor`: its FORUM_PYTHON, whether
 *  its Python worker works or not. `python`: the worker works (a test job succeeded), and Python runs for those. */
export type SandboxInfo = { procId: string; isolation: "unshare" | "worker"; pdf: true; scripts: boolean; python?: true; pythonFor?: PythonFor | "off"; ts: number };
/** How long the sources process waits for a PDF's text (FORUM_PDF_WAIT_S, default 60 s). */
export const pdfWaitMs = () => Math.max(1000, Number(process.env.FORUM_PDF_WAIT_S || 60) * 1000);

/** The sources process's side: hands a PDF to the sandbox and waits for its text. Null when no sandbox is there to
 *  read it, or none answered in time (the request is then withdrawn). */
export async function askPdf(space: SpaceLike, session: string, bytes: Buffer, lim: { pages: number; textBytes: number }, waitMs = pdfWaitMs()): Promise<PdfResult["result"] | null> {
	if (!(await peek(space, { type: "SandboxInfo" }))) return null;
	const jobId = `pdf-${randomBytes(8).toString("hex")}`, data = bytes.toString("base64"), parts = Math.ceil(data.length / PDF_PART);
	const ttl = waitMs + 120_000;
	try {
		for (let part = 0; part < parts; part++) await space.write({ type: "PdfPart", fields: { jobId, session, part, data: data.slice(part * PDF_PART, (part + 1) * PDF_PART) } }, null, ttl);
		const req: PdfRequest = { jobId, session, parts, hash: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, maxPages: lim.pages, maxText: lim.textBytes, ts: Date.now() };
		await space.write({ type: "PdfRequest", fields: req as never }, null, ttl);
		let r = null as Awaited<ReturnType<SpaceLike["take"]>>;
		for (const end = Date.now() + waitMs; !r && Date.now() < end; ) r = await space.take({ type: "PdfResult", fields: { jobId } }, Math.min(20_000, Math.max(1, end - Date.now())));
		if (!r) { await space.take({ type: "PdfRequest", fields: { jobId } }, NO_WAIT).catch(() => null); return null; }
		return (r.fields as unknown as PdfResult).result;
	} finally { while (await space.take({ type: "PdfPart", fields: { jobId } }, NO_WAIT).catch(() => null)) { /* every part */ } }
}

