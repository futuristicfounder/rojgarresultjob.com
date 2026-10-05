// Tiny safe formatter for admin-entered text: escapes HTML, then supports
// **bold**, *italic*, [text](url), ==highlight==, !!red!!, and line breaks.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const safeUrl = (u: string) => (/^(https?:\/\/|\/|mailto:|tel:|#)/i.test(u) ? u : '#');

export function fmt(s: string) {
  return esc(s || '')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => {
      const href = safeUrl(u.replace(/&amp;/g, '&'));
      const ext = /^https?:/i.test(href);
      return `<a href="${esc(href)}" class="font-medium text-primary underline underline-offset-2"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
    })
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-ink">$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/==(.+?)==/g, '<mark class="rounded bg-accent px-1 text-on-accent">$1</mark>')
    .replace(/!!(.+?)!!/g, '<span class="font-semibold text-danger">$1</span>')
    .replace(/\n/g, '<br>');
}

/** FAQ answer for JSON-LD: <p> + only Google-allowed tags (a, strong, em, br); links made absolute. */
export function faqHtml(s: string, site: string) {
  const body = esc(plain(s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '\u0001$1\u0002$2\u0003').replace(/\*\*(.+?)\*\*/g, '\u0004$1\u0005')))
    .replace(/\u0001(.+?)\u0002(.+?)\u0003/g, (_, t, u) => {
      const href = safeUrl(u.replace(/&amp;/g, '&'));
      return href === '#' ? t : `<a href="${esc(href.startsWith('/') ? site + href : href)}">${t}</a>`;
    })
    .replace(/\u0004(.+?)\u0005/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
  return `<p>${body}</p>`;
}

export const plain =(s: string) => (s || '').replace(/\*\*|==|!!|\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

/** "5 Oct, 7:09 PM" in Indian time for the moment a post went live; '' if unknown. */
export function liveStamp(iso?: string) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return '';
  const o = { timeZone: 'Asia/Kolkata' } as const;
  const day = new Date(t).toLocaleDateString('en-GB', { ...o, day: 'numeric', month: 'short' });
  const time = new Date(t).toLocaleTimeString('en-US', { ...o, hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
}
