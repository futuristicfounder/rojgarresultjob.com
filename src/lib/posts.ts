import { getCollection, type CollectionEntry } from 'astro:content';
import settings from '../content/site/settings.json';
import type { CategoryKey } from './categories';

export type Post = CollectionEntry<'posts'>;

/** slug = file name without folder/extension */
export const slugOf = (p: Post) => p.id.split('/').pop()!;
/** Page address — always with the trailing slash the page really lives at (no redirect hop for Google). */
export const urlOf = (p: Post) => `/${p.data.category}/${slugOf(p)}/`;

const DAY = 86_400_000;
// India date (IST), same as the admin and nightly cleanup
const today = () => new Date(new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)).getTime();

export function isExpired(p: Post, now = today()) {
  const e = p.data.expiryDate;
  return !!e && new Date(e).getTime() < now;
}

/** True when an expired post is past its retention window (cron deletes these). */
export function isPurgeable(p: Post, now = today()) {
  const days = (settings.retention as Record<string, number>)[p.data.category] ?? 7;
  if (days < 0 || !p.data.expiryDate) return false;
  return new Date(p.data.expiryDate).getTime() + days * DAY < now;
}

/** Newest first: latest day (update or publish), then the exact moment it went live.
 *  Dates are day-only, so without liveAt same-day posts fell back to A→Z order. */
export const newestFirst = (a: Post, b: Post) =>
  (b.data.updateDate || b.data.publishDate).localeCompare(a.data.updateDate || a.data.publishDate) ||
  (b.data.liveAt || '').localeCompare(a.data.liveAt || '');

/** All published posts, newest first. Expired ones included (rendered as archived page). */
export async function allPosts() {
  const list = await getCollection('posts', (p) => p.data.status === 'published');
  return list.sort(newestFirst);
}

/** Posts that should appear in lists / home / sitemap. */
export async function livePosts(category?: CategoryKey) {
  return (await allPosts()).filter((p) => !isExpired(p) && (!category || p.data.category === category));
}

export function fmtDate(s: string) {
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

/** days until a YYYY-MM-DD date (negative = past); null if not a date */
export function daysLeft(s: string, now = today()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return Math.round((new Date(s).getTime() - now) / DAY);
}

export const isNew = (p: Post, now = today()) =>
  now - new Date(p.data.updateDate || p.data.publishDate).getTime() <= 2 * DAY;

export { settings };
