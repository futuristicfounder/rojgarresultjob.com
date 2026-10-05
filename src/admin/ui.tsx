import type { ButtonHTMLAttributes, ComponentChildren, InputHTMLAttributes, TextareaHTMLAttributes } from 'preact';
import { useEffect } from 'preact/hooks';
import { icon } from '../lib/icons';

/** Stops the page behind an open window / phone menu from scrolling (several can be open at once). */
let locks = 0;
export function useLockScroll(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const el = document.documentElement;
    if (locks++ === 0) { el.style.setProperty('--sbw', `${innerWidth - el.clientWidth}px`); el.classList.add('scroll-lock'); }
    return () => { if (--locks === 0) el.classList.remove('scroll-lock'); };
  }, [on]);
}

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

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onInput' | 'value'> & { value: string; onValue: (v: string) => void };
export const Input = ({ value, onValue, class: c = '', ...rest }: InputProps) => (
  <input {...(rest as any)} class={`${inputCls} h-10 ${c}`} value={value} onInput={(e) => onValue((e.target as HTMLInputElement).value)} />
);

type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onInput' | 'value'> & { value: string; onValue: (v: string) => void; rows?: number };
export const Area = ({ value, onValue, class: c = '', rows = 3, ...rest }: AreaProps) => (
  <textarea {...(rest as any)} rows={rows} class={`${inputCls} leading-6 ${c}`} value={value} onInput={(e) => onValue((e.target as HTMLTextAreaElement).value)} />
);

export function Toggle({ on, onChange, label, disabled, title }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; title?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} disabled={disabled} title={title} aria-label={label ? undefined : title} class="flex items-center gap-2 text-sm text-ink disabled:cursor-wait disabled:opacity-60" aria-pressed={on}>
      <span aria-hidden="true" style={{ position: 'relative', display: 'inline-block', flex: 'none', width: '44px', height: '24px', borderRadius: '999px', overflow: 'hidden', transition: 'background .2s', background: on ? '#16a34a' : '#9ca3af' }}>
        <span style={{ position: 'absolute', top: '2px', left: on ? '22px' : '2px', width: '20px', height: '20px', borderRadius: '999px', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.3)', transition: 'left .2s' }} />
      </span>
      {label}
    </button>
  );
}

export const Btn = ({ kind = 'ghost', class: c = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'ghost' | 'danger' }) => (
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

// India date (IST): a form with last date 5 Oct counts as expired from 00:00 IST on 6 Oct
export const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
