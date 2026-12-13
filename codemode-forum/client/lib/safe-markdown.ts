// A section's text comes from a model (and later from sources the models quote): untrusted. The shared Markdown
// renderer escapes HTML but writes any link target into href, so a target that is not a plain web address is taken out
// before rendering: the link's text stays, a `javascript:` or `data:` address does not.
import { renderMarkdownToHtml } from "./markdown.ts";

const SAFE = /^(https?:\/\/|mailto:)[^\s"'<>`]+$/i;

/** The Markdown with every link whose target is not http(s) or mailto reduced to its text. */
export const safeLinks = (markdown: string): string => markdown.replace(/\[([^\]]+)\]\(([^)]*)\)/g, (_m, label: string, href: string) => (SAFE.test(href.trim()) ? `[${label}](${href.trim()})` : label));

/** The renderer's image markup (markdown.ts writes exactly this, with both values escaped). */
const IMG = /<img src="([^"]*)" alt="([^"]*)" loading="lazy" decoding="async">/g;

/** A section's text as HTML. Images only from this site: an image from another host would be fetched by every member's
 *  browser that shows the section, without a click, and its address could carry what the room shows (an encrypted
 *  room's text too); such an image is reduced to its text. */
export const renderSection = (markdown: string): string =>
	renderMarkdownToHtml(safeLinks(markdown)).replace(IMG, (img, src: string, alt: string) => (/^\/(?!\/)/.test(src) ? img : alt));
