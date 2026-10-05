// /card/<category>/<slug>.png — auto image card for each post (built once, served free from the CDN).
import type { APIRoute } from 'astro';
import { allPosts, isPurgeable, slugOf, type Post } from '../../../lib/posts';
import { postCard } from '../../../lib/card';
import settings from '../../../content/site/settings.json';

export const prerender = true;

export async function getStaticPaths() {
  const posts = (await allPosts()).filter((p) => !isPurgeable(p));
  return posts.map((p) => ({ params: { category: p.data.category, slug: slugOf(p) }, props: { post: p } }));
}

export const GET: APIRoute = async ({ props }) => {
  const { post } = props as { post: Post };
  const png = await postCard(post.data as any, settings.domain, settings.siteName);
  return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
};
