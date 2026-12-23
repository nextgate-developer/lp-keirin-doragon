// 検索エンジン・AI検索向けの構造化データ（Organization / WebSite）を組み立てる純関数。
// 屋号（name）と会社名（legalName）を分け、sameAs は追跡パラメータ無しの正規URLにそろえる。
export const BRAND_NAME = '競輪ドラゴン';
export const LEGAL_NAME = '株式会社ネクストゲート';
export const BRAND_ALTERNATE_NAMES = ['Keirin Dragon', 'keirindragon'];
export const BRAND_DESCRIPTION =
  '現役選手やレジェンドOBと話せる、競輪のファンサロン。グレードレース前夜のライブ配信や切り抜き動画、競輪コラムをお届けします。';
// 会員サイト（Vercel）。LPと同じ運営の本拠地として sameAs に含める。
export const MEMBER_SITE_URL = 'https://keirin-dragon.com/';

export function canonicalSameAs(rawUrl) {
  if (typeof rawUrl !== 'string' || !/^https:\/\//i.test(rawUrl)) return null;
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  url.search = '';
  url.hash = '';
  if (url.hostname === 'youtube.com') url.hostname = 'www.youtube.com';
  return url.href;
}

export function buildSameAs(urls) {
  return [...new Set([...urls, MEMBER_SITE_URL].map(canonicalSameAs).filter(Boolean))];
}

export function buildOrganizationJsonLd({ siteUrl, logoUrl, sameAsUrls }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': new URL('/#organization', siteUrl).href,
    name: BRAND_NAME,
    legalName: LEGAL_NAME,
    alternateName: BRAND_ALTERNATE_NAMES,
    description: BRAND_DESCRIPTION,
    url: siteUrl,
    logo: logoUrl,
    sameAs: buildSameAs(sameAsUrls),
  };
}

export function buildWebSiteJsonLd({ siteUrl }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': new URL('/#website', siteUrl).href,
    name: BRAND_NAME,
    alternateName: BRAND_ALTERNATE_NAMES,
    url: siteUrl,
    inLanguage: 'ja',
    publisher: { '@id': new URL('/#organization', siteUrl).href },
  };
}

// <script> 内に埋め込むため '<' をエスケープしたJSON文字列にする。
export function toJsonLdString(data) {
  return JSON.stringify(data).replaceAll('<', String.fromCharCode(92) + 'u003c');
}
