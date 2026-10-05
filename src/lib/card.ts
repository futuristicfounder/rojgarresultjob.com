// Auto image card for every post (1200×630 PNG, made at build time — no server cost).
// Used as the link-preview image (WhatsApp / Telegram / Facebook / X show it by themselves)
// and downloadable from admin → Social Share for image posts.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import sharp from 'sharp';
import type { CategoryKey } from './categories';
import type { PostData } from './templates';
import { shareFacts } from './share';

const req = createRequire(import.meta.url);
const font = (f: string) => fs.readFileSync(req.resolve(`@fontsource/poppins/files/poppins-${f}-normal.woff`));
let fonts: { name: string; data: Buffer; weight: 600 | 800; style: 'normal' }[] | undefined;
const loadFonts = () =>
  (fonts ??= [
    { name: 'Poppins', data: font('latin-600'), weight: 600, style: 'normal' },
    { name: 'Poppins', data: font('latin-800'), weight: 800, style: 'normal' },
    { name: 'Poppins', data: font('latin-ext-600'), weight: 600, style: 'normal' },
    { name: 'Poppins', data: font('latin-ext-800'), weight: 800, style: 'normal' },
    { name: 'PoppinsDeva', data: font('devanagari-600'), weight: 600, style: 'normal' }, // ₹ lives in this subset
    { name: 'PoppinsDeva', data: font('devanagari-800'), weight: 800, style: 'normal' },
  ]);

// Per category: label, colours (deep → mid gradient) and the button text
const LOOK: Record<CategoryKey, { label: string; from: string; to: string; cta: string }> = {
  'latest-jobs': { label: 'LATEST JOB', from: '#0b3b36', to: '#0f766e', cta: 'Apply Online' },
  'admit-card': { label: 'ADMIT CARD', from: '#0b2a45', to: '#0369a1', cta: 'Download Now' },
  result: { label: 'RESULT OUT', from: '#2e1065', to: '#6d28d9', cta: 'Check Result' },
  'answer-key': { label: 'ANSWER KEY', from: '#431407', to: '#c2410c', cta: 'Check Answer Key' },
  syllabus: { label: 'SYLLABUS', from: '#500724', to: '#be185d', cta: 'Download PDF' },
};
const DATE_LABEL: Record<CategoryKey, string> = {
  'latest-jobs': 'Last Date',
  'admit-card': 'Exam Date',
  result: 'Result Date',
  'answer-key': 'Objection Till',
  syllabus: 'Updated',
};

// Always-true status box for non-job cards (the board name is already in the header)
const STATUS: Partial<Record<CategoryKey, string>> = { 'admit-card': 'Out Now', result: 'Declared', 'answer-key': 'Released', syllabus: 'PDF Available' };

type Node = { type: string; props: Record<string, any> };
const h = (type: string, style: Record<string, any>, ...children: (Node | string | false | null | undefined)[]): Node => ({
  type,
  props: { style: { display: 'flex', ...style }, children: children.filter((c) => c !== false && c != null && c !== '') },
});

const clean = (s: string) => s.replace(/\*\*|==|!!/g, '').replace(/\s+/g, ' ').trim();

export async function postCard(d: PostData, domain: string, siteName: string) {
  const look = LOOK[d.category];
  const f = shareFacts(d);
  const title = clean(d.title);
  const size = title.length <= 38 ? 78 : title.length <= 58 ? 66 : title.length <= 80 ? 56 : 48;

  const facts = [
    d.category === 'latest-jobs' && f.vacancy && ['Total Posts', f.vacancy.replace(' Posts', '')],
    f.date && [DATE_LABEL[d.category], f.date],
    d.category === 'latest-jobs' && (f.fee ? ['Fee', f.fee.split(' (')[0]] : f.age && ['Age Limit', f.age]),
    d.category === 'latest-jobs' && !f.fee && !f.age && f.elig && ['Eligibility', f.elig.slice(0, 22)],
    STATUS[d.category] && ['Status', STATUS[d.category]!],
  ].filter(Boolean).slice(0, 3) as [string, string][];

  const tree = h('div', { width: 1200, height: 630, flexDirection: 'column', fontFamily: 'Poppins, PoppinsDeva', color: '#fff', backgroundImage: `linear-gradient(135deg, ${look.from} 0%, ${look.to} 100%)` },
    // soft circles for depth
    h('div', { position: 'absolute', right: -120, top: -160, width: 520, height: 520, borderRadius: 520, background: 'rgba(255,255,255,.07)' }),
    h('div', { position: 'absolute', right: 120, top: 260, width: 260, height: 260, borderRadius: 260, background: 'rgba(255,255,255,.05)' }),

    h('div', { flex: 1, flexDirection: 'column', padding: '48px 64px 0' },
      h('div', { alignItems: 'center', gap: 14 },
        h('div', { background: '#facc15', color: '#111', fontWeight: 800, fontSize: 26, padding: '8px 22px', borderRadius: 10, letterSpacing: 1 }, look.label),
        h('div', { fontSize: 24, fontWeight: 600, color: 'rgba(255,255,255,.75)' }, f.orgShort || ''),
      ),
      h('div', { marginTop: 30, fontSize: size, fontWeight: 800, lineHeight: 1.12, letterSpacing: -1.5, lineClamp: 3, maxWidth: 1072 }, title),
      facts.length > 0 &&
        h('div', { marginTop: 'auto', marginBottom: 34, gap: 18 },
          ...facts.map(([k, v]) =>
            h('div', { flexDirection: 'column', background: 'rgba(255,255,255,.13)', border: '2px solid rgba(255,255,255,.22)', borderRadius: 16, padding: '14px 26px', maxWidth: 380 },
              h('div', { fontSize: 20, fontWeight: 600, color: 'rgba(255,255,255,.72)', textTransform: 'uppercase', letterSpacing: 1 }, k),
              h('div', { fontSize: 34, fontWeight: 800, color: k.startsWith('Last') || k.startsWith('Objection') ? '#fde047' : '#fff' }, v),
            ),
          ),
        ),
    ),

    // brand strip
    h('div', { height: 104, background: '#fff', color: '#111', alignItems: 'center', justifyContent: 'space-between', padding: '0 64px' },
      h('div', { alignItems: 'center', gap: 16 },
        h('div', { width: 60, height: 60, borderRadius: 14, background: look.to, color: '#fff', fontSize: 34, fontWeight: 800, alignItems: 'center', justifyContent: 'center' }, 'R'),
        h('div', { flexDirection: 'column' },
          h('div', { fontSize: 30, fontWeight: 800, letterSpacing: -0.5 }, siteName),
          h('div', { fontSize: 20, fontWeight: 600, color: '#555' }, domain),
        ),
      ),
      h('div', { background: look.to, color: '#fff', fontSize: 28, fontWeight: 800, padding: '14px 30px', borderRadius: 999 }, `${look.cta}  ›`),
    ),
  );

  const svg = await satori(tree as any, { width: 1200, height: 630, fonts: loadFonts() });
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, colors: 256, dither: 0 }).toBuffer();
}
