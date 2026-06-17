import { useEffect, useRef, useState, type FormEvent } from 'react';

interface Msg {
  id: string;
  sender: 'org' | 'customer';
  body: string;
  createdAt: string;
}

export default function Chat({ threadId }: { threadId: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  async function load() {
    try {
      const r = await fetch(`/api/messages/list?threadId=${encodeURIComponent(threadId)}`);
      if (r.ok) setMessages((await r.json()).messages ?? []);
    } catch { /* keep last state */ }
  }

  useEffect(() => {
    load();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const i = setInterval(load, reduce ? 10000 : 5000);
    return () => clearInterval(i);
  }, [threadId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const r = await fetch('/api/messages/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threadId, body }),
      });
      if (r.ok) {
        setText('');
        await load();
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col h-[70vh] border border-rule rounded-xl overflow-hidden bg-cream">
      <div className="flex-1 overflow-y-auto p-5 space-y-3">
        {messages.length === 0 && (
          <p className="font-body text-sm text-muted text-center py-10">No messages yet. Say hello 👋</p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.sender === 'org' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[78%] rounded-2xl px-4 py-2.5 font-body text-sm ${
                m.sender === 'org'
                  ? 'bg-ink text-cream rounded-tr-sm'
                  : 'bg-rule/50 text-ink rounded-tl-sm'
              }`}
            >
              {m.body}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form onSubmit={send} className="border-t border-rule p-3 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a message…"
          className="flex-1 border border-rule rounded-full px-4 py-2.5 bg-cream font-body text-sm focus:outline-none focus:border-terracotta"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="bg-terracotta text-cream font-body text-sm px-5 py-2.5 rounded-full disabled:opacity-50"
        >
          {sending ? '…' : 'Send'}
        </button>
      </form>
    </div>
  );
}
