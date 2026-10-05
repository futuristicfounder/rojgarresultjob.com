// Site-wide behaviour: motion system, theme, language (Google Translate), search, expiry, bookmarks.
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 1. Motion: auto-animate anything with data-anim / data-split ---------- */
function splitWords(el: HTMLElement) {
  if (el.dataset.splitDone) return;
  el.dataset.splitDone = '1';
  const walk = (node: Node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent!.split(/(\s+)/).forEach((t) => {
          if (!t) return;
          if (/^\s+$/.test(t)) return frag.append(t);
          const s = document.createElement('span');
          s.className = 'w';
          s.textContent = t;
          frag.append(s);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !(n as Element).classList.contains('w')) walk(n);
    });
  };
  walk(el);
  $$('.w', el).forEach((w, i) => w.style.setProperty('--i', String(i)));
}

$$('[data-stagger]').forEach((p) =>
  [...p.children].forEach((c, i) => {
    const el = c as HTMLElement;
    if (!el.dataset.anim) el.dataset.anim = p.getAttribute('data-stagger') || 'up';
    if (!el.style.getPropertyValue('--d')) el.style.setProperty('--d', `${Math.min(i, 14) * 60}ms`);
  }),
);
$$('[data-split]:not(.now)').forEach(splitWords);

const io = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }),
  { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
);
$$('[data-anim]:not(.in),[data-split]:not(.in)').forEach((el) => (reduce ? el.classList.add('in') : io.observe(el)));

// Cursor spotlight on .spot cards
document.addEventListener('pointermove', (e) => {
  const card = (e.target as Element)?.closest?.('.spot') as HTMLElement | null;
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', `${e.clientX - r.left}px`);
  card.style.setProperty('--my', `${e.clientY - r.top}px`);
});

// Scroll progress
const bar = $('#progress');
if (bar) {
  const onScroll = () => {
    const h = document.documentElement;
    bar.style.transform = `scaleX(${h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)})`;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ---------- 2. Theme ---------- */
$$('[data-theme-toggle]').forEach((b) =>
  b.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch {}
    };
    if (!(document as any).startViewTransition || reduce) return apply();
    // Rapid double-tap aborts the previous transition; swallow that rejection
    const t = (document as any).startViewTransition(apply);
    t.ready.catch(() => {});
    t.finished.catch(() => {});
    t.updateCallbackDone.catch(() => {});
  }),
);

/* ---------- 3. Language: Google Translate, loaded only when Hindi is chosen ---------- */
const isHindi = () => /googtrans=\/en\/hi/.test(document.cookie);
function setTransCookie(v: string | null) {
  const host = location.hostname;
  const exp = v ? '' : ';expires=Thu, 01 Jan 1970 00:00:00 GMT';
  const val = v ?? '';
  document.cookie = `googtrans=${val};path=/${exp}`;
  if (host.includes('.')) document.cookie = `googtrans=${val};path=/;domain=.${host.replace(/^www\./, '')}${exp}`;
}
function loadTranslate() {
  (window as any).googleTranslateElementInit = () =>
    new (window as any).google.translate.TranslateElement({ pageLanguage: 'en', includedLanguages: 'hi,en', autoDisplay: false }, 'google_translate_element');
  const s = document.createElement('script');
  s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
  s.async = true;
  document.head.append(s);
}
// Three options: en | hi (Google Translate, needs reload) | hg (Hinglish copy baked into the page, instant)
type Lang = 'en' | 'hi' | 'hg';
const getLang = (): Lang => (isHindi() ? 'hi' : document.documentElement.dataset.lang === 'hg' ? 'hg' : 'en');
const isHg = () => getLang() === 'hg';
// Attributes can't hold two spans, so placeholders / <option> text swap here
function applyAttrLang() {
  $$<HTMLElement>('[data-hg-ph]').forEach((el) => {
    el.dataset.enPh ??= el.getAttribute('placeholder') || '';
    el.setAttribute('placeholder', isHg() ? el.dataset.hgPh! : el.dataset.enPh);
  });
  $$<HTMLElement>('[data-hg-txt]').forEach((el) => {
    el.dataset.enTxt ??= el.textContent || '';
    el.textContent = isHg() ? el.dataset.hgTxt! : el.dataset.enTxt;
  });
  $$('[data-lang-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.langSet === getLang())));
  $$<HTMLSelectElement>('[data-lang-select]').forEach((s) => (s.value = getLang()));
}
function setLang(next: Lang) {
  const was = getLang();
  try { localStorage.setItem('lang', next); } catch {}
  if (next === 'hi') { setTransCookie('/en/hi'); return location.reload(); }
  if (was === 'hi') { setTransCookie(null); return location.reload(); }
  const root = document.documentElement;
  if (next === 'hg') { root.dataset.lang = 'hg'; root.lang = 'hi-Latn'; } else { delete root.dataset.lang; root.lang = 'en'; }
  applyAttrLang();
  renderDays();
}
if (isHindi()) { document.documentElement.lang = 'hi'; loadTranslate(); }
$$('[data-lang-set]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.langSet as Lang)));
$$<HTMLSelectElement>('[data-lang-select]').forEach((s) => s.addEventListener('change', () => setLang(s.value as Lang)));
applyAttrLang();

/* ---------- 4. Expiry: hide expired rows instantly (even before the nightly rebuild) ---------- */
const todayStr = new Date().toISOString().slice(0, 10);
$$('[data-exp]').forEach((el) => {
  if (el.dataset.exp && el.dataset.exp < todayStr) el.remove();
});
function renderDays() {
  const hg = isHg();
  $$('[data-days]').forEach((el) => {
    const d = Math.round((new Date(el.dataset.days!).getTime() - new Date(todayStr).getTime()) / 864e5);
    if (isNaN(d)) return;
    if (d < 0) { el.textContent = hg ? 'Band ho gaya' : 'Closed'; el.classList.add('opacity-60'); }
    else if (d === 0) { el.textContent = hg ? '⏰ Aaj aakhri din!' : '⏰ Last day today'; el.classList.add('blink'); }
    else if (d <= 7) el.textContent = hg ? `🔥 Sirf ${d} din bache` : `🔥 ${d} day${d > 1 ? 's' : ''} left`;
  });
}
renderDays();

/* ---------- 5. Bookmarks (saved jobs, per device) ---------- */
const BK = 'rrj-saved';
const getSaved = (): { url: string; title: string }[] => { try { return JSON.parse(localStorage.getItem(BK) || '[]'); } catch { return []; } };
const setSaved = (v: unknown) => { try { localStorage.setItem(BK, JSON.stringify(v)); } catch {} };
$$('[data-save]').forEach((b) => {
  const url = b.dataset.save!;
  const sync = () => b.setAttribute('aria-pressed', String(getSaved().some((s) => s.url === url)));
  sync();
  b.addEventListener('click', () => {
    const list = getSaved();
    const i = list.findIndex((s) => s.url === url);
    i >= 0 ? list.splice(i, 1) : list.unshift({ url, title: b.dataset.title || document.title });
    setSaved(list.slice(0, 50));
    sync();
  });
});
const savedBox = $('#saved-list');
if (savedBox) {
  const list = getSaved();
  if (list.length) {
    savedBox.closest('[hidden]')?.removeAttribute('hidden');
    savedBox.innerHTML = list.map((s) => `<li><a class="row-link block rounded-md px-3 py-2 text-sm" href="${s.url}">${s.title.replace(/</g, '&lt;')}</a></li>`).join('');
  }
}

/* ---------- 6. Share + print ---------- */
$$('[data-share]').forEach((b) =>
  b.addEventListener('click', async () => {
    const data = { title: document.title, url: location.href };
    if (navigator.share) return navigator.share(data).catch(() => {});
    await navigator.clipboard?.writeText(location.href);
    b.dataset.copied = '1';
    setTimeout(() => delete b.dataset.copied, 1500);
  }),
);
$$('[data-print]').forEach((b) => b.addEventListener('click', () => print()));

/* ---------- 7. Search (lazy-loads /search.json once) ---------- */
type Hit = { t: string; u: string; c: string; d: string; e: string };
const dlg = $<HTMLDialogElement>('#search');
if (dlg) {
  const input = $<HTMLInputElement>('#search-input', dlg)!;
  const out = $('#search-results', dlg)!;
  const filters = $('#search-filters', dlg)!;
  let data: Hit[] | null = null;
  let cat = '';
  let sel = 0;
  const cats: [string, string][] = [['', 'All'], ['latest-jobs', '💼 Jobs'], ['admit-card', '🎫 Admit Card'], ['result', '🏆 Result'], ['answer-key', '🔑 Answer Key'], ['syllabus', '📚 Syllabus']];
  filters.innerHTML = cats.map(([k, l]) => `<button type="button" data-c="${k}" class="chip border border-hairline whitespace-nowrap">${l}</button>`).join('');
  const paintFilters = () =>
    $$('button', filters).forEach((b) => {
      b.classList.toggle('!bg-primary', b.dataset.c === cat);
      b.classList.toggle('text-on-primary', b.dataset.c === cat);
    });
  filters.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    cat = b.dataset.c || '';
    paintFilters();
    render();
  });
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  function render() {
    if (!data) return;
    const q = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    // whole-word matches first ("ssc" → SSC posts before JSSC / UPSSSC), list order kept otherwise
    const words = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
    const hits = data
      .filter((h) => (!cat || h.c === cat) && (!h.e || h.e >= todayStr) && q.every((w) => h.t.toLowerCase().includes(w)))
      .map((h, i) => ({ h, i, s: q.filter((w) => words(h.t).includes(` ${w}`)).length }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.h)
      .slice(0, 40);
    sel = 0;
    out.innerHTML = hits.length
      ? hits.map((h, i) => `<li><a href="${h.u}" data-i="${i}" class="row-link flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm text-ink ${i === 0 ? 'bg-hairline-soft' : ''}"><span>${esc(h.t)}</span><span class="font-mono text-[10px] uppercase text-mute whitespace-nowrap">${h.c.replace('-', ' ')}</span></a></li>`).join('')
      : `<li class="px-3 py-10 text-center text-sm text-mute">😕 No match. Try another word.</li>`;
  }
  async function open() {
    dlg!.showModal();
    input.focus();
    paintFilters();
    if (!data) {
      out.innerHTML = '<li class="skeleton m-2 h-8 rounded"></li><li class="skeleton m-2 h-8 rounded"></li>';
      data = await fetch('/search.json').then((r) => r.json()).catch(() => []);
    }
    render();
  }
  $$('[data-search-open]').forEach((b) => b.addEventListener('click', open));
  $$('[data-search-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  dlg.addEventListener('click', (e) => e.target === dlg && dlg.close());
  input.addEventListener('input', render);
  // "/?q=ssc cgl" (Google sitelinks search box) → open search with the words filled in
  const q = new URLSearchParams(location.search).get('q');
  if (q) { input.value = q.slice(0, 80); open(); }
  input.addEventListener('keydown', (e) => {
    const links = $$<HTMLAnchorElement>('a', out);
    if (!links.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      links[sel]?.classList.remove('bg-hairline-soft');
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
      links[sel].classList.add('bg-hairline-soft');
      links[sel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') links[sel]?.click();
  });
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open(); }
    if (e.key === '/' && !(e.target as Element).closest('input,textarea')) { e.preventDefault(); open(); }
  });
}

/* ---------- Offline app (service worker) ---------- */
if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

/* ---------- Phone alerts (OneSignal) ---------- */
// SDK is loaded only when the visitor taps the bell, or if they already subscribed (keeps pages fast).
{
  const btn = document.querySelector<HTMLButtonElement>('[data-push-btn]');
  const supported = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  if (btn && supported && !import.meta.env.DEV) {
    type OS = { Notifications: { permission: boolean; requestPermission(): Promise<void> }; User: { PushSubscription: { optedIn?: boolean; optIn(): Promise<void> } } };
    const w = window as unknown as { OneSignalDeferred?: ((os: OS) => void)[] };
    let loading: Promise<OS> | null = null;
    const sdk = () =>
      (loading ??= new Promise<OS>((resolve) => {
        w.OneSignalDeferred = w.OneSignalDeferred || [];
        w.OneSignalDeferred.push(async (os: any) => {
          await os.init({ appId: btn.dataset.app, serviceWorkerPath: 'sw.js', serviceWorkerParam: { scope: '/' }, notifyButton: { enable: false }, promptOptions: { slidedown: { prompts: [] } } });
          resolve(os);
        });
        const s = document.createElement('script');
        s.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
        s.defer = true;
        document.head.append(s);
      }));
    const mark = (on: boolean) => {
      btn.querySelector('[data-push-dot]')?.toggleAttribute('hidden', on);
      btn.title = on ? 'Alerts are ON for this device' : 'Get job alerts on your phone';
      btn.classList.toggle('text-success', on);
    };
    btn.hidden = false;
    let saved = false; try { saved = localStorage.getItem('rrj-push') === '1'; } catch {}
    const on = Notification.permission === 'granted' && saved;
    mark(on);
    if (on) sdk(); // keep subscription in sync
    btn.addEventListener('click', async () => {
      if (Notification.permission === 'denied') {
        alert('Alerts are blocked in your browser. Tap the 🔒 lock icon next to the address bar → Notifications → Allow, then tap the bell again.');
        return;
      }
      btn.disabled = true;
      try {
        const os = await sdk();
        await os.Notifications.requestPermission();
        if (Notification.permission === 'granted') {
          await os.User.PushSubscription.optIn();
          try { localStorage.setItem('rrj-push', '1'); } catch {}
          mark(true);
          alert('✅ Alerts ON! You will get a notification for every new job, admit card, result and answer key.');
        }
      } catch { alert('Could not turn on alerts. Please try again.'); }
      btn.disabled = false;
    });
  }
}
