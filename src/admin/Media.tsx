// Media library (R2 in production, /public/uploads in dev): upload PDFs & images, copy links, delete.
import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from './api';
import { Btn, Ico, IconBtn, useLockScroll } from './ui';

type M = { key: string; url: string; size: number };
const isImg = (k: string) => /\.(png|jpe?g|webp|gif|svg)$/i.test(k);
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);

function useMedia() {
  const [files, setFiles] = useState<M[] | null>(null);
  const reload = () => api.media().then((r) => setFiles(r.files.reverse())).catch(() => setFiles([]));
  useEffect(() => { reload(); }, []);
  return { files, reload };
}

function Uploader({ onDone }: { onDone: (m: { url: string }) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const go = async (list: FileList | null) => {
    if (!list) return;
    for (const f of [...list]) {
      if (f.size > 15 * 1048576) { alert(`${f.name}: max 15 MB`); continue; }
      setBusy((b) => b + 1);
      try { onDone(await api.upload(f)); } catch (e: any) { alert(`${f.name}: ${e.message}`); } finally { setBusy((b) => b - 1); }
    }
  };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); go(e.dataTransfer?.files ?? null); }}
      onClick={() => input.current?.click()}
      class={`grid cursor-pointer place-items-center rounded-xl border-2 border-dashed p-8 text-center transition ${over ? 'border-primary bg-primary-soft' : 'border-hairline bg-sunk hover:border-primary'}`}>
      <input ref={input} type="file" multiple accept="application/pdf,image/*" class="hidden" onChange={(e) => go((e.target as HTMLInputElement).files)} />
      <span class="text-3xl">{busy ? '⏳' : '📤'}</span>
      <p class="mt-1 font-semibold text-ink">{busy ? `Uploading ${busy} file(s)…` : 'Drop PDFs / images here or click to upload'}</p>
      <p class="text-xs text-mute">PDF, PNG, JPG, WEBP · max 15 MB · stored on Cloudflare R2 (free egress)</p>
    </div>
  );
}

export function MediaLibrary() {
  const { files, reload } = useMedia();
  const [copied, setCopied] = useState('');
  return (
    <div class="space-y-4">
      <h1 class="text-2xl tracking-[-.04em]">🖼️ Media & documents</h1>
      <Uploader onDone={() => reload()} />
      {!files ? <div class="skeleton h-40 rounded-xl" /> : (
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {files.map((f) => (
            <div class="card group overflow-hidden" key={f.key}>
              <div class="grid aspect-[4/3] place-items-center bg-sunk">
                {isImg(f.key) ? <img src={f.url} alt="" loading="lazy" class="h-full w-full object-cover" /> : <span class="text-4xl">📄</span>}
              </div>
              <div class="p-2">
                <p class="truncate text-xs text-ink" title={f.key}>{f.key.split('/').pop()}</p>
                <div class="flex items-center justify-between">
                  <span class="font-mono text-[10px] text-mute">{kb(f.size)}</span>
                  <span class="flex">
                    <IconBtn n={copied === f.key ? 'check' : 'copy'} title="Copy link" onClick={() => { navigator.clipboard.writeText(f.url); setCopied(f.key); setTimeout(() => setCopied(''), 1200); }} />
                    <a href={f.url} target="_blank" class="grid h-8 w-8 place-items-center rounded-md text-mute hover:bg-sunk"><Ico n="external-link" /></a>
                    <IconBtn n="trash" title="Delete" danger onClick={() => confirm('Delete this file? Links to it will break.') && api.deleteMedia(f.key).then(reload)} />
                  </span>
                </div>
              </div>
            </div>
          ))}
          {files.length === 0 && <p class="col-span-full p-6 text-center text-sm text-mute">No files yet.</p>}
        </div>
      )}
    </div>
  );
}

export function MediaPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const { files, reload } = useMedia();
  useLockScroll(true);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div class="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3 backdrop-blur-sm sm:p-4" onClick={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-label="Choose a file">
      <div class="card flex max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl flex-col overflow-hidden shadow-soft">
        <div class="flex items-center justify-between border-b border-hairline px-4 py-3">
          <b class="text-ink">Choose a file</b><IconBtn n="x" title="Close" onClick={onClose} />
        </div>
        <div class="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-4">
          <Uploader onDone={(m) => { reload(); onPick(m.url); }} />
          <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {files?.map((f) => (
              <button type="button" class="card lift overflow-hidden text-left" onClick={() => onPick(f.url)} key={f.key}>
                <div class="grid aspect-square place-items-center bg-sunk">{isImg(f.key) ? <img src={f.url} alt="" loading="lazy" class="h-full w-full object-cover" /> : <span class="text-3xl">📄</span>}</div>
                <p class="truncate p-1.5 text-[10px] text-ink">{f.key.split('/').pop()}</p>
              </button>
            ))}
          </div>
        </div>
        <div class="border-t border-hairline p-3 text-right"><Btn onClick={onClose}>Cancel</Btn></div>
      </div>
    </div>
  );
}
