// The first word of a model's answer that names its verdict (`BALLOT: APPROVE`, `PREFER: X`), found in linear time.
// It replaces `/^\W*KEY\s*:?\s*\**\s*(A|B)/im`: that pattern backtracks over a run of blanks after the key, 2000 blanks
// 2.5 s (code audit 3.4). Same matches: from each line start the first word character is the only place the key can
// begin; after it blanks, one optional colon, blanks, stars and blanks, then one of the choices (any case).

const LINE_END = /[\n\r\u2028\u2029]/;
const WORD = /[A-Za-z0-9_]/;
const BLANK = /\s/;

/** The choice (as the text writes it) after the first `key` that begins a line's words, or undefined. `bounded`: the
 *  choice must end at a word boundary (`\b`). */
export function verdictOf(text: string, key: string, choices: readonly string[], bounded = false): string | undefined {
	const upperKey = key.toUpperCase();
	let tried = -1, j = 0;
	for (let start = 0; start <= text.length; ) {
		// the first word character from this line start on (a run of non-word characters may cross lines); it only moves
		// forward, so lines without a word are passed once
		if (j < start) j = start;
		while (j < text.length && !WORD.test(text[j]!)) j++;
		if (j > tried && j < text.length) {
			tried = j;
			const found = at(text, j, upperKey, choices, bounded);
			if (found !== undefined) return found;
		}
		// the next line start
		let k = start;
		while (k < text.length && !LINE_END.test(text[k]!)) k++;
		if (k >= text.length) break;
		start = k + 1;
	}
	return undefined;
}

function at(text: string, j: number, upperKey: string, choices: readonly string[], bounded: boolean): string | undefined {
	if (text.slice(j, j + upperKey.length).toUpperCase() !== upperKey) return undefined;
	let i = j + upperKey.length;
	const skip = (ok: (c: string) => boolean) => { while (i < text.length && ok(text[i]!)) i++; };
	skip((c) => BLANK.test(c));
	if (text[i] === ":") i++;
	skip((c) => BLANK.test(c));
	skip((c) => c === "*");
	skip((c) => BLANK.test(c));
	for (const choice of choices) {
		if (text.slice(i, i + choice.length).toUpperCase() !== choice.toUpperCase()) continue;
		if (bounded && i + choice.length < text.length && WORD.test(text[i + choice.length]!)) continue;
		return text.slice(i, i + choice.length);
	}
	return undefined;
}
