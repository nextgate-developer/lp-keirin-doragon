// dist/ 全体のSEO監査：JSON-LD厳密パース・禁止語・title/description重複・canonical/robots/sitemap整合。
// 使い方: npm run build の後に `node scripts/seo-audit.mjs`
import fs from 'node:fs';
import path from 'node:path';
import { load } from 'cheerio';
import { XMLParser } from 'fast-xml-parser';
import { site } from '../src/lib/data-node.mjs';

const errors = [];
const fail = (msg) => errors.push(msg);
const FORBIDDEN = ['予想', '買い目', '買目', 'オンラインサロン'];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === 'assets' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]
  );
}
const htmlFiles = walk('dist').filter((f) => f.endsWith('.html'));
const pages = new Map();
let ldCount = 0;

for (const file of htmlFiles) {
  const rel = path.relative('dist', file).replaceAll('\\', '/');
  const $ = load(fs.readFileSync(file, 'utf8'));
  const robots = $('meta[name="robots"]').attr('content') || '';
  const noindex = /noindex/i.test(robots);
  const title = $('title').text().trim();
  const description = $('meta[name="description"]').attr('content') || '';
  pages.set(rel, { noindex, title, description, canonical: $('link[rel="canonical"]').attr('href') });

  // 1) JSON-LD：厳密JSONパース（構文エラー0件）
  const lds = [];
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    ldCount++;
    const raw = $(el).text();
    try { lds.push(JSON.parse(raw)); } catch (e) { fail(`${rel}: JSON-LD parse error: ${e.message}`); }
    if (raw.includes('<')) fail(`${rel}: JSON-LD contains raw "<"`);
  }
  if (rel === 'index.html') {
    const types = lds.map((x) => x['@type']);
    if (types.filter((t) => t === 'Organization').length !== 1) fail('index.html: Organization JSON-LD must appear exactly once');
    if (types.filter((t) => t === 'WebSite').length !== 1) fail('index.html: WebSite JSON-LD must appear exactly once');
    const org = lds.find((x) => x['@type'] === 'Organization');
    if (org) {
      if (org.name !== '競輪ドラゴン') fail(`index.html: Organization.name must be the brand name only (got ${org.name})`);
      if (!org.legalName) fail('index.html: Organization.legalName missing');
      for (const u of org.sameAs || []) if (!/^https:\/\//.test(u) || u.includes('?')) fail(`index.html: sameAs must be clean https URL (${u})`);
    }
  }

  // 2) 禁止語：title / description / OG / JSON-LD / 本文（script・style除く）
  const bodyClone = load(fs.readFileSync(file, 'utf8'));
  bodyClone('script:not([type="application/ld+json"]),style,noscript').remove();
  const outward = [title, description, $('meta[property="og:title"]').attr('content'), $('meta[property="og:description"]').attr('content'), bodyClone.root().text()].join('\n');
  for (const w of FORBIDDEN) if (outward.includes(w)) fail(`${rel}: forbidden word "${w}" found in outward text`);
  if (/\bG[123]\b/.test(outward.replace(/https?:\/\/\S+/g, ''))) fail(`${rel}: arabic race grade (G1/G2/G3) found; use GⅠ/GⅡ/GⅢ`);
}

// 3) sitemap / robots / canonical 整合
const sitemapXml = fs.readFileSync('dist/sitemap.xml', 'utf8');
const sm = new XMLParser().parse(sitemapXml);
const urls = [].concat(sm.urlset.url).map((u) => u.loc);
if (new Set(urls).size !== urls.length) fail('sitemap.xml: duplicate <loc>');
for (const loc of urls) {
  const u = new URL(loc);
  if (u.origin !== site.site) fail(`sitemap.xml: foreign origin ${loc}`);
  const rel = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
  const page = pages.get(rel);
  if (!page) { fail(`sitemap.xml: ${loc} has no built page`); continue; }
  if (page.noindex) fail(`sitemap.xml: ${loc} is noindex`);
  if (page.canonical !== loc) fail(`sitemap.xml: ${loc} canonical mismatch (${page.canonical})`);
}
for (const [rel, p] of pages) {
  if (rel === '404.html') continue;
  const loc = new URL(rel === 'index.html' ? '/' : '/' + rel, site.site).href;
  if (!p.noindex && !urls.includes(loc)) fail(`${rel}: indexable page missing from sitemap.xml`);
  if (p.noindex && p.canonical === loc && urls.includes(loc)) fail(`${rel}: noindex page listed in sitemap`);
}
const robotsTxt = fs.readFileSync('dist/robots.txt', 'utf8');
if (!/^User-agent: \*$/m.test(robotsTxt) || !/^Allow: \/$/m.test(robotsTxt)) fail('robots.txt: must allow all');
if (/^Disallow:\s*\/\s*$/m.test(robotsTxt)) fail('robots.txt: blanket Disallow found');
if (!robotsTxt.includes(`Sitemap: ${site.site}/sitemap.xml`)) fail('robots.txt: Sitemap line missing');

// 4) 重複：indexable ページ間で title / description の重複なし
for (const key of ['title', 'description']) {
  const seen = new Map();
  for (const [rel, p] of pages) {
    if (p.noindex || !p[key]) continue;
    if (seen.has(p[key])) fail(`duplicate ${key} on ${seen.get(p[key])} and ${rel}`);
    seen.set(p[key], rel);
  }
}

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`SEO audit OK: ${pages.size} pages, ${ldCount} JSON-LD blocks parsed, ${urls.length} sitemap URLs, forbidden words 0.`);
