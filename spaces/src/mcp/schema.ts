// The input schemas of MCP tools (docs/mcp-contract.en.md, section 2): plain JSON Schema, the subset tools need. The
// schema a client sees is the one that is checked, so `checkSchema` refuses every keyword `validate` would ignore.

export type JsonSchema = { [key: string]: unknown };

const TYPES = new Set(["object", "string", "integer", "number", "boolean", "array", "null"]);
const KEYWORDS = new Set([
	"type", "properties", "required", "additionalProperties", "items", "enum", "const", "minLength", "maxLength", "pattern",
	"minimum", "maximum", "minItems", "maxItems", "description", "title", "default",
]);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const typesOf = (s: JsonSchema): string[] | null => s.type === undefined ? null : Array.isArray(s.type) ? s.type as string[] : [s.type as string];
const count = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Throws when the schema uses anything `validate` does not check; the root must be a closed object. */
export function checkSchema(schema: unknown, at = "input", root = true): void {
	if (!isObj(schema)) throw new Error(`${at}: a schema is an object`);
	for (const k of Object.keys(schema)) if (!KEYWORDS.has(k)) throw new Error(`${at}: keyword ${k} is not supported`);
	const types = typesOf(schema);
	if (types) for (const t of types) if (typeof t !== "string" || !TYPES.has(t)) throw new Error(`${at}: unknown type ${JSON.stringify(t)}`);
	if (root && (types?.length !== 1 || types[0] !== "object")) throw new Error(`${at}: the input is an object`);
	if (types?.includes("object") || schema.properties !== undefined) {
		if (schema.additionalProperties !== false) throw new Error(`${at}: an object needs additionalProperties: false`);
		const props = schema.properties ?? {};
		if (!isObj(props)) throw new Error(`${at}: properties is an object`);
		for (const [k, v] of Object.entries(props)) checkSchema(v, `${at}.${k}`, false);
		if (schema.required !== undefined) {
			if (!Array.isArray(schema.required) || schema.required.some((r) => typeof r !== "string" || !Object.hasOwn(props, r))) throw new Error(`${at}: required names properties`);
		}
	} else if (schema.additionalProperties !== undefined || schema.required !== undefined) throw new Error(`${at}: object keywords without type object`);
	if (schema.items !== undefined) checkSchema(schema.items, `${at}[]`, false);
	if (schema.enum !== undefined && (!Array.isArray(schema.enum) || !schema.enum.length)) throw new Error(`${at}: enum is a list`);
	for (const k of ["minLength", "maxLength", "minItems", "maxItems"]) if (schema[k] !== undefined && !count(schema[k])) throw new Error(`${at}: ${k} is a count`);
	for (const k of ["minimum", "maximum"]) if (schema[k] !== undefined && typeof schema[k] !== "number") throw new Error(`${at}: ${k} is a number`);
	if (schema.pattern !== undefined) {
		if (typeof schema.pattern !== "string") throw new Error(`${at}: pattern is a string`);
		try { new RegExp(schema.pattern, "u"); } catch { throw new Error(`${at}: pattern does not compile`); }
	}
	for (const k of ["description", "title"]) if (schema[k] !== undefined && typeof schema[k] !== "string") throw new Error(`${at}: ${k} is a string`);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function typeOf(v: unknown): string {
	if (v === null) return "null";
	if (Array.isArray(v)) return "array";
	if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
	return typeof v;
}

/** The first fault of a value against a checked schema, as "path: reason", or null. */
export function validate(schema: JsonSchema, value: unknown, at = "arguments"): string | null {
	const types = typesOf(schema);
	if (types) {
		const t = typeOf(value);
		if (!types.includes(t) && !(t === "integer" && types.includes("number"))) return `${at}: expected ${types.join(" or ")}`;
	}
	if (schema.const !== undefined && !same(schema.const, value)) return `${at}: expected ${JSON.stringify(schema.const)}`;
	if (Array.isArray(schema.enum) && !schema.enum.some((e) => same(e, value))) return `${at}: expected one of ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}`;
	if (typeof value === "string") {
		const n = [...value].length;
		if (typeof schema.minLength === "number" && n < schema.minLength) return `${at}: at least ${schema.minLength} characters`;
		if (typeof schema.maxLength === "number" && n > schema.maxLength) return `${at}: at most ${schema.maxLength} characters`;
		if (typeof schema.pattern === "string" && !new RegExp(schema.pattern, "u").test(value)) return `${at}: does not match the pattern`;
	}
	if (typeof value === "number") {
		if (typeof schema.minimum === "number" && value < schema.minimum) return `${at}: at least ${schema.minimum}`;
		if (typeof schema.maximum === "number" && value > schema.maximum) return `${at}: at most ${schema.maximum}`;
	}
	if (Array.isArray(value)) {
		if (typeof schema.minItems === "number" && value.length < schema.minItems) return `${at}: at least ${schema.minItems} items`;
		if (typeof schema.maxItems === "number" && value.length > schema.maxItems) return `${at}: at most ${schema.maxItems} items`;
		if (isObj(schema.items)) for (let i = 0; i < value.length; i++) { const e = validate(schema.items, value[i], `${at}[${i}]`); if (e) return e; }
	}
	if (isObj(value)) {
		const props = (isObj(schema.properties) ? schema.properties : {}) as Record<string, JsonSchema>;
		for (const r of (schema.required as string[] | undefined) ?? []) if (!Object.hasOwn(value, r)) return `${at}.${r}: required`;
		for (const [k, v] of Object.entries(value)) {
			if (!Object.hasOwn(props, k)) {
				if (schema.additionalProperties === false) return `${at}.${k}: not allowed`;
				continue;
			}
			const e = validate(props[k]!, v, `${at}.${k}`);
			if (e) return e;
		}
	}
	return null;
}
