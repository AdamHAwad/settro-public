"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  Loader2,
  RefreshCcw,
  Send,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getConversationStateBadgeClass,
  getConversationStateLabel,
} from "@/lib/conversation-state";
import type { ConversationMessage } from "@/lib/conversations";
import {
  buildDemoRenderableMessages,
  didDemoSendPersist,
  pruneOptimisticDemoMessages,
  shouldKeepDemoConversationHot,
} from "@/lib/demo-chat.mjs";

type OptimisticViewerMessage = {
  clientId: string;
  text: string;
  submittedAt: string;
};

type DemoRenderableMessage = {
  id: string;
  side: "viewer" | "assistant";
  text: string;
  pending: boolean;
  createdAt: string;
};

type DemoSessionResponse = {
  restaurantName: string;
  conversation: {
    id: string;
    contactId: string;
    state: string;
    createdAt: string;
    updatedAt: string;
    contact: {
      id: string;
      name: string | null;
      phone_e164: string | null;
    } | null;
  } | null;
  menuSync: {
    scrape_status: string | null;
    scrape_started_at: string | null;
    last_synced_at: string | null;
    scrape_error: string | null;
  } | null;
};

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function extractUrls(value: string) {
  const matches = value.match(/https?:\/\/\S+/g);
  return matches || [];
}

function renderMessageText(value: string) {
  const parts = value.split(/(https?:\/\/\S+)/g).filter(Boolean);

  return parts.map((part, index) => {
    if (/^https?:\/\/\S+$/.test(part)) {
      return (
        <a
          key={`${part}-${index}`}
          href={part}
          target="_blank"
          rel="noreferrer"
          className="break-all text-primary underline underline-offset-2"
        >
          {part}
        </a>
      );
    }

    return <span key={`${index}-${part.slice(0, 12)}`}>{part}</span>;
  });
}

function formatMenuSyncStatus(
  menuSync: DemoSessionResponse["menuSync"]
) {
  if (!menuSync?.scrape_status) {
    return {
      label: "Menu sync will appear here after Clover connects.",
      tone: "text-text-muted",
    };
  }

  if (menuSync.scrape_status === "in_progress") {
    return {
      label: "Clover menu sync is running.",
      tone: "text-primary",
    };
  }

  if (menuSync.scrape_status === "failed") {
    return {
      label: menuSync.scrape_error || "Clover menu sync failed.",
      tone: "text-error",
    };
  }

  return {
    label: "Clover menu sync is ready for review.",
    tone: "text-success",
  };
}

export function DemoClient() {
  const [session, setSession] = useState<DemoSessionResponse | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [optimisticViewerMessages, setOptimisticViewerMessages] = useState<
    OptimisticViewerMessage[]
  >([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const conversationId = session?.conversation?.id || null;
  const menuSyncStatus = formatMenuSyncStatus(session?.menuSync || null);
  const renderableMessages = useMemo(
    () =>
      buildDemoRenderableMessages({
        messages,
        optimisticViewerMessages,
      } as any) as DemoRenderableMessage[],
    [messages, optimisticViewerMessages]
  );
  const keepHotRefresh = shouldKeepDemoConversationHot({
    conversationState: session?.conversation?.state || null,
    messages,
    optimisticViewerMessages,
  } as any);
  const refreshDelayMs = keepHotRefresh ? 800 : 3000;

  const latestPaymentLink = useMemo(() => {
    for (const entry of [...renderableMessages].reverse()) {
      const text = entry.text;
      const firstUrl = extractUrls(text)[0];
      if (firstUrl && text.toLowerCase().includes("/pay/")) {
        return firstUrl;
      }
    }

    return null;
  }, [renderableMessages]);

  async function loadSession(showSpinner = false) {
    if (showSpinner) {
      setLoading(true);
    }

    try {
      setError(null);
      const response = await fetch("/api/demo/session", { cache: "no-store" });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to load Clover demo");
      }

      setSession(data as DemoSessionResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Clover demo");
    } finally {
      setLoading(false);
    }
  }

  async function loadMessages(
    activeConversationId: string,
    { suppressError = false }: { suppressError?: boolean } = {}
  ) {
    try {
      const response = await fetch(
        `/api/conversations/${activeConversationId}/messages`,
        { cache: "no-store" }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to load demo messages");
      }

      const nextMessages = (data.messages || []) as ConversationMessage[];
      setMessages(nextMessages);
      setOptimisticViewerMessages((current) =>
        pruneOptimisticDemoMessages({
          messages: nextMessages,
          optimisticViewerMessages: current,
        } as any)
      );

      return nextMessages;
    } catch (err) {
      if (!suppressError) {
        setError(err instanceof Error ? err.message : "Failed to load demo messages");
      }
      return null;
    }
  }

  useEffect(() => {
    void loadSession(true);
  }, []);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setOptimisticViewerMessages([]);
      return;
    }

    void loadMessages(conversationId);
    const intervalId = window.setInterval(() => {
      void loadMessages(conversationId);
      void loadSession(false);
    }, refreshDelayMs);

    return () => window.clearInterval(intervalId);
  }, [conversationId, refreshDelayMs]);

  async function mutateSession(
    action: "start" | "reset" | "message",
    nextMessage?: string,
    options?: { idempotencyKey?: string }
  ) {
    const response = await fetch("/api/demo/session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action,
        ...(nextMessage ? { message: nextMessage } : {}),
        ...(options?.idempotencyKey
          ? { idempotencyKey: options.idempotencyKey }
          : {}),
      }),
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to update Clover demo");
    }

    setSession(data as DemoSessionResponse);
  }

  async function tryRecoverDeliveredSend(
    optimisticMessage: OptimisticViewerMessage
  ) {
    if (!conversationId) {
      return false;
    }

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const refreshedMessages = await loadMessages(conversationId, {
        suppressError: true,
      });
      const persistedMessages =
        (refreshedMessages || messages) as ConversationMessage[];

      if (
        didDemoSendPersist({
          messageText: optimisticMessage.text,
          submittedAt: optimisticMessage.submittedAt,
          messages: persistedMessages as any,
        })
      ) {
        setOptimisticViewerMessages((current) =>
          current.filter((item) => item.clientId !== optimisticMessage.clientId)
        );
        await loadSession(false);
        setError(null);
        return true;
      }

      if (attempt < 2) {
        await sleep(250);
      }
    }

    return false;
  }

  async function handleStart() {
    setSubmitting(true);
    try {
      setError(null);
      await mutateSession("start");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start demo");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset() {
    setResetting(true);
    try {
      setError(null);
      setOptimisticViewerMessages([]);
      await mutateSession("reset");
      setMessages([]);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset demo");
    } finally {
      setResetting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextMessage = message.trim();
    let optimisticMessage: OptimisticViewerMessage | null = null;

    if (!nextMessage || submitting) {
      return;
    }

    setSubmitting(true);
    try {
      setError(null);
      optimisticMessage = {
        clientId: `demo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        text: nextMessage,
        submittedAt: new Date().toISOString(),
      };
      setOptimisticViewerMessages((current) => [...current, optimisticMessage!]);
      setMessage("");
      await mutateSession("message", nextMessage, {
        idempotencyKey: optimisticMessage.clientId,
      });
      if (conversationId) {
        await loadMessages(conversationId);
      }
    } catch (err) {
      if (optimisticMessage && (await tryRecoverDeliveredSend(optimisticMessage))) {
        return;
      }

      setOptimisticViewerMessages((current) =>
        current.filter((item) =>
          optimisticMessage ? item.clientId !== optimisticMessage.clientId : item.text !== nextMessage
        )
      );
      setError(err instanceof Error ? err.message : "Failed to send demo message");
      setMessage(nextMessage);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-3xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            <Sparkles className="h-3.5 w-3.5" />
            Clover Review Demo
          </div>
          <h1 className="heading-1">Review conversational ordering in-web</h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            This Demo tab is the Clover reviewer path. It reuses Settro&apos;s live
            conversation, cart, and payment logic without requiring Instagram or
            Facebook setup.
          </p>
          <p className={cn("mt-3 text-sm font-medium", menuSyncStatus.tone)}>
            {menuSyncStatus.label}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleStart}
            disabled={submitting || Boolean(conversationId)}
            className="btn btn-secondary"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Start Demo"
            )}
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting || loading}
            className="btn btn-primary"
          >
            {resetting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <RefreshCcw className="h-4 w-4" />
                Reset Demo
              </>
            )}
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-2xl border border-error/20 bg-error/10 px-4 py-3 text-sm text-error">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="overflow-hidden rounded-3xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-text-muted">
                Active Demo
              </p>
              <p className="mt-1 text-sm font-medium text-text-primary">
                {session?.restaurantName || "Restaurant"}
              </p>
            </div>

            {session?.conversation ? (
              <span
                className={cn(
                  "badge",
                  getConversationStateBadgeClass(session.conversation.state)
                )}
              >
                {getConversationStateLabel(session.conversation.state)}
              </span>
            ) : null}
          </div>

          <div className="flex min-h-[28rem] flex-col">
            <div className="flex-1 space-y-4 bg-background/50 px-5 py-5">
              {!conversationId ? (
                <div className="flex h-full min-h-[18rem] items-center justify-center text-center">
                  <div className="max-w-md space-y-3">
                    <p className="text-lg font-display font-semibold text-text-primary">
                      No demo conversation yet
                    </p>
                    <p className="text-sm leading-6 text-text-secondary">
                      Start the Clover demo by sending a greeting like "Hi"
                    </p>
                  </div>
                </div>
              ) : renderableMessages.length === 0 ? (
                <div className="flex h-full min-h-[18rem] items-center justify-center text-center text-sm text-text-muted">
                  Waiting for the first demo message.
                </div>
              ) : (
                renderableMessages.map((entry) => {
                  return (
                    <div
                      key={entry.id}
                      className={cn(
                        "flex",
                        entry.side === "viewer" ? "justify-end" : "justify-start"
                      )}
                    >
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6",
                          entry.side === "viewer"
                            ? "rounded-br-md bg-primary/15 text-text-primary"
                            : "rounded-bl-md bg-surface-2 text-text-primary",
                          entry.pending ? "opacity-75" : ""
                        )}
                      >
                        <div className="whitespace-pre-wrap break-words">
                          {renderMessageText(entry.text)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="border-t border-border bg-surface px-5 py-4"
            >
              <div className="flex gap-3">
                <input
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Type a Clover review order..."
                  className="input flex-1"
                  disabled={!conversationId || submitting}
                />
                <button
                  type="submit"
                  disabled={!conversationId || submitting || !message.trim()}
                  className="btn btn-primary"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-3xl border border-border bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-text-muted">
              Reviewer Notes
            </p>
            <ul className="mt-3 space-y-3 text-sm leading-6 text-text-secondary">
              <li>Use this page instead of Instagram or Facebook setup.</li>
              <li>Type a pickup order, confirm the cart, then open the payment link.</li>
              <li>The payment link opens the existing Clover-hosted checkout flow.</li>
            </ul>
          </div>

          <div className="rounded-3xl border border-border bg-surface p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-text-muted">
              Payment Link
            </p>
            {latestPaymentLink ? (
              <a
                href={latestPaymentLink}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
              >
                Open Clover checkout
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <p className="mt-3 text-sm leading-6 text-text-secondary">
                Payment links appear here automatically once the conversation reaches checkout.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
