// "Am I eligible?" — reads age limit + qualification straight from a job post's own tables,
// so admins never fill anything extra. Shared by the build (pages) and the browser script.
import type { PostData } from './templates';

/** What a job asks for (parsed from its tables). Missing values = "check notification". */
export interface Elig {
  minAge?: number;
  maxAge?: number;
  asOn: string; // YYYY-MM-DD age is counted on
  qual?: number; // minimum qualification rank (see QUALS)
  teacher: boolean; // needs B.Ed / D.El.Ed / TET
  state: string; // '' = All India
}

export type Cat = 'gen' | 'ews' | 'obc' | 'sc' | 'st';
/** What the user told us. Saved on their device only. */
export interface Profile { dob: string; qual: number; cat: Cat; pwd: boolean; teacher: boolean; state: string }

export const QUALS = [
  { v: 1, label: '10th Pass' },
  { v: 1.5, label: 'ITI / Diploma' },
  { v: 2, label: '12th Pass' },
  { v: 3, label: 'Graduate' },
  { v: 4, label: 'Post Graduate' },
];
export const qualLabel = (v?: number) => QUALS.find((q) => q.v === v)?.label ?? '';

export const CATS: { v: Cat; label: string }[] = [
  { v: 'gen', label: 'General' },
  { v: 'obc', label: 'OBC' },
  { v: 'ews', label: 'EWS' },
  { v: 'sc', label: 'SC' },
  { v: 'st', label: 'ST' },
];
// Standard central govt upper-age relaxation (state rules can differ — UI says so)
const RELAX: Record<Cat, number> = { gen: 0, ews: 0, obc: 3, sc: 5, st: 5 };
export const relaxFor = (p: Pick<Profile, 'cat' | 'pwd'>) => RELAX[p.cat] + (p.pwd ? 10 : 0);

export const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu & Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

/* ---------------- Parsing (build time) ---------------- */
const strip = (s: string) => s.replace(/[!=*#]/g, '').trim(); // drop our highlight markers
const num = (s: string) => { const m = s.match(/\d{1,2}/); return m ? Number(m[0]) : undefined; };
const isoOf = (s: string) => {
  const m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};

// Order matters: stronger terms are removed before weaker ones match ("post graduate" ≠ "graduate").
const QUAL_RULES: [RegExp, number, boolean?][] = [
  [/\bb\.?\s?ed\b/gi, 3, true],
  [/\bd\.?\s?el\.?\s?ed\b|\bbtc\b|\bntt\b|\b[a-z]*tet\b/gi, 2, true],
  [/post[\s-]?grad\w*|\bpg\b|master'?s?\b|\bm\.?\s?(a|sc|com|tech)\b|\bmba\b|\bmca\b/gi, 4],
  [/grad\w*|degree|bachelor\w*|\bb\.?\s?(a|sc|com|tech)\b|\bbca\b|\bbba\b|\bllb\b|\bmbbs\b/gi, 3],
  [/12th|intermediate|10\s*\+\s*2|senior secondary|\bhsc\b/gi, 2],
  [/\biti\b|diploma|polytechnic/gi, 1.5],
  [/10th|matric\w*|high\s?school/gi, 1],
];
export function parseQual(text: string) {
  let s = text;
  const ranks: number[] = [];
  let teacher = false;
  for (const [re, rank, isTeacher] of QUAL_RULES) {
    if (s.match(re)) { ranks.push(rank); if (isTeacher) teacher = true; s = s.replace(re, ' '); }
  }
  // B.Ed etc. is required when it's the only option ("D.El.Ed / B.Ed") or joined ("Graduate with B.Ed");
  // "Graduate / B.Ed" just lists alternatives.
  const onlyTeacher = ranks.length === QUAL_RULES.filter(([re, , t]) => t && text.match(re)).length;
  return { qual: ranks.length ? Math.min(...ranks) : undefined, teacher: teacher && (onlyTeacher || /\bwith\b|\band\b|\+|along/i.test(text)) };
}

/** Min / max age and the "age as on" date from an "Age Limit" table's rows. */
export function ageLimitOf(rows: string[][]) {
  const a: { minAge?: number; maxAge?: number; asOn?: string } = {};
  for (const [k = '', v = ''] of rows) {
    if (/min/i.test(k)) a.minAge = num(v);
    else if (/max|upper/i.test(k)) a.maxAge = num(v);
    else if (/as on|as of|calculat/i.test(k)) a.asOn = isoOf(v) || undefined;
  }
  return a;
}

export function eligOf(d: PostData): Elig {
  const tables = d.blocks.filter((b): b is Extract<typeof b, { type: 'table' }> => b.type === 'table');
  const age = ageLimitOf(tables.find((t) => /age/i.test(t.title ?? ''))?.rows ?? []);
  const e: Elig = { teacher: false, state: d.job?.state || '', minAge: age.minAge, maxAge: age.maxAge, asOn: age.asOn || d.keyDate };

  // Qualification: a column headed "Eligibility/Qualification", or a 2-col row with that key
  const texts: string[] = [];
  for (const t of tables) {
    const head = t.rows[0] ?? [];
    const col = head.findIndex((c) => /eligib|qualif/i.test(c) && c.startsWith('#'));
    if (col >= 0) t.rows.slice(1).forEach((r) => r[col] && texts.push(strip(r[col])));
    else t.rows.forEach(([k = '', v = '']) => /eligib|qualif|education/i.test(k) && v && texts.push(strip(v)));
  }
  if (texts.length) Object.assign(e, parseQual(texts.join(' / ')));

  if (!e.state) {
    const loc = tables.flatMap((t) => t.rows).find(([k = '']) => /location|state/i.test(k))?.[1] ?? '';
    e.state = STATES.find((s) => strip(loc).toLowerCase().includes(s.toLowerCase())) ?? '';
  }
  return e;
}

/* ---------------- Checking (browser) ---------------- */
/** Completed years on a date */
export function ageOn(dob: string, on: string) {
  const [y1, m1, d1] = dob.split('-').map(Number);
  const [y2, m2, d2] = on.split('-').map(Number);
  return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}

export type Why = 'young' | 'old' | 'qual' | 'teacher';
export interface Verdict { ok: boolean; why: Why[]; age: number; max?: number; relax: number }

export function check(e: Elig, p: Profile, today = new Date().toISOString().slice(0, 10)): Verdict {
  const age = ageOn(p.dob, e.asOn || today);
  const relax = relaxFor(p);
  const max = e.maxAge !== undefined ? e.maxAge + relax : undefined;
  const why: Why[] = [];
  if (e.minAge !== undefined && age < e.minAge) why.push('young');
  if (max !== undefined && age > max) why.push('old');
  if (e.qual !== undefined && p.qual < e.qual) why.push('qual');
  if (e.teacher && !p.teacher) why.push('teacher');
  return { ok: why.length === 0, why, age, max, relax };
}
