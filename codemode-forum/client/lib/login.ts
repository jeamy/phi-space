// What the page needs to know about a provider's sign-in flow (client/forum/AdminPlace.tsx); no imports, so the tests
// load it as it is.

/** The address a sign-in sends the browser back to when it is this machine's own (a provider whose only allowed
 *  callback is localhost, as OpenAI's for Sign in with ChatGPT): the browser cannot reach it, the person pastes it. */
export function localRedirect(url: string | undefined): string | null {
	try {
		const back = new URL(new URL(url ?? "").searchParams.get("redirect_uri") ?? "");
		return ["localhost", "127.0.0.1", "[::1]"].includes(back.hostname) ? `${back.protocol}//${back.host}` : null;
	} catch { return null; }
}
