import { useEffect, useRef, useState } from "react";
import { RotateCcw, Send } from "lucide-react";
import Loader from "../../../../components/ui/Loader.jsx";
import {
  MAX_MESSAGE_LENGTH,
  sendChatMessage,
} from "../../services/aiChatService.js";

const EXAMPLE_PROMPTS = [
  "How does a fraud risk score usually get calculated?",
  "What happens after a transaction is flagged for review?",
  "Explain the difference between a decision policy and a fraud rule.",
];

// Each entry is { role: "user" | "assistant", content, error? }.
// error:true entries render as a failure bubble and are never sent back as
// history on the next request.
function createMessage(role, content, error = false) {
  return { id: `${Date.now()}-${Math.random()}`, role, content, error };
}

// The backend returns a plain-text body on error (GlobalExceptionHandler), not JSON - axios
// still puts that string on error.response.data, so check for a string before falling back
// to a generic message.
function extractBackendMessage(error) {
  const data = error.response?.data;

  if (typeof data === "string" && data.trim()) {
    return data;
  }
  if (typeof data?.message === "string" && data.message.trim()) {
    return data.message;
  }
  if (typeof data?.error === "string" && data.error.trim()) {
    return data.error;
  }
  if (error.response?.status === 503) {
    return "AI chat is currently disabled.";
  }
  return "Something went wrong reaching the AI assistant. Please try again.";
}

function ChatBubble({ message }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
          message.error
            ? "bg-brand-redSoft text-brand-redDark"
            : isUser
              ? "bg-brand-red text-white"
              : "bg-white text-[#1F2430] shadow-card"
        }`}
      >
        {message.content}
      </div>
    </div>
  );
}

export default function AiChatPage() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, isSending]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const trimmedInput = input.trim();
  const isOverLimit = input.length > MAX_MESSAGE_LENGTH;
  const isNearLimit = input.length > MAX_MESSAGE_LENGTH * 0.9 && !isOverLimit;
  const canSend = trimmedInput.length > 0 && !isOverLimit && !isSending;

  const sendText = async (text) => {
    const userMessage = createMessage("user", text);
    // History sent to the backend excludes this new message (it's passed
    // separately) and any earlier failed turn (the model never actually
    // produced or received those).
    const historyForRequest = messages
      .filter((message) => !message.error)
      .map(({ role, content }) => ({ role, content }));

    setMessages((previous) => [...previous, userMessage]);
    setInput("");
    setIsSending(true);

    try {
      const reply = await sendChatMessage(historyForRequest, text);
      setMessages((previous) => [
        ...previous,
        createMessage("assistant", reply),
      ]);
    } catch (error) {
      setMessages((previous) => [
        ...previous,
        createMessage("assistant", extractBackendMessage(error), true),
      ]);
    } finally {
      setIsSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleSend = () => {
    if (canSend) {
      sendText(trimmedInput);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  const handleNewChat = () => {
    setMessages([]);
    setInput("");
    textareaRef.current?.focus();
  };

  return (
    <div className="flex h-[calc(100vh-140px)] flex-col gap-3 px-6 pb-4">
      <div className="flex items-center justify-end">
        <button
          className="flex items-center gap-1.5 rounded-md border border-brand-border bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1F2430] transition-colors hover:border-brand-red hover:text-brand-red disabled:cursor-not-allowed disabled:opacity-50"
          disabled={messages.length === 0 || isSending}
          onClick={handleNewChat}
          type="button"
        >
          <RotateCcw size={13} strokeWidth={2.2} />
          New chat
        </button>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto rounded-card border border-brand-border bg-brand-bg p-5"
      >
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <p className="text-[13px] text-brand-dim">
              Ask the AI assistant about transactions, fraud rules, or anything
              else you need help with.
            </p>
            <div className="flex flex-col gap-2">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  className="rounded-md border border-brand-border bg-white px-3 py-2 text-left text-[12px] text-[#1F2430] shadow-card transition-colors hover:border-brand-red"
                  onClick={() => sendText(prompt)}
                  type="button"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {messages.map((message) => (
            <ChatBubble key={message.id} message={message} />
          ))}

          {isSending && (
            <div className="flex justify-start">
              <div className="rounded-2xl bg-white px-4 py-2 shadow-card">
                <Loader label="" size={16} fullWidth={false} />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1 rounded-card border border-brand-border bg-white p-3 shadow-card">
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            className="min-h-[40px] max-h-[120px] flex-1 resize-none rounded-md border border-brand-border px-3 py-2 text-[13px] text-[#1F2430] outline-none focus:border-brand-red"
            disabled={isSending}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message..."
            rows={1}
            value={input}
          />

          <button
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-red text-white transition-colors hover:bg-brand-redDark disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!canSend}
            onClick={handleSend}
            type="button"
          >
            <Send size={16} strokeWidth={2.2} />
          </button>
        </div>

        {isOverLimit && (
          <span className="text-[11px] font-semibold text-brand-redDark">
            Message is too long ({input.length}/{MAX_MESSAGE_LENGTH} characters).
          </span>
        )}
        {isNearLimit && (
          <span className="text-[11px] text-brand-dim">
            {input.length}/{MAX_MESSAGE_LENGTH} characters
          </span>
        )}
      </div>
    </div>
  );
}
