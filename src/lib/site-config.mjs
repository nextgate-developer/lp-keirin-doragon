import fs from 'node:fs';
import path from 'node:path';

let cached = null;

export function loadSiteConfig(filePath = path.resolve('site-config.js')) {
  if (cached && filePath === path.resolve('site-config.js')) return cached;
  const text = fs.readFileSync(filePath, 'utf8');
  const match = text.match(/window\.KD_LP_CONFIG\s*=\s*(\{[\s\S]*?\})\s*;/);
  if (!match) throw new Error('Could not parse window.KD_LP_CONFIG from site-config.js');
  const config = JSON.parse(match[1]);
  if (filePath === path.resolve('site-config.js')) cached = config;
  return config;
}

export function withUtm(rawUrl, { source, content }) {
  const url = new URL(rawUrl, 'https://lp.keirin-dragon.com');
  if (source) url.searchParams.set('utm_source', source);
  if (content) url.searchParams.set('utm_content', content);
  return /^https?:\/\//i.test(rawUrl) ? url.href : url.pathname + url.search + url.hash;
}
