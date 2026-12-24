import guestsData from '../data/guests.json';
import { topics, columns, site } from '../lib/data.mjs';
import { guestPages, guestPath } from '../lib/guests.mjs';

export function GET() {
  const latestColumnDate = columns.map((c) => c.dateModifiedIso).filter(Boolean).sort().at(-1);
  const entries = [
    { path: '/' },
    { path: '/topics.html' },
    { path: '/faq.html' },
    { path: '/archives.html' },
    { path: '/guests.html' },
    { path: '/column.html', lastmod: latestColumnDate },
    ...guestPages(guestsData).map((g) => ({ path: guestPath(g), lastmod: g.page.updatedAt })),
    ...topics.map((t) => ({ path: `/topics/${t.slug}.html` })),
    ...columns.map((c) => ({ path: `/column/${c.slug}.html`, lastmod: c.dateModifiedIso })),
  ];
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    entries
      .map(
        (entry) =>
          '<url><loc>' +
          new URL(entry.path, site.site).href +
          '</loc>' +
          (entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : '') +
          '</url>'
      )
      .join('') +
    '</urlset>';
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
