// Eligibility checker UI. Profile lives only in this browser (localStorage), never sent anywhere.
import { check, qualLabel, type Elig, type Profile, type Cat, type Verdict } from '../lib/eligibility';

export interface Job { t: string; u: string; last: string; e: Elig }

const KEY = 'rrj-profile';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const t = (en: string, hg: string) => `<span class="l-en">${en}</span><span class="l-hg notranslate" translate="no">${hg}</span>`;
const dmy = (iso: string) => iso.split('-').reverse().join('/');
const daysTo = (iso: string) => Math.round((new Date(iso).getTime() - new Date(new Date().toISOString().slice(0, 10)).getTime()) / 86_400_000);

function load(): Profile | null {
  const q = new URLSearchParams(location.search);
  if (q.get('dob')) {
    return { dob: q.get('dob')!, qual: Number(q.get('q') || 2), cat: (q.get('c') || 'gen') as Cat, pwd: q.get('pwd') === '1', teacher: q.get('bed') === '1', state: q.get('s') || '' };
  }
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
function save(p: Profile) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
const params = (p: Profile) =>
  new URLSearchParams({ dob: p.dob, q: String(p.qual), c: p.cat, ...(p.pwd && { pwd: '1' }), ...(p.teacher && { bed: '1' }), ...(p.state && { s: p.state }) });

function readForm(f: HTMLFormElement, prev: Profile | null): Profile {
  const v = new FormData(f);
  const has = (n: string) => f.elements.namedItem(n) !== null;
  return {
    dob: String(v.get('dob')),
    qual: Number(v.get('qual')),
    cat: (v.get('cat') || 'gen') as Cat,
    // compact forms don't show these: keep what the user set earlier
    pwd: has('pwd') ? v.get('pwd') === 'on' : !!prev?.pwd,
    teacher: has('teacher') ? v.get('teacher') === 'on' : !!prev?.teacher,
    state: has('state') ? String(v.get('state') || '') : prev?.state || '',
  };
}
function fill(f: HTMLFormElement, p: Profile) {
  const set = (n: string, val: string | boolean) => {
    const el = f.elements.namedItem(n);
    if (el instanceof RadioNodeList) el.value = String(val);
    else if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!val;
    else if (el) (el as HTMLInputElement).value = String(val);
  };
  set('dob', p.dob); set('qual', String(p.qual)); set('cat', p.cat); set('pwd', p.pwd); set('teacher', p.teacher); set('state', p.state);
}

function reasons(v: Verdict, e: Elig) {
  return v.why.map((w) => {
    if (w === 'young') return t(`Too young: ${v.age} yrs on ${dmy(e.asOn)} (min ${e.minAge})`, `Umar kam hai: ${dmy(e.asOn)} ko ${v.age} saal (min ${e.minAge})`);
    if (w === 'old') return t(`Over age: ${v.age} yrs, limit ${v.max}${v.relax ? ` incl. +${v.relax} relaxation` : ''}`, `Umar zyada: ${v.age} saal, limit ${v.max}${v.relax ? ` (+${v.relax} chhoot ke saath)` : ''}`);
    if (w === 'qual') return t(`Needs ${qualLabel(e.qual)}`, `${qualLabel(e.qual)} chahiye`);
    return t('Needs B.Ed / D.El.Ed', 'B.Ed / D.El.Ed chahiye');
  });
}
function daysChip(last: string) {
  const d = daysTo(last);
  if (!last || d < 0) return '';
  const hot = d <= 7;
  const txt = d === 0 ? t('Last day today!', 'Aaj last din!') : t(`${d} days left`, `${d} din bache`);
  return `<span class="chip ${hot ? 'bg-danger text-white' : 'bg-sunk text-ink'}">⏳ ${txt}</span>`;
}

/* ---------- Checker page: full results ---------- */
function renderResults(box: HTMLElement, jobs: Job[], p: Profile) {
  const rows = jobs.map((j) => ({ j, v: check(j.e, p) }));
  const mine = (j: Job) => !p.state || !j.e.state || j.e.state === p.state;
  const ok = rows.filter((r) => r.v.ok).sort((a, b) => Number(mine(b.j)) - Number(mine(a.j)) || (a.j.last || '9').localeCompare(b.j.last || '9'));
  const no = rows.filter((r) => !r.v.ok);
  const card = ({ j, v }: (typeof rows)[number]) => `
    <li class="card lift p-4">
      <a href="${esc(j.u)}" class="text-[15px] font-semibold leading-snug text-ink hover:text-primary">${esc(j.t)}</a>
      <div class="mt-2 flex flex-wrap gap-1.5 text-[12px]">
        ${daysChip(j.last)}
        ${j.e.maxAge !== undefined ? `<span class="chip bg-sunk text-ink">🎂 ${t(`Age ${v.age} · max ${v.max}`, `Umar ${v.age} · max ${v.max}`)}</span>` : ''}
        ${j.e.qual !== undefined ? `<span class="chip bg-sunk text-ink">🎓 ${qualLabel(j.e.qual)}</span>` : ''}
        ${j.e.state ? `<span class="chip ${mine(j) ? 'bg-sunk text-ink' : 'bg-accent text-ink'}">📍 ${esc(j.e.state)}${mine(j) ? '' : t(' · domicile rules may apply', ' · domicile rule check karo')}</span>` : ''}
      </div>
      ${v.ok ? '' : `<ul class="mt-2 space-y-0.5 text-[13px] text-danger">${reasons(v, j.e).map((r) => `<li>✗ ${r}</li>`).join('')}</ul>`}
    </li>`;
  const n = ok.length;
  box.innerHTML = `
    <div class="card relative overflow-hidden p-5 text-center sm:p-6" data-elig-summary>
      <div class="mesh opacity-40" aria-hidden="true"></div>
      <p class="relative text-4xl">${n ? '🎉' : '🔍'}</p>
      <h2 class="relative mt-2 text-2xl tracking-[-.04em] sm:text-3xl">${n
        ? t(`You can apply for <span class="grad-text">${n} Sarkari job${n > 1 ? 's' : ''}</span> right now`, `Aap abhi <span class="grad-text">${n} sarkari naukri</span> ke liye apply kar sakte ho!`)
        : t('No open form matches you yet', 'Abhi koi open form match nahi hua')}</h2>
      <p class="relative mt-2 text-sm text-mute">${n
        ? t('Sorted by last date. Apply before the deadline!', 'Last date ke hisaab se lagaye hain. Deadline se pehle apply karo!')
        : t('New jobs come daily. Your details are saved: we’ll show your matches on the home page every visit.', 'Roz nayi vacancy aati hai. Details save ho gayi: home page pe har baar aapke match dikhenge.')}</p>
      <div class="relative mt-4 flex flex-wrap justify-center gap-2">
        <a href="#elig-form" class="btn-ghost h-9">✏️ ${t('Edit details', 'Details badlo')}</a>
        <a target="_blank" rel="noopener" class="btn-ghost h-9" href="https://wa.me/?text=${encodeURIComponent(`Kaun si Sarkari Naukri ke liye eligible ho? 10 second me check karo 👉 ${location.origin}${location.pathname}`)}">💬 ${t('Share on WhatsApp', 'WhatsApp pe bhejo')}</a>
      </div>
    </div>
    ${n ? `<ul class="grid gap-3 sm:grid-cols-2">${ok.map(card).join('')}</ul>` : ''}
    ${no.length ? `<details class="card overflow-hidden"><summary class="cursor-pointer px-4 py-3 text-sm font-semibold text-ink">${t(`Not eligible (${no.length}) — see why`, `Eligible nahi (${no.length}) — kyun, dekho`)}</summary><ul class="grid gap-3 p-3 sm:grid-cols-2">${no.map(card).join('')}</ul></details>` : ''}
    <p class="text-xs leading-5 text-mute">${t('⚠️ Uses standard central govt age relaxation (OBC +3, SC/ST +5, PwD +10). State rules and exact eligibility can differ: always confirm in the official notification.', '⚠️ Central govt ki standard age chhoot lagayi hai (OBC +3, SC/ST +5, PwD +10). State ke rule alag ho sakte hain: official notification zaroor check karo.')}</p>`;
  box.hidden = false;
}

/* ---------- Home: personalised count ---------- */
function renderCount(el: HTMLElement, jobs: Job[], p: Profile) {
  const n = jobs.filter((j) => check(j.e, p).ok).length;
  el.innerHTML = n
    ? t(`✅ <b>${n} open job${n > 1 ? 's' : ''}</b> match your profile`, `✅ <b>${n} open naukri</b> aapke profile se match`) + ` <a class="underline" href="${el.dataset.eligCount}?${params(p)}">${t('View', 'Dekho')} →</a>`
    : t('No new match yet. Check again tomorrow!', 'Abhi koi naya match nahi. Kal fir dekhna!');
  el.hidden = false;
}

/* ---------- Post page: verdict for this job ---------- */
function renderPost(box: HTMLElement, p: Profile) {
  const e: Elig = JSON.parse(box.dataset.eligPost!);
  const v = check(e, p);
  const out = box.querySelector<HTMLElement>('[data-elig-verdict]')!;
  out.innerHTML = v.ok
    ? `<p class="text-lg font-semibold text-success">✅ ${t('Yes! You are eligible for this post', 'Haan! Aap is post ke liye eligible ho')}</p>
       <p class="mt-1 text-sm">${t(`Your age on ${dmy(e.asOn)}: <b>${v.age}</b>${v.max !== undefined ? ` (limit ${v.max})` : ''}. Apply before the last date.`, `${dmy(e.asOn)} ko aapki umar: <b>${v.age}</b>${v.max !== undefined ? ` (limit ${v.max})` : ''}. Last date se pehle apply karo.`)}</p>`
    : `<p class="text-lg font-semibold text-danger">❌ ${t('Not eligible for this post', 'Is post ke liye eligible nahi')}</p>
       <ul class="mt-1 space-y-0.5 text-sm">${reasons(v, e).map((r) => `<li>• ${r}</li>`).join('')}</ul>`;
  out.insertAdjacentHTML('beforeend', `<a href="/govt-job-eligibility-checker/?${params(p)}" class="mt-3 inline-block text-sm font-semibold text-primary underline">${t('See all jobs you can apply for →', 'Aap kin-kin naukri ke liye eligible ho, dekho →')}</a>`);
  out.hidden = false;
  box.querySelector<HTMLElement>('[data-elig-edit]')!.hidden = false;
  box.querySelector('form')!.hidden = true;
}

/* ---------- Wire up ---------- */
const jobs: Job[] = JSON.parse(document.getElementById('elig-data')?.textContent || '[]');
let profile = load();
const results = document.querySelector<HTMLElement>('[data-elig-results]');
const count = document.querySelector<HTMLElement>('[data-elig-count]');
const post = document.querySelector<HTMLElement>('[data-elig-post]');

document.querySelectorAll<HTMLFormElement>('[data-elig-form]').forEach((f) => {
  if (profile) fill(f, profile);
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    profile = readForm(f, profile);
    save(profile);
    if (f.dataset.go) { location.href = `${f.dataset.go}?${params(profile)}`; return; }
    if (results) {
      renderResults(results, jobs, profile);
      history.replaceState(null, '', `?${params(profile)}`);
      results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (post) renderPost(post, profile);
    if (count) renderCount(count, jobs, profile);
  });
});
post?.querySelector('[data-elig-edit]')?.addEventListener('click', () => {
  post.querySelector('form')!.hidden = false;
  post.querySelector<HTMLElement>('[data-elig-verdict]')!.hidden = true;
  post.querySelector<HTMLElement>('[data-elig-edit]')!.hidden = true;
});

if (profile) {
  if (results) renderResults(results, jobs, profile);
  if (count) renderCount(count, jobs, profile);
  if (post) renderPost(post, profile);
}
