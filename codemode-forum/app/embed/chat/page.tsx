import { EmbedChat } from "../../../client/forum/EmbedChat.tsx";
import "../../../client/styles/page.css";

// the chat alone, for FILES' page to show in a frame (FORUM_EMBED_ORIGINS); docs/forum-chat-plan-2026-12-04.en.md
export default function Page() {
	return <EmbedChat />;
}
