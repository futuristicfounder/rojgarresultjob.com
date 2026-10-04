import type { ComponentChildren, JSX } from 'preact';
import { icon } from '../lib/icons';

export const Ico = ({ n, class: c = '' }: { n: string; class?: string }) => (
  <span class={`icon ${c}`} dangerouslySetInnerHTML={{ __html: icon(n) }} />
);

export const inputCls =
  'w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-sm text-ink outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 placeholder:text-mute/70';

export function Field({ label, hint, children, class: c = '' }: { label: string; hint?: string; children: ComponentChildren; class?: string }) {
  return (
    <label class={`block ${c}`}>
      <span class="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-ink">{label}</span>
      {children}
      {hint && <span class="mt-1 block text-[11px] leading-4 text-mute">💡 {hint}</span>}
    </label>
  );
}

type InputProps = Omit<JSX.HTMLAttributes<HTMLInputElement>, 'onInput' | 'value'> & { value: string; onValue: (v: string) => void };
export const Input = ({ value, onValue, class: c = '', ...rest }: InputProps) => (
  <input {...(rest as any)} class={`${inputCls} h-10 ${c}`} value={value} onInput={(e) => onValue((e.target as HTMLInputElement).value)} />
);

type AreaProps = Omit<JSX.HTMLAttributes<HTMLTextAreaElement>, 'onInput' | 'value'> & { value: string; onValue: (v: string) => void; rows?: number };
export const Area = ({ value, onValue, class: c = '', rows = 3, ...rest }: AreaProps) => (
  <textarea {...(rest as any)} rows={rows} class={`${inputCls} leading-6 ${c}`} value={value} onInput={(e) => onValue((e.target as HTMLTextAreaElement).value)} />
);

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} class="flex items-center gap-2 text-sm text-ink" aria-pressed={on}>
      <span class={`relative h-6 w-11 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-hairline'}`}>
        <span class={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
      </span>
      {label}
    </button>
  );
}

export const Btn = ({ kind = 'ghost', class: c = '', ...p }: JSX.HTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; type?: string }) => (
  <button
    type="button"
    {...(p as any)}
    class={`${kind === 'primary' ? 'btn-primary' : kind === 'danger' ? 'btn border border-danger/30 bg-danger/10 text-danger hover:bg-danger hover:text-white' : 'btn-ghost'} !h-9 !px-3 ${c}`}
  />
);

export const IconBtn = ({ n, title, onClick, danger }: { n: string; title: string; onClick: () => void; danger?: boolean }) => (
  <button type="button" title={title} aria-label={title} onClick={onClick}
    class={`grid h-8 w-8 place-items-center rounded-md text-mute transition hover:bg-sunk ${danger ? 'hover:text-danger' : 'hover:text-primary'}`}>
    <Ico n={n} />
  </button>
);

export const Card = ({ title, children, actions, class: c = '' }: { title?: ComponentChildren; children: ComponentChildren; actions?: ComponentChildren; class?: string }) => (
  <section class={`card overflow-hidden ${c}`}>
    {title && (
      <header class="flex items-center justify-between gap-2 border-b border-hairline bg-sunk/60 px-4 py-2.5">
        <h3 class="text-sm font-semibold text-ink">{title}</h3>
        <div class="flex items-center gap-1">{actions}</div>
      </header>
    )}
    <div class="p-4">{children}</div>
  </section>
);

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 90);

export const today = () => new Date().toISOString().slice(0, 10);
