import { useEffect, useState } from 'preact/hooks';
import { api, DEV } from './api';
import { Card, IconBtn } from './ui';

export function Messages() {
  const [list, setList] = useState<any[] | null>(null);
  const load = () => api.messages().then((r) => setList(r.messages)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  return (
    <div class="space-y-4">
      <h1 class="text-2xl tracking-[-.04em]">✉️ Contact messages</h1>
      {DEV && <p class="rounded-lg bg-accent/40 p-3 text-sm">Messages are stored on Cloudflare R2 — they appear here on the live site.</p>}
      {!list ? <div class="skeleton h-32 rounded-xl" /> : list.length === 0 ? <p class="card p-8 text-center text-mute">No messages yet.</p> : list.map((m) => (
        <Card key={m.key} title={<>{m.subject} — <span class="font-normal text-mute">{m.name}</span></>}
          actions={<IconBtn n="trash" title="Delete" danger onClick={() => confirm('Delete message?') && api.deleteMessage(m.key).then(load)} />}>
          <p class="whitespace-pre-wrap text-sm text-ink">{m.message}</p>
          <p class="mt-2 font-mono text-[11px] text-mute">
            <a class="text-primary underline" href={`mailto:${m.email}?subject=Re: ${encodeURIComponent(m.subject || '')}`}>{m.email}</a> · {new Date(m.at).toLocaleString()}
          </p>
        </Card>
      ))}
    </div>
  );
}
