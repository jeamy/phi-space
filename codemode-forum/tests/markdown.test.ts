// A section's text is untrusted (models, sources, room members): what the renderer makes of it must never carry an
// attribute or element the text did not get from the renderer itself (code audit 2026-11-30, finding 1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderSection } from "../client/lib/safe-markdown.ts";

/** Every attribute of every tag in `html`, as name=value pairs. */
const attributes = (html: string) => [...html.matchAll(/<[a-z]+((?:\s+[a-z-]+="[^"]*")*)\s*>/g)].flatMap((m) => [...m[1]!.matchAll(/([a-z-]+)="/g)].map((a) => a[1]!));

test("an image inside a link's label cannot add attributes", () => {
	const html = renderSection("![a[b](https://x.test/y)](x onerror=alert(1) y)");
	assert.ok(!/<[^>]*\sonerror=/i.test(html), html);
	for (const a of attributes(html)) assert.ok(["src", "alt", "loading", "decoding", "href", "target", "rel"].includes(a), `${a} in ${html}`);
});

test("quotes in an image's text or a link's target stay inside their attribute", () => {
	for (const md of ['![x" onerror=alert(1)](https://a.b/c)', 'inline ![x" onerror=alert(1)](https://a.b/c)', '[a](https://e.x/"onmouseover=alert(1))']) {
		const html = renderSection(md);
		// the text may still read `onerror=`, inside an attribute's value: no tag gets such an attribute
		for (const a of attributes(html)) assert.ok(!a.startsWith("on"), `${a} in ${html}`);
		// and every tag is well formed: only quoted attributes, so none can hide outside the check above
		for (const tag of html.match(/<[a-z][^>]*>/g) ?? []) assert.match(tag, /^<[a-z]+(?:\s+[a-z-]+="[^"]*")*\s*>$/, html);
	}
});

test("links and images still render", () => {
	// the image of another host is reduced to its text (below), the link stays
	assert.equal(renderSection("[![badge](https://a.b/i.png)](https://a.b)"), '<p><a href="https://a.b" target="_blank" rel="noreferrer">badge</a></p>');
	assert.equal(renderSection("**[b](https://a.b?x=1&y=2)**"), '<p><strong><a href="https://a.b?x=1&amp;y=2" target="_blank" rel="noreferrer">b</a></strong></p>');
});

test("a tab or a line break in a link's target makes it no link", () => {
	// safeLinks' one pass leaves `[x](java<TAB>script:…)` for the renderer (code audit 3.1, 4.1)
	for (const md of ["[[x](zzz)](java\tscript:alert%281%29)", "[a](java\nscript:alert(1))", "[a](java\u0000script:alert(1))"]) {
		const html = renderSection(md);
		assert.ok(!/href="[^"]*script:/i.test(html), html);
	}
});

test("images only from this site", () => {
	assert.equal(renderSection("![leak](https://evil.example/x.png?q=secret)"), "<figure>leak<figcaption>leak</figcaption></figure>");
	assert.equal(renderSection("text ![leak](https://evil.example/x.png) more"), "<p>text leak more</p>");
	// a section shows the task's pictures by naming them (README "pictures"), not as Markdown images
	assert.ok(!renderSection("![own](/api/rooms/r/images/1)").includes("<img"));
});
