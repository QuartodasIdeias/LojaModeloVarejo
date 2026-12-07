import React, { useEffect, useRef, useState } from 'react';
import { Instagram, MessageCircle, Send, Sparkles, X, ExternalLink } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

export function UnifiedChatWidget({ crossToken }) {
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState(null);
  const [messages, setMessages] = useState([]);
  const [igRefLink, setIgRefLink] = useState('');
  const [linkedFromSocial, setLinkedFromSocial] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    const query = crossToken ? `?c=${encodeURIComponent(crossToken)}` : '';
    apiRequest(`/api/chat/session${query}`)
      .then((res) => {
        setContact(res.contact);
        setMessages(res.messages || []);
        setIgRefLink(res.igRefLink || '');
        setLinkedFromSocial(Boolean(res.linkedFromSocial));
        if (res.linkedFromSocial) {
          setOpen(true);
        }
      })
      .catch(() => {});
  }, [crossToken]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages]);

  async function handleSend(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput('');
    setSending(true);
    try {
      const res = await apiRequest('/api/chat/send', {
        method: 'POST',
        body: JSON.stringify({ message: text })
      });
      setMessages((prev) => [
        ...prev,
        ...(res.userMsg ? [res.userMsg] : []),
        ...(res.botMsg ? [res.botMsg] : [])
      ]);
      if (res.contact) setContact(res.contact);
    } catch {
      // ignora erro transitório
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 rounded-full bg-zinc-900 px-5 py-3.5 text-sm font-bold text-white shadow-xl hover:bg-zinc-800 transition"
        >
          <Sparkles className="h-4 w-4 text-amber-400" />
          <span>Falar com a Maria (IA)</span>
        </button>
      )}

      {open && (
        <div className="fixed bottom-4 right-4 z-50 flex h-[540px] max-h-[85vh] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl">
          {/* Header */}
          <div className="bg-zinc-900 px-4 py-3.5 text-white flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold">
                <Sparkles className="h-4 w-4 text-amber-400" />
                Maria · Atendimento Unificado
              </div>
              <div className="text-[11px] text-zinc-300 mt-0.5">
                Código: <span className="font-mono font-bold text-amber-300">{contact?.contact_code || '...'}</span>
                {contact?.ig_username ? ` · IG @${contact.ig_username}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full p-1 text-zinc-300 hover:bg-zinc-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Banner vínculo Instagram */}
          {linkedFromSocial && (
            <div className="bg-pink-50 border-b border-pink-200 px-3 py-2 text-[11px] font-semibold text-pink-900 flex items-center gap-1.5">
              <Instagram className="h-3.5 w-3.5 shrink-0" />
              Conversa vinculada automaticamente ao seu Instagram!
            </div>
          )}

          {/* Mensagens */}
          <div className="flex-1 overflow-y-auto bg-zinc-50 p-3.5 space-y-2.5">
            {messages.map((m) => {
              const isUser = m.direction === 'in';
              const isSystem = m.direction === 'system';
              if (isSystem) {
                return (
                  <div key={m.id} className="text-center text-[11px] text-zinc-500 py-1">
                    {m.body}
                  </div>
                );
              }
              return (
                <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold text-zinc-400">
                    <span>{m.sender_name || (isUser ? 'Você' : 'Maria')}</span>
                    <span className="rounded bg-zinc-200 px-1 py-0.2 text-[9px] uppercase text-zinc-600">
                      {m.channel}
                    </span>
                  </div>
                  <div
                    className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                      isUser
                        ? 'bg-zinc-900 text-white rounded-br-xs'
                        : 'bg-white border border-zinc-200 text-zinc-800 rounded-bl-xs'
                    }`}
                  >
                    {m.body}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {/* Ação cross-canal */}
          {igRefLink && (
            <div className="border-t border-zinc-200 bg-zinc-50 px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-500">Quer testar no Direct?</span>
              <a
                href={igRefLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-pink-600 to-purple-600 px-3 py-1 text-[11px] font-bold text-white hover:opacity-90"
              >
                <Instagram className="h-3 w-3" />
                Continuar no Instagram
                <ExternalLink className="h-2.5 w-2.5" />
              </a>
            </div>
          )}

          {/* Input */}
          <form onSubmit={handleSend} className="border-t border-zinc-200 bg-white p-2.5 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre produtos ou pedidos..."
              className="flex-1 rounded-full border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-xs focus:border-zinc-900 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
