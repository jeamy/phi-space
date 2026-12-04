// The chat's entries and its prompt (docs/forum-chat-plan-2026-12-04.en.md): the web process writes a chat's turns,
// the model process builds a chat call's prompt from them (calls.ts, kind `chat`), as it does for every other call; the
// call entry names the chat only (its session `chat:<chatId>`). No pi-ai and no hub here: both processes load this.
//
//   ForumChat  a person's chat: its title, the model and access last used, and the system text the web process wrote
//              (who the person is, the tools with their inputs, the fixed form of a tool request)
//   ChatTurn   one turn: the person's message, a model's answer, its tool request, the tool's result, a run it proposed
//              (which waits for the person's click), an error. Kept CHAT.leaseMs after it was written.
// Chat entries are not sealed: the chat reads and writes no encrypted room (forum-tools.ts plainOnly).
import type { SpaceLike } from "phi-spaces";
import type { TextCall } from "./llm.ts";

export const CHAT = {
	/** tool requests of a model per message of the person; the call after the last one must answer */
	steps: 8,
	/** characters of the chat's turns a prompt shows, the newest first to stay */
	history: 48_000,
	personChars: 4_000, toolChars: 12_000, modelChars: 20_000,
	/** turns of a chat, chats of a person */
	turns: 200, chats: 20,
	leaseMs: 7 * 24 * 3600_000,
	maxTokens: 4_000,
};
export const CHAT_SESSION = "chat:";
export const chatIdOf = (session: string): string | null => (session.startsWith(CHAT_SESSION) ? session.slice(CHAT_SESSION.length) : null);

export type ChatAccess = "own" | "forum";
export type ForumChat = { chatId: string; owner: string; title: string; model: string; access: ChatAccess; system: string; ts: number };
export type ChatRole = "person" | "model" | "call" | "result" | "proposal" | "error";
export type ChatTurn = {
	chatId: string; owner: string; seq: number; role: ChatRole; text: string;
	/** call, result, proposal: the tool and its arguments; result: whether it worked */
	tool?: string; args?: Record<string, unknown>; ok?: boolean;
	/** proposal: open until the person starts or discards it */
	state?: "open" | "started" | "discarded";
	/** model: the model that answered and what the answer used */
	model?: string; usage?: { total: number; costUsd: number };
	ts: number;
};

export async function chatTurns(space: SpaceLike, chatId: string): Promise<ChatTurn[]> {
	return (await space.readAll({ type: "ChatTurn", fields: { chatId } }, { limit: CHAT.turns + 20 })).map((e) => e.fields as unknown as ChatTurn).sort((a, b) => a.seq - b.seq);
}

/** A tool request in the fixed form: a first line `TOOL <name>`, then one JSON object (in a code fence or not). Null:
 *  the answer is text for the person. */
export function parseToolCall(text: string): { tool: string; args: Record<string, unknown> } | { error: string } | null {
	const m = /^\s*TOOL[ \t]+([A-Za-z0-9_.-]{1,64})[ \t]*(?:\r?\n([\s\S]*))?$/.exec(text);
	if (!m) return null;
	let body = (m[2] ?? "").trim();
	const fence = /^```[a-z]*\s*\n([\s\S]*?)\n?```\s*$/.exec(body);
	if (fence) body = fence[1]!.trim();
	if (!body) return { tool: m[1]!, args: {} };
	try {
		const v = JSON.parse(body);
		if (typeof v !== "object" || v === null || Array.isArray(v)) return { error: "the arguments must be one JSON object" };
		return { tool: m[1]!, args: v as Record<string, unknown> };
	} catch { return { error: "the arguments are not valid JSON" }; }
}

const lineOf = (t: ChatTurn): string => {
	switch (t.role) {
		case "person": return `## The person\n${t.text}`;
		case "model": return `## You\n${t.text}`;
		case "call": return `## You (tool request)\nTOOL ${t.tool}\n${JSON.stringify(t.args ?? {})}`;
		case "result": return `## Result of ${t.tool}${t.ok ? "" : " (refused)"}\n${t.text}`;
		case "proposal": return `## Run proposed\n${t.text} (the person decides with a click: ${t.state === "started" ? "started" : t.state === "discarded" ? "discarded" : "not yet decided"})`;
		case "error": return `## Note\n${t.text}`;
	}
};

/** The prompt of a chat call: the system text of the chat and its turns, the newest within CHAT.history. After
 *  CHAT.steps tool requests since the person's last message, the model must answer. */
export async function chatPrompt(space: SpaceLike, call: { session: string; model: string }): Promise<TextCall> {
	const chatId = chatIdOf(call.session);
	const chat = chatId ? ((await space.readAll({ type: "ForumChat", fields: { chatId } }, { limit: 1 }))[0]?.fields as unknown as ForumChat | undefined) : undefined;
	if (!chat) throw new Error("the chat is gone");
	const turns = await chatTurns(space, chat.chatId);
	const lastPerson = turns.map((t) => t.role).lastIndexOf("person");
	const steps = turns.slice(lastPerson + 1).filter((t) => t.role === "call").length;
	const shown: string[] = [];
	let chars = 0;
	for (let i = turns.length - 1; i >= 0; i--) {
		const l = lineOf(turns[i]!);
		if (shown.length && chars + l.length > CHAT.history) { shown.unshift("(earlier turns are left out)"); break; }
		shown.unshift(l); chars += l.length;
	}
	const end = steps >= CHAT.steps
		? "You cannot use any more tools for this message: answer the person now, in plain text."
		: "Answer the person in plain text, or ask for one tool in the fixed form.";
	return { model: call.model, system: chat.system, user: `${shown.join("\n\n")}\n\n${end}`, maxTokens: CHAT.maxTokens };
}
