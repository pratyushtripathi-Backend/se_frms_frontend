import apiClient from "../../../services/apiClient";

// ai-service, routed through the gateway. Override via VITE_AI_API_BASE_URL
// if it runs somewhere else.
const aiApiBaseUrl =
  import.meta.env.VITE_AI_API_BASE_URL ?? "http://localhost:8085/api/v1";

// Backend caps at 20 history turns and 4000 chars per message/turn
// (ChatRequest/ChatTurn validation) - mirrored here so the UI fails the
// same way before a request is ever sent, and so a long-running
// conversation keeps working by dropping its oldest turns instead of
// erroring once it passes 20.
export const MAX_HISTORY_TURNS = 20;
export const MAX_MESSAGE_LENGTH = 4000;

// history: [{ role: "user" | "assistant", content: string }], oldest first.
// Returns the assistant's reply string.
export async function sendChatMessage(history, message) {
  const response = await apiClient.post(
    `${aiApiBaseUrl}/ai/chat`,
    {
      history: (history ?? []).slice(-MAX_HISTORY_TURNS),
      message,
    },
    { skipAuthRedirect: true },
  );
  return response.data.reply;
}
