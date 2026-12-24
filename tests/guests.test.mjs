import test from 'node:test';
import assert from 'node:assert/strict';
import guestsData from '../src/data/guests.json' with { type: 'json' };
import { clockLabel, guestPages, guestPath } from '../src/lib/guests.mjs';

const items = guestsData.groups.flatMap((g) => g.items);

test('guest numbers run in order without gaps', () => {
  assert.deepEqual(items.map((g) => g.no), items.map((_, i) => String(i + 1).padStart(2, '0')));
});

test('only guests with a slug and page body get a detail page', () => {
  const sample = { groups: [{ items: [{ slug: 'a', page: {} }, { slug: 'b' }, { page: {} }, {}] }] };
  assert.deepEqual(guestPages(sample).map((g) => g.slug), ['a']);
  assert.equal(guestPath({ slug: 'a' }), '/guests/a.html');
});

test('detail pages have unique slugs and jump inside the published video', () => {
  const pages = guestPages(guestsData);
  assert.equal(new Set(pages.map((g) => g.slug)).size, pages.length);
  for (const g of pages) {
    assert.match(g.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    const [, m, s] = g.page.video.duration.match(/^PT(\d+)M(\d+)S$/);
    for (const section of g.page.sections) assert.ok(section.start < Number(m) * 60 + Number(s), section.heading);
  }
});

test('clockLabel formats seconds as minutes and seconds', () => {
  assert.equal(clockLabel(874), '14:34');
  assert.equal(clockLabel(65), '1:05');
});
