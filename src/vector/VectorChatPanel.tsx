/**
 * Vector Studio — agent chat panel (left side).
 *
 * Talks to the local Grove model (window.grove.ai). Each request carries the
 * current page as SVG plus the selection, so the agent "sees" the canvas.
 * When the assistant answers with ```svg blocks, the user can apply them:
 * add the shapes to the page, or replace the page entirely.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CirclePlus, Replace, Send, Sparkles, Square, X } from 'lucide-react';
import { cn } from '@grove/ui';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  error?: string;
}

interface VectorChatPanelProps {
  /** Fresh canvas context, rebuilt at send time. */
  getContext: () => string;
  /** Apply a ```svg block. Returns an error message, or null on success. */
  onApplySvg: (code: string, mode: 'add' | 'replace') => string | null;
  /** Execute structured AI tools directly on the live canvas. */
  onExecuteAiTool?: (toolName: string, params: any) => { success: boolean; message: string };
  onClose: () => void;
}

/** Split assistant text into prose and ```svg code blocks, in order. */
function splitBlocks(content: string): Array<{ type: 'text' | 'svg'; value: string }> {
  const parts: Array<{ type: 'text' | 'svg'; value: string }> = [];
  const re = /```(?:svg|xml|html)?\n([\s\S]*?)```/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    if (match.index > last) parts.push({ type: 'text', value: content.slice(last, match.index) });
    const code = match[1].trim();
    parts.push({ type: code.includes('<') ? 'svg' : 'text', value: code });
    last = match.index + match[0].length;
  }
  if (last < content.length) parts.push({ type: 'text', value: content.slice(last) });
  return parts.filter((p) => p.value.trim());
}

function SvgBlock({
  code,
  onApply,
}: {
  code: string;
  onApply: (code: string, mode: 'add' | 'replace') => string | null;
}) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const isDocument = code.trimStart().startsWith('<svg');
  const apply = (mode: 'add' | 'replace') => {
    const error = onApply(code, mode);
    setFeedback(error ?? (mode === 'add' ? 'Appliqué ✓' : 'Page remplacée ✓'));
  };
  return (
    <div className="overflow-hidden rounded-md border border-border bg-background/60">
      <pre className="max-h-36 overflow-auto px-2 py-1.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
        {code}
      </pre>
      <div className="flex items-center gap-1 border-t border-border px-1.5 py-1">
        <button
          onClick={() => apply('add')}
          title="Remplace les éléments au même id, ajoute les autres"
          className="flex h-6 items-center gap-1 rounded px-1.5 text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <CirclePlus size={11} />
          Appliquer
        </button>
        {isDocument && (
          <button
            onClick={() => apply('replace')}
            className="flex h-6 items-center gap-1 rounded px-1.5 text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Replace size={11} />
            Remplacer la page
          </button>
        )}
        {feedback && (
          <span
            className={cn(
              'ml-auto truncate text-[10px]',
              feedback.endsWith('✓') ? 'text-emerald-400' : 'text-red-400'
            )}
          >
            {feedback}
          </span>
        )}
      </div>
    </div>
  );
}

export function VectorChatPanel({
  getContext,
  onApplySvg,
  onExecuteAiTool,
  onClose,
}: VectorChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const reqIdRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleQuickTemplate = useCallback(
    (template: 'card' | 'button' | 'stat' | 'navbar' | 'input' | 'badge', label: string) => {
      if (onExecuteAiTool) {
        const res = onExecuteAiTool('generate_component', { template });
        setMessages((prev) => [
          ...prev,
          { role: 'user', content: `Générer un composant ${label}` },
          { role: 'assistant', content: res.message },
        ]);
      }
    },
    [onExecuteAiTool]
  );

  const runLocalTool = useCallback(
    (toolName: string, label: string) => {
      if (!onExecuteAiTool) return;
      const res = onExecuteAiTool(toolName, {});
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: label },
        { role: 'assistant', content: res.message },
      ]);
    },
    [onExecuteAiTool]
  );

  // Append streamed chunks to the trailing assistant message.
  useEffect(() => {
    const ai = window.grove?.ai;
    if (!ai) return;
    const onChunk = (data: { id: string; text: string; done: boolean; error?: string }) => {
      if (data.id !== reqIdRef.current) return;
      setMessages((prev) => {
        const index = prev.length - 1;
        const last = prev[index];
        if (!last || last.role !== 'assistant' || !last.streaming) return prev;
        if (data.done) {
          return prev.map((m, i) =>
            i === index ? { ...m, streaming: false, error: data.error } : m
          );
        }
        return prev.map((m, i) => (i === index ? { ...m, content: m.content + data.text } : m));
      });
    };
    ai.onChunk(onChunk);
    return () => ai.offChunk(onChunk);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  // Cancel any in-flight request when the panel unmounts.
  useEffect(
    () => () => {
      if (reqIdRef.current) window.grove?.ai?.cancel(reqIdRef.current);
    },
    []
  );

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');

    // Handle slash command for local generator
    if (text.startsWith('/') && onExecuteAiTool) {
      const parts = text.slice(1).split(' ');
      const cmd = parts[0].toLowerCase();
      const title = parts.slice(1).join(' ') || undefined;
      const validTemplates = ['card', 'button', 'stat', 'navbar', 'input', 'badge'] as const;
      const localTools: Record<string, string> = {
        audit: 'lint',
        lint: 'lint',
        fix: 'lint_fix',
        analyse: 'analyze_design',
        analyze: 'analyze_design',
        colors: 'analyze_colors',
        typography: 'analyze_typography',
        spacing: 'analyze_spacing',
        clusters: 'analyze_clusters',
        overlaps: 'analyze_overlaps',
        tokens: 'export_design_tokens',
        jsx: 'get_jsx',
        tree: 'get_page_tree',
      };
      if (localTools[cmd]) {
        const res = onExecuteAiTool(localTools[cmd], {});
        setMessages((prev) => [
          ...prev,
          { role: 'user', content: text },
          { role: 'assistant', content: res.message },
        ]);
        return;
      }
      if (validTemplates.includes(cmd as any)) {
        const res = onExecuteAiTool('generate_component', { template: cmd, title });
        setMessages((prev) => [
          ...prev,
          { role: 'user', content: text },
          { role: 'assistant', content: res.message },
        ]);
        return;
      }
    }

    const userMessage: ChatMessage = { role: 'user', content: text };
    const history = [...messages, userMessage]
      .filter((m) => !m.error && (m.content || m.role === 'user'))
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [
      ...prev,
      userMessage,
      { role: 'assistant', content: '', streaming: true },
    ]);

    if (!window.grove?.ai) {
      setMessages((prev) =>
        prev.map((m, i) =>
          i === prev.length - 1
            ? {
                ...m,
                streaming: false,
                error: "L'assistant IA n'est disponible que dans l'application Grove.",
              }
            : m
        )
      );
      return;
    }

    const reqId = `vector-chat-${Date.now()}`;
    reqIdRef.current = reqId;
    setBusy(true);
    const result = await window.grove.ai
      .chat(reqId, 'code', history, { context: getContext() })
      .catch((err: unknown) => ({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }));
    reqIdRef.current = null;
    setBusy(false);
    setMessages((prev) =>
      prev.map((m, i) =>
        i === prev.length - 1 && m.role === 'assistant' && m.streaming
          ? {
              ...m,
              streaming: false,
              error: result.ok
                ? undefined
                : (result as { error?: string }).error || 'Erreur du modèle',
            }
          : m
      )
    );
  }, [input, busy, messages, getContext, onExecuteAiTool]);

  const cancel = useCallback(() => {
    if (reqIdRef.current) window.grove?.ai?.cancel(reqIdRef.current);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-10 flex-shrink-0 items-center gap-1.5 border-b border-border px-3">
        <Sparkles size={13} className="text-primary-text" />
        <span className="flex-1 text-[11px] font-medium">Assistant</span>
        <button
          onClick={onClose}
          title="Fermer"
          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X size={13} />
        </button>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {messages.length === 0 && (
          <div className="py-2 flex flex-col gap-3">
            <div className="text-[11px] leading-relaxed text-muted-foreground">
              L'assistant voit la page et manipule le canvas. Demandez-lui d'analyser, de dessiner ou générez des composants :
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => handleQuickTemplate('card', 'Carte Bento')}
                className="rounded border border-border bg-background px-2 py-1 text-[10px] text-foreground hover:bg-accent transition-colors"
              >
                + Carte Bento
              </button>
              <button
                onClick={() => handleQuickTemplate('button', 'Bouton Action')}
                className="rounded border border-border bg-background px-2 py-1 text-[10px] text-foreground hover:bg-accent transition-colors"
              >
                + Bouton
              </button>
              <button
                onClick={() => handleQuickTemplate('stat', 'Bloc Statistique')}
                className="rounded border border-border bg-background px-2 py-1 text-[10px] text-foreground hover:bg-accent transition-colors"
              >
                + Statistique
              </button>
              <button
                onClick={() => runLocalTool('lint', 'Auditer le design')}
                className="rounded border border-border bg-background px-2 py-1 text-[10px] text-foreground hover:bg-accent transition-colors"
              >
                Auditer
              </button>
              <button
                onClick={() => handleQuickTemplate('navbar', 'Barre Navigation')}
                className="rounded border border-border bg-background px-2 py-1 text-[10px] text-foreground hover:bg-accent transition-colors"
              >
                + Navbar
              </button>
              <button
                onClick={() => handleQuickTemplate('badge', 'Badge')}
                className="rounded border border-border bg-background px-2 py-1 text-[10px] text-foreground hover:bg-accent transition-colors"
              >
                + Badge
              </button>
              <button
                onClick={() => handleQuickTemplate('input', 'Champ Saisie')}
                className="rounded border border-border bg-background px-2 py-1 text-[10px] text-foreground hover:bg-accent transition-colors"
              >
                + Champ
              </button>
            </div>
          </div>
        )}
        <div className="flex flex-col gap-2">
          {messages.map((msg, index) => (
            <div
              key={index}
              className={cn(
                'max-w-[95%] rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed',
                msg.role === 'user'
                  ? 'self-end bg-primary/15 text-foreground'
                  : 'self-start bg-card text-foreground'
              )}
            >
              {msg.role === 'assistant' ? (
                <div className="flex flex-col gap-1.5">
                  {splitBlocks(msg.content).map((part, i) =>
                    part.type === 'svg' ? (
                      <SvgBlock key={i} code={part.value} onApply={onApplySvg} />
                    ) : (
                      <div key={i} className="whitespace-pre-wrap">
                        {part.value.trim()}
                      </div>
                    )
                  )}
                  {msg.streaming && !msg.content && (
                    <span className="animate-pulse text-muted-foreground">…</span>
                  )}
                  {msg.error && <div className="text-[10px] text-red-400">{msg.error}</div>}
                </div>
              ) : (
                <div className="whitespace-pre-wrap">{msg.content}</div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex-shrink-0 border-t border-border p-2">
        <div className="flex items-end gap-1.5">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
              e.stopPropagation();
            }}
            rows={2}
            placeholder="Décrivez ce que l'agent doit dessiner ou analyser…"
            className="min-h-0 w-full resize-none rounded-md border border-border bg-background px-2 py-1.5 text-[11px] text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary"
          />
          {busy ? (
            <button
              onClick={cancel}
              title="Arrêter"
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground"
            >
              <Square size={12} />
            </button>
          ) : (
            <button
              onClick={send}
              disabled={!input.trim()}
              title="Envoyer"
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-30"
            >
              <Send size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
