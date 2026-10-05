// Google for Jobs: builds the JobPosting JSON-LD for ONE job page (never used on list pages).
// Spec: https://developers.google.com/search/docs/appearance/structured-data/job-posting
import type { Post } from './posts';
import { plain } from './format';
import { orgFromTitle } from './server/import/build';

/** Hiring body for the schema: the post's own field, else the board named in the title ('' = no JobPosting). */
export const orgOf = (d: Post['data']) => d.org || orgFromTitle(d.title);

const esc = (s: string) => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Post content → simple HTML Google accepts (<p>, <h3>, <ul>, <li>). */
function descriptionHtml(d: Post['data']) {
  const out: string[] = [];
  if (d.shortDesc) out.push(`<p>${esc(d.shortDesc)}</p>`);
  for (const b of d.blocks) {
    if (b.title) out.push(`<h3>${esc(b.title)}</h3>`);
    if (b.type === 'text' || b.type === 'notice') out.push(...b.body.split(/\n{2,}/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`));
    if (b.type === 'list' || b.type === 'steps') out.push(`<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`);
    if (b.type === 'table') {
      const rows = b.rows.filter((r) => r.some(Boolean)).map((r) => r.map((c) => c.replace(/^#/, '')).filter(Boolean).map(esc).join(': '));
      if (rows.length) out.push(`<ul>${rows.map((r) => `<li>${r}</li>`).join('')}</ul>`);
    }
  }
  return out.join('') || `<p>${esc(d.title)}</p>`;
}

export function jobPosting(post: Post, site: string) {
  const d = post.data;
  const org = orgOf(d);
  const j = d.job ?? ({} as NonNullable<typeof d.job>);
  const abs = (u: string) => (u && u.startsWith('/') ? site + u : u);
  const openings = parseInt(d.vacancy.replace(/\D/g, '')) || undefined;

  return {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: d.title.replace(/\s*(online form|notification|apply online|recruitment)\s*\d{4}.*$/i, '').trim() || d.title,
    description: descriptionHtml(d),
    datePosted: d.publishDate,
    ...(d.expiryDate && { validThrough: `${d.expiryDate}T23:59:59+05:30` }),
    employmentType: j.employmentType || 'FULL_TIME',
    hiringOrganization: {
      '@type': 'Organization',
      name: org,
      ...(j.orgUrl && { sameAs: j.orgUrl }),
      ...(j.orgLogo && { logo: abs(j.orgLogo) }),
    },
    // Govt jobs are on-site; empty state = All-India recruitment
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        ...(j.city && { addressLocality: j.city }),
        addressRegion: j.state || 'All India',
        addressCountry: 'IN',
      },
    },
    ...(j.salaryMin && {
      baseSalary: {
        '@type': 'MonetaryAmount',
        currency: 'INR',
        value: {
          '@type': 'QuantitativeValue',
          ...(j.salaryMax && j.salaryMax > j.salaryMin ? { minValue: j.salaryMin, maxValue: j.salaryMax } : { value: j.salaryMin }),
          unitText: j.salaryUnit || 'MONTH',
        },
      },
    }),
    // Candidates apply on the official portal, not on our site — claiming true would violate Google's policy
    directApply: false,
    ...(openings && { totalJobOpenings: openings }),
    identifier: { '@type': 'PropertyValue', name: org, value: post.id },
  };
}
