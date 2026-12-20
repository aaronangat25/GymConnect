import {
  AlertCircle,
  ArrowUpRight,
  MessageSquare,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { sendAiChatMessage } from "../api/phase6";
import {
  type AiChatHistoryItem,
  type AiChatSuggestedAction,
  aiChatPromptFormSchema,
} from "../schemas/phase6";

const STARTER_CHIPS: readonly string[] = [
  "Which branch is open 24/7?",
  "Compare single-branch vs all-branch plans",
  "Is Whey Protein in stock in Bacoor?",
  "How does QR entrance work?",
] as const;

interface ChatMessageEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  source?: "gemini" | "fallback";
  suggestedActions?: AiChatSuggestedAction[];
}

export interface AiInquiryChatbotProps {
  activeBranchId?: string | null;
  activeBranchName?: string | null;
  onSelectBranch?: (branchId: string) => void;
  onOpenAuth?: (mode: "login" | "register") => void;
}

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#111111]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedReplyBody({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (keyPrefix: string): void => {
    if (bulletBuffer.length === 0) return;
    blocks.push(
      <ul key={keyPrefix} className="my-1.5 list-disc space-y-1 pl-4">
        {bulletBuffer.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>,
    );
    bulletBuffer = [];
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      bulletBuffer.push(trimmed.slice(2).trim());
      return;
    }
    flushBullets(`bullets-${index}`);
    if (trimmed.length === 0) {
      return;
    }
    if (/^(?:\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${index}`} className="my-2 border-[#E2E2DF]" />);
      return;
    }
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]?.length ?? 3;
      const headingText = headingMatch[2]?.trim() ?? "";
      const HeadingTag = level <= 2 ? "h3" : "h4";
      blocks.push(
        <HeadingTag
          key={`h-${index}`}
          className={`font-semibold leading-snug text-[#111111] ${
            level <= 2 ? "pt-1 text-[13.5px]" : "pt-0.5 text-[13px]"
          }`}
        >
          {renderInlineBold(headingText)}
        </HeadingTag>,
      );
      return;
    }
    blocks.push(
      <p key={`p-${index}`} className="leading-relaxed">
        {renderInlineBold(trimmed)}
      </p>,
    );
  });

  flushBullets("bullets-end");

  return <div className="space-y-1.5 text-[13px] text-[#111111]">{blocks}</div>;
}

function resolveActionDestination(action: AiChatSuggestedAction): string {
  const candidate =
    action.to ?? action.href ?? action.route ?? action.target ?? "";
  if (
    (candidate.startsWith("/") && !candidate.startsWith("//")) ||
    candidate.startsWith("#")
  ) {
    return candidate;
  }

  const hint = `${action.action_type ?? ""} ${action.label}`.toLowerCase();
  if (hint.includes("shop") || hint.includes("whey") || hint.includes("gear")) {
    return "/shop";
  }
  if (hint.includes("register") || hint.includes("join") || hint.includes("sign up")) {
    return "/register";
  }
  if (hint.includes("login") || hint.includes("sign in") || hint.includes("portal")) {
    return "/portal";
  }
  if (hint.includes("coach")) {
    return "#coaches";
  }
  if (hint.includes("plan") || hint.includes("membership") || hint.includes("pricing")) {
    return "#plans";
  }
  if (hint.includes("qr") || hint.includes("access") || hint.includes("pass")) {
    return "#smart-access";
  }
  if (
    hint.includes("branch") ||
    hint.includes("bacoor") ||
    hint.includes("alabang") ||
    hint.includes("makati") ||
    hint.includes("bgc") ||
    hint.includes("location")
  ) {
    return "#locations";
  }
  return "#locations";
}

export function AiInquiryChatbot({
  activeBranchId = null,
  activeBranchName = null,
  onSelectBranch,
  onOpenAuth,
}: AiInquiryChatbotProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const panelId = useId();
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessageEntry[]>([]);
  const [inputValue, setInputValue] = useState<string>("");
  const [sending, setSending] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, sending]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
        launcherRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleOpenDrawer(): void {
    setOpen(true);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  }

  function handleCloseDrawer(): void {
    setOpen(false);
    launcherRef.current?.focus();
  }

  function handleResetConversation(): void {
    setMessages([]);
    setErrorMessage(null);
    setInputValue("");
    inputRef.current?.focus();
  }

  async function submitPrompt(rawPrompt: string): Promise<void> {
    if (sending) return;
    const parsed = aiChatPromptFormSchema.safeParse({ message: rawPrompt });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? "Enter a valid question.");
      return;
    }

    const promptText = parsed.data.message;
    setErrorMessage(null);
    setInputValue("");

    const historyPayload: AiChatHistoryItem[] = messages.slice(-8).map((msg) => ({
      role: msg.role,
      content: msg.content.slice(0, 500),
    }));

    const userMsg: ChatMessageEntry = {
      id: `u-${Date.now()}`,
      role: "user",
      content: promptText,
    };

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const response = await sendAiChatMessage({
        message: promptText,
        history: historyPayload,
        active_branch_id: activeBranchId ?? undefined,
      });

      const assistantMsg: ChatMessageEntry = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: response.reply,
        source: response.source,
        suggestedActions: response.suggested_actions,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 429) {
          setErrorMessage(
            "Inquiry limit reached for this minute. Please wait a moment and try again.",
          );
        } else {
          setErrorMessage(error.message);
        }
      } else {
        setErrorMessage(
          "IronPulse AI assistant is temporarily unreachable. Please retry in a moment.",
        );
      }
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submitPrompt(inputValue);
  }

  function handleActionClick(action: AiChatSuggestedAction): void {
    if (action.branch_id && onSelectBranch) {
      onSelectBranch(action.branch_id);
    }

    const destination = resolveActionDestination(action);

    if (destination === "/register" && onOpenAuth && location.pathname === "/") {
      setOpen(false);
      onOpenAuth("register");
      return;
    }

    if (destination === "/login" && onOpenAuth && location.pathname === "/") {
      setOpen(false);
      onOpenAuth("login");
      return;
    }

    if (destination.startsWith("#")) {
      const anchorId = destination.slice(1);
      if (location.pathname !== "/") {
        navigate(`/${destination}`);
        setOpen(false);
        return;
      }
      const targetEl = document.getElementById(anchorId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth" });
        if (window.innerWidth < 768) {
          setOpen(false);
        }
      }
      return;
    }

    navigate(destination);
    setOpen(false);
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 sm:bottom-6 sm:right-6">
      {open ? (
        <section
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-label="IronPulse AI Inquiry Concierge"
          className="animate-panel-enter flex max-h-[min(620px,calc(100dvh-5.5rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E2E2DF] bg-white text-[#111111] shadow-[0_24px_60px_rgba(10,10,10,0.34)] sm:w-[400px]"
        >
          {/* Obsidian Header */}
          <header className="flex items-center justify-between gap-3 bg-[#0A0A0A] px-5 py-4 text-white">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="relative inline-flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                  <span className="animate-pulse-live absolute inline-flex h-full w-full rounded-full bg-[#FF5A1F]" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#FF5A1F]" />
                </span>
                <h2 className="text-sm font-semibold tracking-[-0.015em]">
                  IronPulse AI Concierge
                </h2>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[#9E9E9E]">
                {activeBranchName
                  ? `Grounded on live club data · ${activeBranchName}`
                  : "Live hours, plans, coaches & branch stock"}
              </p>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 ? (
                <button
                  type="button"
                  onClick={handleResetConversation}
                  aria-label="Reset conversation"
                  title="Clear conversation"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#9E9E9E] transition hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleCloseDrawer}
                aria-label="Close IronPulse AI drawer"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#9E9E9E] transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Messages & Starter Chips */}
          <div className="flex-1 space-y-4 overflow-y-auto bg-[#F5F5F4] p-4">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#E2E2DF] bg-white p-4">
                  <p className="text-xs font-medium text-[#5F5F5C]">(Club Concierge)</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#111111]">
                    Ask about 24/7 access at BGC, single- vs all-branch memberships, live
                    supplement stock, or 60-second QR entry.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="px-1 text-[11px] font-medium uppercase tracking-wider text-[#5F5F5C]">
                    Quick Questions
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {STARTER_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={sending}
                        onClick={() => void submitPrompt(chip)}
                        className="min-h-11 rounded-xl border border-[#E2E2DF] bg-white px-3.5 py-2 text-left text-xs font-medium text-[#111111] transition hover:border-[#0A0A0A] hover:bg-[#EAEAE6] disabled:opacity-50"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((msg) =>
                  msg.role === "user" ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0A0A0A] px-4 py-2.5 text-[13px] leading-relaxed text-white">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div key={msg.id} className="space-y-2">
                      <div className="rounded-2xl rounded-bl-sm border border-[#E2E2DF] bg-white p-4">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[#5F5F5C]">
                            IronPulse AI
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              msg.source === "gemini"
                                ? "bg-[#FF5A1F]/10 text-[#FF5A1F]"
                                : "bg-[#F5F5F4] text-[#5F5F5C]"
                            }`}
                          >
                            {msg.source === "gemini" ? "Live Gemini" : "Live Catalog"}
                          </span>
                        </div>
                        <FormattedReplyBody content={msg.content} />

                        {msg.suggestedActions && msg.suggestedActions.length > 0 ? (
                          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#E2E2DF] pt-3">
                            {msg.suggestedActions.map((action, idx) => (
                              <button
                                key={`${msg.id}-act-${idx}`}
                                type="button"
                                onClick={() => handleActionClick(action)}
                                className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-3 py-1 text-xs font-medium text-[#111111] transition hover:border-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"
                              >
                                <span>{action.label}</span>
                                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ),
                )}

                {sending ? (
                  <div className="rounded-2xl border border-[#E2E2DF] bg-white px-4 py-3 text-xs text-[#5F5F5C]">
                    Checking live IronPulse club data…
                  </div>
                ) : null}
              </div>
            )}

            {errorMessage ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-[#DC2626]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            <div ref={scrollEndRef} />
          </div>

          {/* Input Composer */}
          <div className="border-t border-[#E2E2DF] bg-white px-3 pt-3 pb-2.5">
            <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
              <label htmlFor={`${panelId}-input`} className="sr-only">
                Ask IronPulse AI a question
              </label>
              <input
                ref={inputRef}
                id={`${panelId}-input`}
                type="text"
                value={inputValue}
                maxLength={500}
                disabled={sending}
                onChange={(event) => setInputValue(event.target.value)}
                placeholder="Ask about hours, plans, or stock..."
                className="min-h-11 flex-1 rounded-full border border-[#E2E2DF] bg-[#F5F5F4] px-4 text-sm text-[#111111] placeholder:text-[#5F5F5C] focus:border-[#0A0A0A] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || inputValue.trim().length < 2}
                aria-label="Send inquiry"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-white transition hover:bg-[#FF5A1F] disabled:opacity-40"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
            <p className="mt-2 px-1 text-[10px] leading-snug text-[#5F5F5C]">
              RA 10173 Privacy Notice: Do not share personal emails, phone numbers, or
              receipt IDs. Inquiries may be processed via external Gemini AI.
            </p>
          </div>
        </section>
      ) : (
        <button
          ref={launcherRef}
          type="button"
          onClick={handleOpenDrawer}
          aria-expanded={open}
          aria-controls={panelId}
          className="group inline-flex min-h-12 items-center gap-3 rounded-full border border-white/15 bg-[#0A0A0A] py-2 pl-4 pr-5 text-sm font-medium text-white shadow-[0_14px_34px_rgba(0,0,0,0.4)] transition hover:border-[#FF5A1F]/60 hover:bg-[#141414] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A1F] focus-visible:ring-offset-2"
        >
          <span className="relative inline-flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            <span className="animate-pulse-live absolute inline-flex h-full w-full rounded-full bg-[#FF5A1F]" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#FF5A1F]" />
          </span>
          <MessageSquare className="h-4 w-4 text-[#FF5A1F]" aria-hidden="true" />
          <span>Ask IronPulse AI</span>
        </button>
      )}
    </div>
  );
}
