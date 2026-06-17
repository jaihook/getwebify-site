#!/usr/bin/env node
/**
 * Blog cover image fetcher — pulls royalty-free images from Unsplash, uploads them
 * to Sanity, and sets each post's coverImage + photographer attribution.
 *
 * Usage:
 *   npm run blog-images                      # only posts missing a coverImage (dry-safe write)
 *   npm run blog-images -- --dry             # show chosen images, write nothing
 *   npm run blog-images -- --force           # re-fetch images for ALL posts
 *   npm run blog-images -- --post <slug>     # target a single post by slug
 *   npm run blog-images -- --limit 5         # cap how many posts to process
 *
 * Requires UNSPLASH_ACCESS_KEY (unsplash.com/developers) + SANITY_API_TOKEN in .env.
 */

import { createClient } from '@sanity/client';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// ---- Load .env (script runs outside Vite, so no import.meta.env) ----
const __dir = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dir, '../../.env');
if (existsSync(envPath)) {
  readFileSync(envPath, 'utf8').split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eq = trimmed.indexOf('=');
    if (eq === -1) return;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) process.env[key] = val;
  });
}

// ---- CLI args ----
const args = process.argv.slice(2);
const flag = (f: string) => { const i = args.indexOf(f); return i !== -1 ? args[i + 1] : undefined; };
const dry = args.includes('--dry');
const force = args.includes('--force');
const onlyPost = flag('--post');
const limit = parseInt(flag('--limit') ?? '100', 10);

const UNSPLASH_KEY = process.env.UNSPLASH_ACCESS_KEY;
if (!UNSPLASH_KEY) {
  console.error('Missing UNSPLASH_ACCESS_KEY — get one at unsplash.com/developers and add to .env');
  process.exit(1);
}
if (!process.env.SANITY_API_TOKEN) {
  console.error('Missing SANITY_API_TOKEN — needed to upload assets + patch posts.');
  process.exit(1);
}

const sanity = createClient({
  projectId: process.env.PUBLIC_SANITY_PROJECT_ID ?? '',
  dataset: process.env.PUBLIC_SANITY_DATASET ?? 'production',
  apiVersion: '2024-01-01',
  token: process.env.SANITY_API_TOKEN,
  useCdn: false,
});

// ---- Per-post search-keyword overrides (slug → Unsplash query) ----
// Used when a title makes a poor image search. Falls back to deriveQuery().
const TITLE_KEYWORDS: Record<string, string> = {
  'website-cost-uk-2025': 'modern office laptop workspace',
  'do-small-businesses-need-a-website-2025': 'uk small business shopfront',
  'choosing-web-designer-oxfordshire': 'web designer working studio',
  'best-website-builders-uk-tradespeople-2025': 'tradesperson van tools uk',
  'start-web-agency-using-claude-ai-2025': 'creative agency desk team',
  'lovable-dev-review-2025': 'building website on screen',
  'idea-to-app-24-hours-lovable-dev-method': 'app development screen code',
  'build-sell-saas-app-lovable-dev-weekend': 'startup laptop coffee desk',
  '7-micro-saas-ideas-build-with-ai-no-coding': 'software dashboard laptop',
  'multiple-income-streams-ai-tools-2025': 'laptop money business desk',
  'flip-ai-built-websites-for-profit-guide': 'web design laptop workspace',
  'make-1000-month-ai-freelance-web-designer': 'freelancer laptop home office',
  'complete-ai-freelancer-stack-tools': 'desk tools workspace flatlay',
  'productise-expertise-ai-sell-digital-products': 'digital product online store',
  'claude-ai-seo-content-passive-affiliate-income': 'writing laptop content desk',
};

const STOPWORDS = new Set([
  'a','an','the','and','or','for','to','of','in','on','with','your','you','it','is','are',
  'how','what','why','do','does','can','need','best','guide','review','2025','2026','uk',
  'using','build','built','make','sell','from','that','this','step','by','complete','method',
]);
const BRANDS = new Set(['lovable','lovable.dev','claude','claude.ai','ai']);

function deriveQuery(title: string): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w) && !BRANDS.has(w));
  const top = words.slice(0, 4).join(' ').trim();
  // Bias generic results toward the brand's world.
  return top ? `${top} business website` : 'modern business website uk';
}

const UTM = 'utm_source=getwebify&utm_medium=referral';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface UnsplashPhoto {
  id: string;
  urls: { regular: string; raw: string };
  links: { download_location: string; html: string };
  user: { name: string; links: { html: string } };
}

async function pickImage(query: string): Promise<{ photo: UnsplashPhoto; buffer: Buffer } | null> {
  const searchUrl =
    `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}` +
    `&orientation=landscape&content_filter=high&per_page=10`;
  const res = await fetch(searchUrl, { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` } });
  if (!res.ok) {
    console.error(`  Unsplash search failed (${res.status}) for "${query}"`);
    return null;
  }
  const data = (await res.json()) as { results: UnsplashPhoto[] };
  if (!data.results?.length) return null;

  // Pick randomly among results for variety.
  const photo = data.results[Math.floor(Math.random() * data.results.length)];

  // Unsplash API guideline: trigger the download endpoint (don't await failure hard).
  try {
    await fetch(photo.links.download_location, { headers: { Authorization: `Client-ID ${UNSPLASH_KEY}` } });
  } catch { /* non-fatal */ }

  const imgRes = await fetch(`${photo.urls.regular}`);
  if (!imgRes.ok) return null;
  const buffer = Buffer.from(await imgRes.arrayBuffer());
  return { photo, buffer };
}

interface PostRow { _id: string; title: string; slug: string; hasImage: boolean }

async function main() {
  const filter = onlyPost
    ? `slug.current == "${onlyPost}"`
    : force
      ? 'defined(slug.current)'
      : 'defined(slug.current) && !defined(coverImage)';

  const posts: PostRow[] = await sanity.fetch(
    `*[_type == "post" && ${filter}] | order(publishedAt desc)[0...${limit}]{
      _id, title, "slug": slug.current, "hasImage": defined(coverImage)
    }`
  );

  if (!posts.length) {
    console.log('No posts to process. (Use --force to re-fetch images for all posts.)');
    return;
  }

  console.log(`\n${dry ? '[DRY RUN] ' : ''}Processing ${posts.length} post(s)\n`);
  let done = 0;

  for (const post of posts) {
    const query = TITLE_KEYWORDS[post.slug] ?? deriveQuery(post.title);
    process.stdout.write(`• ${post.title}\n  query: "${query}"\n`);

    const picked = await pickImage(query);
    if (!picked) {
      console.log('  ✗ no image found, skipping\n');
      continue;
    }
    const { photo, buffer } = picked;
    console.log(`  ✓ ${photo.user.name} — ${photo.links.html}`);

    if (dry) {
      console.log('  (dry run — not written)\n');
      done++;
      await sleep(300);
      continue;
    }

    try {
      const asset = await sanity.assets.upload('image', buffer, {
        filename: `${post.slug}.jpg`,
        contentType: 'image/jpeg',
      });
      await sanity
        .patch(post._id)
        .set({
          coverImage: { _type: 'image', asset: { _type: 'reference', _ref: asset._id } },
          coverImageCredit: {
            photographer: photo.user.name,
            photographerUrl: `${photo.user.links.html}?${UTM}`,
            source: 'Unsplash',
          },
        })
        .commit();
      console.log('  ↑ uploaded + patched\n');
      done++;
    } catch (err) {
      console.error(`  ✗ write failed: ${(err as Error).message}\n`);
    }

    await sleep(1100); // respect Unsplash demo rate limits
  }

  console.log(`Done. ${done}/${posts.length} processed${dry ? ' (dry run)' : ''}.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
