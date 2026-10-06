import type { APIRoute } from 'astro';

// Every bot gets the same rules. A bot that matches its own group ignores the
// `*` group, so each group repeats the Disallow lines (keeps /admin + /api/ shut).
const RULES = ['Allow: /', 'Disallow: /admin', 'Disallow: /api/'];

// Search engines, AI search/chat assistants and link-preview bots, all welcome.
const BOTS: [string, string[]][] = [
  ['Google / Gemini', ['Googlebot', 'Googlebot-Image', 'Googlebot-News', 'Google-Extended']],
  ['Microsoft Bing / Copilot', ['Bingbot']],
  ['OpenAI / ChatGPT', ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User']],
  ['Anthropic / Claude', ['ClaudeBot', 'Claude-SearchBot', 'Claude-User']],
  ['Perplexity', ['PerplexityBot', 'Perplexity-User']],
  ['Apple / Siri', ['Applebot', 'Applebot-Extended']],
  ['Meta AI', ['meta-externalagent', 'meta-externalfetcher', 'FacebookBot']],
  ['DuckDuckGo', ['DuckDuckBot', 'DuckAssistBot']],
  ['Yandex', ['YandexBot']],
  ['Amazon / Alexa', ['Amazonbot']],
  ['Mistral', ['MistralAI-User']],
  ['Cohere', ['cohere-ai']],
  ['ByteDance', ['Bytespider']],
  ['Common Crawl (used by many AI models)', ['CCBot']],
  ['Other AI crawlers', ['AI2Bot', 'Diffbot', 'YouBot']],
  ['Link previews (WhatsApp, Telegram, Facebook, X, LinkedIn)', ['WhatsApp', 'TelegramBot', 'facebookexternalhit', 'Twitterbot', 'LinkedInBot']],
];

const group = (agents: string[]) => [...agents.map((a) => `User-agent: ${a}`), ...RULES].join('\n');

export const GET: APIRoute = ({ site }) =>
  new Response(
    `# robots.txt for rojgarresultjob.com
# All search engines and AI search bots are welcome to crawl.

${group(['*'])}

${BOTS.map(([name, agents]) => `# ${name}\n${group(agents)}`).join('\n\n')}

Sitemap: ${new URL('sitemap-index.xml', site)}
`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
