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

export const plain = (s: string) => (s || '').replace(/\*\*|==|!!|\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
