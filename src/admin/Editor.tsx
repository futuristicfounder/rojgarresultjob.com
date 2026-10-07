// Post editor: fill a pre-built template, live preview, save to the publish queue.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CATEGORIES, CATEGORY_MAP, type CategoryKey } from '../lib/categories';
import { TEMPLATES, type PostData } from '../lib/templates';
import { bhaiyaLines } from '../lib/hinglish';
import { BlockEditor } from './BlockEditor';
import { Area, Btn, Card, Field, Ico, IconBtn, Input, Toggle, inputCls, slugify, today, useLockScroll } from './ui';

type Faq = { q: string; a: string; hintQ?: string; hintA?: string };

export function Editor({
  initial, path, copiedFrom, existingPaths, retention, onSave, onClose, onPickMedia,
}: {
  initial: PostData; path: string | null; copiedFrom?: string; existingPaths: Set<string>; retention: Record<string, number>;
  onSave: (path: string, data: PostData, oldPath: string | null) => void; onClose: () => void; onPickMedia: (cb: (url: string) => void) => void;
}) {
  const [d, setD] = useState<PostData>(initial);
  const [slug, setSlug] = useState(path ? path.split('/').pop()!.replace(/\.json$/, '') : '');
  const [slugTouched, setSlugTouched] = useState(!!path);
  const [tab, setTab] = useState<'content' | 'faq' | 'seo'>('content');
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const up = (p: Partial<PostData>) => { setD((x) => ({ ...x, ...p })); setDirty(true); };
  const cat = CATEGORY_MAP[d.category];
  const tpl = TEMPLATES[d.category];

  useEffect(() => { if (!slugTouched) setSlug(slugify(d.title)); }, [d.title]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    addEventListener('beforeunload', h);
    return () => removeEventListener('beforeunload', h);
  }, [dirty]);

  const newPath = `posts/${d.category}/${slug}.json`;
  const errors = useMemo(() => {
    const e: string[] = [];
    if (!d.title.trim()) e.push('Title is required');
    if (!slug) e.push('URL slug is required');
    if (newPath !== path && existingPaths.has(newPath)) e.push('A post with this URL already exists — change the slug');
    if (d.expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(d.expiryDate)) e.push('Expiry date is invalid');
    return e;
  }, [d, slug, path]);

  const ret = retention[d.category] ?? 7;
  const deleteOn = d.expiryDate && ret >= 0 ? new Date(new Date(d.expiryDate).getTime() + ret * 864e5).toISOString().slice(0, 10) : null;

  function save(status: PostData['status']) {
    if (errors.length) return alert(errors.join('\n'));
    const clean: PostData = {
      ...d,
      status,
      updateDate: today(),
      tags: d.tags.map((t) => slugify(t)).filter(Boolean),
      faqs: (d.faqs as Faq[]).map(({ q, a }) => ({ q, a })),
    };
    onSave(newPath, clean, path);
    setDirty(false);
  }

  const switchCategory = (c: CategoryKey) => {
    if (c === d.category) return;
    const empty = !d.blocks.some((b) => JSON.stringify(b).replace(/"(hint|hints|title|type|style)":("[^"]*"|\[[^\]]*\])/g, '').match(/"[^"]{2,}"/));
    if (empty || (!copiedFrom && confirm('Replace your boxes with the empty ' + CATEGORY_MAP[c].label + ' template?\n\nOK = start fresh · Cancel = keep current boxes')))
      up({ category: c, blocks: structuredClone(TEMPLATES[c].blocks) });
    else up({ category: c });
  };

  return (
    <div class="space-y-4">
      {/* top bar */}
      <div class="sticky top-14 z-20 -mx-3 flex flex-wrap items-center gap-2 border-b border-hairline bg-canvas/90 px-3 py-2.5 backdrop-blur sm:-mx-6 sm:px-6">
        <span class="rotate-180"><IconBtn n="arrow-right" title="Back" onClick={() => (!dirty || confirm('Discard unsaved changes?')) && onClose()} /></span>
        <h2 class="mr-auto truncate text-lg tracking-[-.03em]">{path ? 'Edit' : 'New'} {cat.emoji} {cat.label}</h2>
        {dirty && <span class="chip bg-accent text-on-accent">● unsaved</span>}
        <Btn onClick={() => setPreview((p) => !p)}><Ico n="eye" /> {preview ? 'Hide preview' : 'Preview'}</Btn>
        <Btn onClick={() => save('draft')}><Ico n="pencil" /> Save draft</Btn>
        <Btn kind="primary" onClick={() => save('published')}><Ico n="check" /> Save<span class="hidden sm:inline">&nbsp;& queue publish</span></Btn>
      </div>

      {copiedFrom && (
        <div class="rounded-xl border border-success/40 bg-success/10 p-3 text-sm text-ink">
          <b>📋 Copied from “{copiedFrom}”</b> — all boxes are kept. Change the category below if needed, then edit only what's different (title, dates, links, table rows) and save.
        </div>
      )}

      {errors.length > 0 && d.title && <p class="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">⚠️ {errors.join(' · ')}</p>}

      <div class={`grid gap-4 ${preview ? 'xl:grid-cols-2' : ''}`}>
        <div class="min-w-0 space-y-4">
          <div class="rounded-xl border border-accent-deep/40 bg-accent/30 p-3 text-sm text-ink">
            <b>📘 Template guide — {tpl.label}:</b> {tpl.guide}
          </div>

          <Card title="1 · Basic details">
            <div class="grid gap-3 sm:grid-cols-2">
              <Field label="Category" class="sm:col-span-2">
                <div class="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((c) => (
                    <button type="button" onClick={() => switchCategory(c.key)}
                      class={`chip !px-3 !py-1.5 text-xs ${d.category === c.key ? 'bg-primary text-on-primary' : 'border border-hairline bg-elevated text-ink'}`}>{c.emoji} {c.label}</button>
                  ))}
                </div>
              </Field>
              <Field label="Title *" class="sm:col-span-2" hint="Full post name with year & posts, e.g. “RRB Group D Online Form 2026 for 32438 Post”">
                <Input value={d.title} onValue={(v) => up({ title: v })} placeholder="e.g. SSC CGL Online Form 2026 for 14582 Post" />
              </Field>
              <Field label="URL slug" class="sm:col-span-2" hint={`Page address: /${d.category}/${slug || '…'}`}>
                <Input value={slug} onValue={(v) => { setSlug(slugify(v)); setSlugTouched(true); setDirty(true); }} />
              </Field>
              <Field label="Short description" class="sm:col-span-2" hint="2–3 lines shown at the top. Who released it, how many posts, last date.">
                <Area value={d.shortDesc} onValue={(v) => up({ shortDesc: v })} placeholder="e.g. **Staff Selection Commission** has released 14582 vacancies. Apply online till ==09/10/2026==." />
              </Field>
              <Field label="Organisation" hint="e.g. Railway Recruitment Board (RRB)"><Input value={d.org} onValue={(v) => up({ org: v })} /></Field>
              <Field label="Vacancy" hint="e.g. 32438 Posts (leave empty if not relevant)"><Input value={d.vacancy} onValue={(v) => up({ vacancy: v })} /></Field>
              {d.category === 'latest-jobs' && (() => {
                const j = d.job ?? {};
                const uj = (p: Partial<NonNullable<PostData['job']>>) => up({ job: { ...j, ...p } });
                const num = (v: string) => (v.trim() ? Number(v.replace(/\D/g, '')) || undefined : undefined);
                return (
                  <details class="sm:col-span-2 rounded-lg border border-hairline p-3">
                    <summary class="cursor-pointer text-sm font-medium">🔎 Google for Jobs (optional — better ranking & salary badge)</summary>
                    <div class="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label="Official website" hint="e.g. https://rrbcdg.gov.in"><Input value={j.orgUrl ?? ''} onValue={(v) => uj({ orgUrl: v })} /></Field>
                      <Field label="Organisation logo URL" hint="Upload in Media, paste link"><Input value={j.orgLogo ?? ''} onValue={(v) => uj({ orgLogo: v })} /></Field>
                      <Field label="State" hint="Empty = read from the post (Job Location row / board name), else All India"><Input value={j.state ?? ''} onValue={(v) => uj({ state: v })} /></Field>
                      <Field label="City (optional)"><Input value={j.city ?? ''} onValue={(v) => uj({ city: v })} /></Field>
                      <Field label="Office address (optional)" hint="Only if the notice gives the workplace address"><Input value={j.street ?? ''} onValue={(v) => uj({ street: v })} /></Field>
                      <Field label="PIN code (optional)" hint="e.g. 226001"><Input value={j.pin ?? ''} onValue={(v) => uj({ pin: v.replace(/\D/g, '').slice(0, 6) })} /></Field>
                      <Field label="Salary from (₹)" hint="Empty = read from the post's Pay Scale row"><Input value={j.salaryMin?.toString() ?? ''} onValue={(v) => uj({ salaryMin: num(v) })} /></Field>
                      <Field label="Salary to (₹)" hint="e.g. 56900 (optional)"><Input value={j.salaryMax?.toString() ?? ''} onValue={(v) => uj({ salaryMax: num(v) })} /></Field>
                      <Field label="Salary per">
                        <select class={`${inputCls} h-10`} value={j.salaryUnit ?? 'MONTH'} onChange={(e) => uj({ salaryUnit: (e.target as HTMLSelectElement).value })}>
                          <option value="MONTH">Month</option><option value="YEAR">Year</option><option value="DAY">Day</option>
                        </select>
                      </Field>
                      <Field label="Job type">
                        <select class={`${inputCls} h-10`} value={j.employmentType ?? 'FULL_TIME'} onChange={(e) => uj({ employmentType: (e.target as HTMLSelectElement).value })}>
                          <option value="FULL_TIME">Permanent / Full time</option><option value="CONTRACTOR">Contract</option><option value="TEMPORARY">Temporary</option><option value="PART_TIME">Part time</option><option value="INTERN">Apprentice / Intern</option>
                        </select>
                      </Field>
                    </div>
                  </details>
                );
              })()}
              <Field label={`${cat.dateLabel} (shown in lists)`} hint="Pick a date — shows countdown “🔥 3 days left” for jobs">
                <Input type="date" value={/^\d{4}-\d{2}-\d{2}$/.test(d.keyDate) ? d.keyDate : ''} onValue={(v) => up({ keyDate: v, ...(d.category !== 'syllabus' && (!d.expiryDate || d.expiryDate === d.keyDate) ? { expiryDate: v } : {}) })} />
              </Field>
              <Field label="⏳ Expiry date (auto-hide)" hint={d.expiryDate ? `Hidden after ${d.expiryDate}. ${deleteOn ? `Auto-deleted on ${deleteOn}.` : 'Never deleted.'}` : 'Empty = stays forever (good for Syllabus).'}>
                <div class="flex gap-1.5">
                  <Input type="date" value={d.expiryDate} onValue={(v) => up({ expiryDate: v })} />
                  {d.expiryDate && <Btn onClick={() => up({ expiryDate: new Date(new Date(d.expiryDate).getTime() + 7 * 864e5).toISOString().slice(0, 10) })} title="Extend 7 days">+7d</Btn>}
                </div>
              </Field>
              <Field label="Publish date"><Input type="date" value={d.publishDate} onValue={(v) => up({ publishDate: v })} /></Field>
              <Field label="Banner image (optional)" hint="Upload in Media, or paste a link">
                <div class="flex gap-1.5">
                  <Input value={d.banner} onValue={(v) => up({ banner: v })} placeholder="https://…" />
                  <IconBtn n="image" title="Choose from Media" onClick={() => onPickMedia((url) => up({ banner: url }))} />
                </div>
              </Field>
              <div class="flex flex-wrap gap-5 sm:col-span-2">
                <Toggle on={d.featured} onChange={(v) => up({ featured: v })} label="⭐ Featured (hot box)" />
                <Toggle on={d.ticker} onChange={(v) => up({ ticker: v })} label="📢 Show in Breaking ticker" />
              </div>
            </div>
          </Card>

          <div class="flex gap-1 rounded-xl border border-hairline bg-sunk p-1 text-sm">
            {(['content', 'faq', 'seo'] as const).map((t) => (
              <button type="button" onClick={() => setTab(t)} class={`flex-1 rounded-lg py-2 font-semibold transition ${tab === t ? 'bg-elevated text-primary shadow-soft' : 'text-mute'}`}>
                {t === 'content' ? '2 · Page boxes' : t === 'faq' ? `3 · FAQ (${d.faqs.filter((f) => f.q).length})` : '4 · Tags & SEO'}
              </button>
            ))}
          </div>

          {tab === 'content' && <BlockEditor blocks={d.blocks} onChange={(blocks) => up({ blocks })} onPickMedia={onPickMedia} />}

          {tab === 'faq' && (
            <Card title="❓ Frequently Asked Questions" actions={<Btn onClick={() => up({ faqs: [...d.faqs, { q: '', a: '' }] })}><Ico n="plus" /> Add FAQ</Btn>}>
              <p class="mb-3 text-xs text-mute">FAQs show as an accordion and are added to Google as FAQ rich results automatically.</p>
              <div class="space-y-3">
                {(d.faqs as Faq[]).map((f, i) => (
                  <div class="rounded-lg border border-hairline p-3" key={i}>
                    <div class="mb-1.5 flex items-center gap-2">
                      <span class="font-mono text-xs text-primary">Q{i + 1}</span>
                      <Input value={f.q} onValue={(v) => up({ faqs: d.faqs.map((x, j) => (j === i ? { ...x, q: v } : x)) })} placeholder={f.hintQ || 'Question'} />
                      <IconBtn n="trash" title="Remove" danger onClick={() => up({ faqs: d.faqs.filter((_, j) => j !== i) })} />
                    </div>
                    <Area rows={2} value={f.a} onValue={(v) => up({ faqs: d.faqs.map((x, j) => (j === i ? { ...x, a: v } : x)) })} placeholder={f.hintA || 'Answer'} />
                  </div>
                ))}
              </div>
            </Card>
          )}

          {tab === 'seo' && (
            <Card title="🏷️ Tags & SEO">
              <div class="space-y-3">
                <Field label="Tags" hint="Comma separated, e.g. ssc, cgl, graduate. Posts sharing tags are auto-linked (Job ↔ Admit Card ↔ Result ↔ Syllabus).">
                  <Input value={d.tags.join(', ')} onValue={(v) => up({ tags: v.split(',').map((t) => t.trim()).filter(Boolean) })} />
                </Field>
                <Field label={`SEO title (${(d.seoTitle || d.title).length}/60)`} hint="Leave empty to use the post title.">
                  <Input value={d.seoTitle} onValue={(v) => up({ seoTitle: v })} placeholder={d.title} />
                </Field>
                <Field label={`SEO description (${d.seoDesc.length}/160)`} hint="Leave empty to use the short description.">
                  <Area rows={2} value={d.seoDesc} onValue={(v) => up({ seoDesc: v })} />
                </Field>
                <Field label="💬 Hinglish note (Bhaiya-Didi ki Baat)" hint="Shown when visitors pick Hinglish. Leave empty to auto-write it from fees, age, vacancy & dates (preview below). Blank line = new paragraph.">
                  <Area rows={5} value={d.hinglish || ''} onValue={(v) => up({ hinglish: v })} placeholder={bhaiyaLines({ ...d, hinglish: '' }, slug || d.title).join('\n\n')} />
                </Field>
                <div class="rounded-lg border border-hairline bg-elevated p-3">
                  <p class="font-mono text-[11px] text-mute">Google preview</p>
                  <p class="truncate text-[17px] text-[#1a0dab] dark:text-[#8ab4f8]">{d.seoTitle || d.title || 'Post title'} | Rojgar Result Job</p>
                  <p class="text-xs text-success">rojgarresultjob.com › {d.category} › {slug}</p>
                  <p class="line-clamp-2 text-xs text-body">{d.seoDesc || d.shortDesc.replace(/\*\*|==|!!/g, '') || 'Description…'}</p>
                </div>
              </div>
            </Card>
          )}
        </div>

        {preview && <Preview data={d} url={`/${d.category}/${slug}`} onClose={() => setPreview(false)} />}
      </div>
    </div>
  );
}

// Wide screens: sticky panel beside the form. Phones / tablets: full-screen window with a Close button.
const WIDE = '(min-width: 1280px)';
function Preview({ data, url, onClose }: { data: PostData; url: string; onClose: () => void }) {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => {
    const m = matchMedia(WIDE);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  useLockScroll(!wide);
  const ref = useRef<HTMLIFrameElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [w, setW] = useState<'mobile' | 'desktop'>(() => (matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop'));
  const box = useRef<HTMLDivElement>(null);
  const [bw, setBw] = useState(800);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setBw(e.contentRect.width));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const vw = w === 'mobile' ? 390 : 1280;
  const k = Math.min(1, bw / vw);
  useEffect(() => {
    const t = setTimeout(() => form.current?.submit(), 500);
    return () => clearTimeout(t);
  }, [data]);
  return (
    <div class="fixed inset-0 z-50 flex min-w-0 flex-col overflow-hidden bg-elevated xl:sticky xl:inset-auto xl:top-[8rem] xl:z-auto xl:h-[calc(100dvh-9rem)] xl:rounded-xl xl:border xl:border-hairline">
      <div class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-hairline px-3 text-xs xl:h-[30px]">
        <span class="min-w-0 truncate font-mono text-mute">Live preview · {url}</span>
        <div class="flex shrink-0 items-center gap-1">
          {(['mobile', 'desktop'] as const).map((m) => (
            <button type="button" onClick={() => setW(m)} class={`rounded px-2 py-0.5 ${w === m ? 'bg-primary text-on-primary' : 'text-mute'}`}>{m}</button>
          ))}
          <button type="button" onClick={onClose} class="ml-1 flex items-center gap-1 rounded-md border border-hairline px-2 py-1 font-medium text-ink xl:hidden"><Ico n="x" /> Close</button>
        </div>
      </div>
      <form ref={form} method="post" action="/admin/preview" target="rrj-preview" class="hidden">
        <input type="hidden" name="data" value={JSON.stringify(data)} />
        <input type="hidden" name="url" value={url} />
      </form>
      <div ref={box} class="relative min-h-0 flex-1 overflow-hidden bg-sunk">
        <iframe ref={ref} name="rrj-preview" title="Preview" class="absolute top-0 bg-canvas"
          style={{ width: vw + 'px', height: (100 / k) + '%', left: Math.max(0, (bw - vw * k) / 2) + 'px', transform: `scale(${k})`, transformOrigin: 'top left' }} />
      </div>
    </div>
  );
}
