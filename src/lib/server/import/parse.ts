// Turns any source post (rojgarresult / sarkariresult style) into plain fact tables — no DOM, streamed.
// Layout-agnostic: facts are found in three shapes and all end up as { head, rows } tables:
//   1. tables whose first row is one cell = heading      (rojgarresult: "Important Dates" table)
//   2. heading + list items "Label : Value"              (sarkariresult: <h3>Important Dates</h3><ul><li>…)
//   3. table cells that hold their own heading + list    (two boxes side by side in one table row)
// so a redesign of their pages rarely breaks anything.

export type FactTable = { head: string; rows: string[][] };
export type Parsed = { tables: FactTable[]; links: { label: string; url: string }[] };

type Ev = { o: string; href?: string } | { c: string } | { s: string };
type Cell = { text: string; links: string[]; heads: string[]; lis: Li[]; th: boolean };
type Li = { text: string; links: string[] };
type TableCtx = { rows: Cell[][]; head: string };

const TAGS = 'table,tr,td,th,li,h1,h2,h3,h4,h5,h6,p,br,a,script,style,noscript,svg,del,s,strike';
const HEAD = /^h[1-6]$/;

export const ent = (s: string) =>
  s.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;|&#038;/g, '&').replace(/&#8211;|&ndash;/g, '–').replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&#8220;|&#8221;|&#8243;|&quot;|&ldquo;|&rdquo;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#8377;/g, '₹')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));

const squash = (s: string) => ent(s).replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();

/** "Label : Value" → [label, value] (first colon only, so times like 10:00 AM stay in the value). */
export function pair(text: string): [string, string] | null {
  const t = squash(text).replace(/\n/g, ' ');
  const m = t.match(/^([^:：]{2,90}?)\s*[:：]\s*(.+)$/);
  if (!m) return null;
  const label = m[1].replace(/^for\s+/i, '').trim();
  const value = m[2].trim();
  return label && value ? [label, value] : null;
}

/** Only the part of a full HTML page that can hold the post (drops <head>, footer and comments). */
export function articleOnly(html: string) {
  let s = html;
  const b = s.search(/<body[\s>]/i);
  if (b > 0) s = s.slice(b);
  const end = s.search(/<footer[\s>]|id=["'](comments|respond)["']|class=["'][^"']*\bsite-footer\b/i);
  return end > 0 ? s.slice(0, end) : s;
}

export async function parseFacts(html: string): Promise<Parsed> {
  const evs: Ev[] = [];
  await new HTMLRewriter()
    .on(TAGS, {
      element(el) {
        const tag = el.tagName.toLowerCase();
        evs.push(tag === 'a' ? { o: tag, href: ent((el.getAttribute('href') || '').trim()) } : { o: tag });
        if (tag !== 'br') try { el.onEndTag(() => { evs.push({ c: tag }); }); } catch { evs.push({ c: tag }); } // self-closing: ends at once
      },
    })
    .onDocument({ text(t) { if (t.text) evs.push({ s: t.text }); } })
    .transform(new Response(html))
    .arrayBuffer();

  const tables: FactTable[] = [];
  const links: Parsed['links'] = [];
  const stack: TableCtx[] = [];
  let cell: Cell | null = null;
  const cellStack: (Cell | null)[] = [];
  const lis: Li[] = []; // open list items (innermost last)
  let head: string | null = null; // open heading text
  let skip = 0;
  // headings + lists outside tables
  let looseHead = '';
  let loose: FactTable | null = null;
  let anchor: { text: string; href: string } | null = null;
  // a paragraph outside tables/lists: "Last Date: 28 October 2026" lines under a heading (sarkaridisha)
  let para: string | null = null;

  const linkOf = (label: string, urls: string[]) => { for (const u of urls) links.push({ label: squash(label).replace(/\n/g, ' '), url: u }); };
  const addLoose = (p: [string, string]) => {
    if (!loose || loose.head !== looseHead) { loose = { head: looseHead, rows: [] }; tables.push(loose); }
    loose.rows.push(p);
  };
  const closeLi = (li: Li, owner: Cell | null) => {
    const text = squash(li.text);
    if (!text) return;
    if (owner) { owner.lis.push({ text, links: li.links }); return; }
    const p = pair(text);
    if (p) addLoose(p);
    if (li.links.length) linkOf(p ? p[0] : text, li.links);
  };
  // only short "Label: Value" lines under a heading count — prose ("Note: this is a short detail …") does not
  const closePara = (text: string) => {
    if (!looseHead) return;
    for (const line of squash(text).split('\n')) {
      const p = pair(line);
      if (p && p[0].length <= 60 && p[1].length <= 200 && !/[.!?]\s/.test(p[0])) addLoose(p);
    }
  };

  for (const e of evs) {
    if ('o' in e) {
      const t = e.o;
      if (t === 'script' || t === 'style' || t === 'noscript' || t === 'svg' || t === 'del' || t === 's' || t === 'strike') { skip++; continue; }
      if (skip) continue;
      if (para !== null && (t === 'table' || HEAD.test(t))) { closePara(para); para = null; }
      if (t === 'table') {
        // a top-level table takes the heading written just above it (freejobalert: <h2>Important Dates</h2><table>)
        const top = !cell && !stack.length;
        stack.push({ rows: [], head: top ? looseHead : '' });
        if (top) looseHead = '';
        cellStack.push(cell);
        cell = null;
      }
      else if (t === 'tr') stack.at(-1)?.rows.push([]);
      else if (t === 'td' || t === 'th') {
        const row = stack.at(-1)?.rows.at(-1);
        if (row) { cell = { text: '', links: [], heads: [], lis: [], th: t === 'th' }; row.push(cell); }
      } else if (t === 'li') lis.push({ text: '', links: [] });
      else if (HEAD.test(t)) head = '';
      else if (t === 'br' || t === 'p') {
        if (cell) cell.text += '\n';
        if (lis.length) lis[lis.length - 1].text += ' ';
        else if (!cell && head === null) { if (t === 'p') { if (para !== null) closePara(para); para = ''; } else if (para !== null) para += '\n'; }
      }
      // an "Important Links" box made of plain links (no list, no table)
      else if (t === 'a' && e.href && !e.href.startsWith('#') && !lis.length && !cell && /link/i.test(looseHead)) anchor = { text: '', href: e.href };
      else if (t === 'a' && e.href && !e.href.startsWith('#')) {
        if (lis.length) lis[lis.length - 1].links.push(e.href);
        else if (cell) cell.links.push(e.href);
      }
    } else if ('c' in e) {
      const t = e.c;
      if (t === 'script' || t === 'style' || t === 'noscript' || t === 'svg' || t === 'del' || t === 's' || t === 'strike') { skip = Math.max(0, skip - 1); continue; }
      if (skip) continue;
      if (t === 'li') { const li = lis.pop(); if (li) closeLi(li, cell); if (cell) cell.text += '\n'; }
      else if (HEAD.test(t)) {
        const h = squash(head || '').replace(/\n/g, ' ');
        head = null;
        if (h) { if (cell) cell.heads.push(h); else { looseHead = h; loose = null; } }
        if (cell) cell.text += '\n';
      } else if (t === 'p') { if (cell) cell.text += '\n'; if (para !== null) { closePara(para); para = null; } }
      else if (t === 'a') { if (anchor) { linkOf(anchor.text, [anchor.href]); anchor = null; } }
      else if (t === 'td' || t === 'th') {
        // a cell's own links (outside list items) belong to it; list-item links were added already
        cell = null;
      } else if (t === 'table') {
        const ctx = stack.pop();
        cell = cellStack.pop() ?? null;
        if (ctx) flushTable(ctx, tables, linkOf);
      }
    } else if (!skip) {
      if (head !== null) head += e.s;
      if (anchor) anchor.text += e.s;
      if (para !== null && !lis.length && !cell && head === null) para += e.s;
      if (lis.length) lis[lis.length - 1].text += e.s;
      if (cell) cell.text += e.s;
    }
  }
  if (para !== null) closePara(para);
  return { tables: tables.filter((t) => t.rows.length || t.head), links };
}

/** One HTML table → one or more fact tables (a one-cell row starts a new section). */
function flushTable(ctx: TableCtx, out: FactTable[], linkOf: (label: string, urls: string[]) => void) {
  let cur: FactTable | null = null;
  const pairsOf = (c: Cell) => c.lis.map((l) => pair(l.text)).filter((p): p is [string, string] => !!p);
  const liLinks = (c: Cell) => { for (const l of c.lis) if (l.links.length) linkOf(pair(l.text)?.[0] || l.text, l.links); };
  for (const raw of ctx.rows) {
    const cells = raw.filter((c) => squash(c.text) || c.links.length || c.lis.length);
    if (!cells.length) continue;
    if (cells.length === 1) {
      const c = cells[0];
      const pairs = pairsOf(c);
      const text = squash(c.text);
      // a title block with several headings (org name, post name …): keep each heading on its own
      if (!pairs.length && c.heads.length > 1) for (const h of c.heads.slice(0, -1)) out.push({ head: h, rows: [] });
      cur = { head: (pairs.length ? c.heads.join(' ') : c.heads.at(-1)) || (pairs.length ? '' : text.split('\n')[0]), rows: pairs };
      out.push(cur);
      liLinks(c);
      if (c.links.length) linkOf(text.split('\n')[0], c.links);
      continue;
    }
    if (cells.some((c) => c.heads.length && c.lis.length)) {
      // boxes side by side: every cell is its own section
      for (const c of cells) { out.push({ head: c.heads.join(' '), rows: pairsOf(c) }); liLinks(c); }
      cur = null;
      continue;
    }
    // boxes side by side written as plain lines: "Application Start: 27 Dec\nLast Date: 25 Feb" | "General: ₹100\n…"
    // (sarkariresult.com.im) — the row above holds the box titles
    const lines = cells.map((c) => squash(c.text).split('\n').map(pair).filter((p): p is [string, string] => !!p));
    if (cells.length >= 2 && lines.every((l) => l.length >= 2)) {
      const titles = cur && cur.rows.at(-1)?.length === cells.length ? cur.rows.pop()! : [];
      lines.forEach((rows, i) => out.push({ head: titles[i] || '', rows }));
      cells.forEach(liLinks);
      cur = null;
      continue;
    }
    // column titles ("Event | Date") of a two-column table with a heading above it are not a fact
    if (!cur && ctx.head && cells.length === 2 && cells.every((c) => c.th) && /^(dates?|details?|amount|fees?|value|info(rmation)?|particulars|description)$/i.test(squash(cells[1].text))) { cur = { head: ctx.head, rows: [] }; out.push(cur); continue; }
    if (!cur) { cur = { head: ctx.head, rows: [] }; out.push(cur); }
    cur.rows.push(cells.map((c) => squash(c.text)));
    // label = nearest cell before the link that has words: "07/10/2026 | Apply Online Form | Click Here" (sarkaridisha)
    const words = (c: Cell) => !c.links.length && /\p{L}{3}/u.test(squash(c.text));
    cells.slice(1).forEach((c, i) => {
      if (c.links.length) linkOf(squash((cells.slice(0, i + 1).reverse().find(words) || cells[0]).text).replace(/\n/g, ' '), c.links);
      liLinks(c);
    });
    liLinks(cells[0]);
  }
}
