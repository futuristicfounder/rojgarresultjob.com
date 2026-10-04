// Edits a list of content blocks (tables, lists, steps, links, text, notice) — the "boxes" of a page.
import type { Block, Link } from '../lib/templates';
import { EXTRA_BLOCKS } from '../lib/templates';
import { Area, IconBtn, Input, inputCls, Ico } from './ui';

const TYPE_LABEL: Record<Block['type'], string> = {
  table: '📋 Table', text: '📝 Text', list: '• List', steps: '① Steps', links: '🔗 Buttons / Links', notice: '📌 Notice box',
};

export function BlockEditor({ blocks, onChange, onPickMedia }: { blocks: Block[]; onChange: (b: Block[]) => void; onPickMedia: (cb: (url: string) => void) => void }) {
  const set = (i: number, b: Block) => onChange(blocks.map((x, j) => (j === i ? b : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= blocks.length) return;
    const n = [...blocks];
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };
  return (
    <div class="space-y-4">
      {blocks.map((b, i) => (
        <section key={i} class="card overflow-hidden border-l-4 !border-l-primary/60">
          <header class="flex items-center gap-2 border-b border-hairline bg-sunk/60 px-3 py-2">
            <span class="chip bg-primary-soft text-primary-deep">{TYPE_LABEL[b.type]}</span>
            <input class={`${inputCls} h-8 flex-1 !py-1 font-semibold`} value={b.title} placeholder="Box heading (e.g. Important Dates)"
              onInput={(e) => set(i, { ...b, title: (e.target as HTMLInputElement).value })} />
            <IconBtn n="arrow-up" title="Move up" onClick={() => move(i, -1)} />
            <IconBtn n="chevron-down" title="Move down" onClick={() => move(i, 1)} />
            <IconBtn n="copy" title="Duplicate box" onClick={() => onChange([...blocks.slice(0, i + 1), structuredClone(b), ...blocks.slice(i + 1)])} />
            <IconBtn n="trash" title="Delete box" danger onClick={() => confirm('Delete this box?') && onChange(blocks.filter((_, j) => j !== i))} />
          </header>
          <div class="p-3">
            {'hint' in b && b.hint && <p class="mb-2 rounded-md bg-accent/40 px-2.5 py-1.5 text-[12px] text-ink">✍️ {b.hint}</p>}
            {b.type === 'table' && <TableEd b={b} onChange={(nb) => set(i, nb)} />}
            {(b.type === 'text' || b.type === 'notice') && (
              <Area rows={b.type === 'notice' ? 3 : 5} value={b.body} onValue={(v) => set(i, { ...b, body: v })} placeholder={b.hint || 'Write here…'} />
            )}
            {(b.type === 'list' || b.type === 'steps') && <ListEd b={b} onChange={(nb) => set(i, nb)} />}
            {b.type === 'links' && <LinksEd b={b} onChange={(nb) => set(i, nb)} onPickMedia={onPickMedia} />}
          </div>
        </section>
      ))}
      <div class="card border-dashed p-3">
        <p class="mb-2 text-xs font-semibold text-mute">➕ Add a new box</p>
        <div class="flex flex-wrap gap-2">
          {EXTRA_BLOCKS.map((x) => (
            <button type="button" class="btn-ghost !h-8 !px-3 text-xs" onClick={() => onChange([...blocks, x.make()])}>{x.label}</button>
          ))}
        </div>
      </div>
      <p class="text-[11px] text-mute">
        Formatting: <code>**bold**</code> · <code>==highlight==</code> · <code>!!red text!!</code> · <code>[link text](https://…)</code> · new line = line break.
        Table: start a cell with <code>#</code> to make that row a header row. Empty rows/boxes are hidden automatically.
      </p>
    </div>
  );
}

function TableEd({ b, onChange }: { b: Extract<Block, { type: 'table' }>; onChange: (b: Block) => void }) {
  const cols = Math.max(2, ...b.rows.map((r) => r.length));
  const setCell = (r: number, c: number, v: string) =>
    onChange({ ...b, rows: b.rows.map((row, i) => (i === r ? Array.from({ length: cols }, (_, j) => (j === c ? v : row[j] ?? '')) : row)) });
  const hintFor = (r: number) => b.hints?.[r] || (r > 0 ? b.hints?.[b.hints.length - 1] : '') || '';
  return (
    <div class="space-y-1.5">
      <div class="overflow-x-auto">
        <table class="w-full border-separate border-spacing-1">
          <tbody>
            {b.rows.map((row, r) => (
              <tr key={r}>
                {Array.from({ length: cols }, (_, c) => (
                  <td class="min-w-[120px]">
                    <input class={`${inputCls} h-9 !py-1 ${row[0]?.startsWith('#') ? 'bg-primary-soft font-semibold' : c === 0 && cols === 2 ? 'bg-sunk font-medium' : ''}`}
                      value={row[c] ?? ''} placeholder={c === cols - 1 ? hintFor(r) : c === 0 ? 'Label' : ''}
                      onInput={(e) => setCell(r, c, (e.target as HTMLInputElement).value)} />
                  </td>
                ))}
                <td class="w-8"><IconBtn n="x" title="Remove row" danger onClick={() => onChange({ ...b, rows: b.rows.filter((_, i) => i !== r), hints: b.hints?.filter((_, i) => i !== r) })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-ghost !h-8 !px-3 text-xs" onClick={() => onChange({ ...b, rows: [...b.rows, Array(cols).fill('')] })}><Ico n="plus" /> Row</button>
        <button type="button" class="btn-ghost !h-8 !px-3 text-xs" onClick={() => onChange({ ...b, rows: b.rows.map((r) => [...r, ...Array(cols - r.length).fill(''), '']) })}><Ico n="plus" /> Column</button>
        {cols > 2 && <button type="button" class="btn-ghost !h-8 !px-3 text-xs" onClick={() => onChange({ ...b, rows: b.rows.map((r) => r.slice(0, cols - 1)) })}>− Column</button>}
      </div>
    </div>
  );
}

function ListEd({ b, onChange }: { b: Extract<Block, { type: 'list' | 'steps' }>; onChange: (b: Block) => void }) {
  return (
    <div class="space-y-1.5">
      {b.items.map((it, i) => (
        <div class="flex items-center gap-1.5" key={i}>
          <span class="w-6 text-center font-mono text-xs text-mute">{b.type === 'steps' ? i + 1 : '•'}</span>
          <Input value={it} onValue={(v) => onChange({ ...b, items: b.items.map((x, j) => (j === i ? v : x)) })} placeholder={b.hint || ''} />
          <IconBtn n="x" title="Remove" danger onClick={() => onChange({ ...b, items: b.items.filter((_, j) => j !== i) })} />
        </div>
      ))}
      <button type="button" class="btn-ghost !h-8 !px-3 text-xs" onClick={() => onChange({ ...b, items: [...b.items, ''] })}><Ico n="plus" /> Add line</button>
    </div>
  );
}

function LinksEd({ b, onChange, onPickMedia }: { b: Extract<Block, { type: 'links' }>; onChange: (b: Block) => void; onPickMedia: (cb: (url: string) => void) => void }) {
  const set = (i: number, l: Link) => onChange({ ...b, items: b.items.map((x, j) => (j === i ? l : x)) });
  return (
    <div class="space-y-2">
      {b.items.map((l, i) => (
        <div class="grid gap-1.5 rounded-lg border border-hairline p-2 sm:grid-cols-[1fr_1.6fr_auto_auto_auto]" key={i}>
          <Input value={l.label} onValue={(v) => set(i, { ...l, label: v })} placeholder="Button text (e.g. Apply Online)" />
          <Input value={l.url} onValue={(v) => set(i, { ...l, url: v })} placeholder="https://… (official link or uploaded PDF)" />
          <select class={`${inputCls} h-10 w-auto`} value={l.style} onChange={(e) => set(i, { ...l, style: (e.target as HTMLSelectElement).value as Link['style'] })}>
            <option value="primary">Main (primary)</option>
            <option value="pdf">PDF (highlight)</option>
            <option value="secondary">Plain</option>
            <option value="video">Video</option>
          </select>
          <IconBtn n="file-up" title="Use uploaded file" onClick={() => onPickMedia((url) => set(i, { ...l, url }))} />
          <IconBtn n="x" title="Remove" danger onClick={() => onChange({ ...b, items: b.items.filter((_, j) => j !== i) })} />
        </div>
      ))}
      <button type="button" class="btn-ghost !h-8 !px-3 text-xs" onClick={() => onChange({ ...b, items: [...b.items, { label: '', url: '', style: 'secondary' }] })}><Ico n="plus" /> Add button</button>
    </div>
  );
}
