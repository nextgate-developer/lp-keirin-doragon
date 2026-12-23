import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAND_NAME, LEGAL_NAME, MEMBER_SITE_URL,
  canonicalSameAs, buildSameAs, buildOrganizationJsonLd, buildWebSiteJsonLd, toJsonLdString,
} from '../src/lib/seo-jsonld.mjs';

const siteUrl = 'https://lp.keirin-dragon.com';
const logoUrl = 'https://lp.keirin-dragon.com/assets/images/logo.webp';

test('canonicalSameAs strips tracking params and normalizes youtube host', () => {
  assert.equal(canonicalSameAs('https://youtube.com/@keirindragon?si=9NyxJmWD5sjwrU5q'), 'https://www.youtube.com/@keirindragon');
  assert.equal(canonicalSameAs('https://x.com/keirindragon?utm_source=x#top'), 'https://x.com/keirindragon');
});

test('canonicalSameAs rejects non-https, malformed and non-string values', () => {
  for (const bad of ['', 'http://x.com/a', 'javascript:alert(1)', '/relative', 'https://', null, undefined, 42]) {
    assert.equal(canonicalSameAs(bad), null, String(bad));
  }
});

test('buildSameAs dedupes, drops empties, and always includes the member site', () => {
  const list = buildSameAs(['https://x.com/keirindragon', '', undefined, 'https://x.com/keirindragon?utm=1', MEMBER_SITE_URL]);
  assert.deepEqual(list, ['https://x.com/keirindragon', MEMBER_SITE_URL]);
  assert.ok(list.every((u) => !u.includes('?')));
});

test('Organization separates brand name and legal name', () => {
  const org = buildOrganizationJsonLd({ siteUrl, logoUrl, sameAsUrls: ['https://x.com/keirindragon'] });
  assert.equal(org['@type'], 'Organization');
  assert.equal(org.name, BRAND_NAME);
  assert.equal(org.legalName, LEGAL_NAME);
  assert.ok(!org.name.includes('株式会社') && !org.name.includes('（'));
  assert.ok(org.alternateName.length >= 2 && org.description && org.logo && org.sameAs.length >= 2);
  assert.equal(org['@id'], 'https://lp.keirin-dragon.com/#organization');
});

test('WebSite points at the Organization publisher and uses https URL', () => {
  const ws = buildWebSiteJsonLd({ siteUrl });
  assert.equal(ws['@type'], 'WebSite');
  assert.equal(ws.name, BRAND_NAME);
  assert.equal(ws.url, siteUrl);
  assert.equal(ws.publisher['@id'], 'https://lp.keirin-dragon.com/#organization');
  assert.equal(ws.inLanguage, 'ja');
});

test('toJsonLdString output parses strictly and never contains a raw "<"', () => {
  const hostile = { name: '</script><script>alert(1)</script>' };
  const text = toJsonLdString(hostile);
  assert.ok(!text.includes('<'));
  assert.deepEqual(JSON.parse(text), hostile);
});

test('outward JSON-LD text has no forbidden words', () => {
  const text = JSON.stringify([
    buildOrganizationJsonLd({ siteUrl, logoUrl, sameAsUrls: [] }),
    buildWebSiteJsonLd({ siteUrl }),
  ]);
  for (const word of ['予想', '買い目', '買目', 'オンラインサロン']) assert.ok(!text.includes(word), word);
});
