import test from 'node:test';
import assert from 'node:assert/strict';
import { parseColumnMarkdown, renderMarkdown, relatedColumns, normalizeKind, cornerName } from '../src/lib/columns.mjs';
import { withUtm } from '../src/lib/site-config.mjs';
import { validateContent } from '../src/lib/validation.mjs';
import { site, topics, faq, archives, columns } from '../src/lib/data-node.mjs';

test('parseColumnMarkdown parses frontmatter, tables, and answer callout', () => {
  const md = [
    '---',
    '種類: データ',
    '題: テスト記事',
    '説明文: テストの説明です。',
    '狙う言葉: 競輪 テスト',
    '公開日:',
    '更新日: 2026-12-08',
    '書いた人: 競輪ドラゴン編集部（株式会社ネクストゲート）',
    '確かめた人:',
    '出どころ:',
    '  - KEIRIN.JP https://keirin.jp/',
    '---',
    '',
    '# テスト記事',
    '',
    '**この記事の答え**',
    '最初の答えです。',
    '',
    '| 地区 | 回数 |',
    '|---|---|',
    '| 中部 | 9 |',
  ].join('\n');

  const parsed = parseColumnMarkdown(md, '2026-12-08-sample-slug.md');
  assert.equal(parsed.slug, 'sample-slug');
  assert.equal(parsed.kind, 'データ');
  assert.equal(parsed.publishedAt, '');
  assert.equal(parsed.updatedAt, '2026-12-08');
  assert.equal(parsed.dateModifiedIso, '2026-12-08');
  assert.ok(parsed.bodyHtml.includes('class="column-answer"'));
  assert.ok(parsed.bodyHtml.includes('class="column-table-wrap"'));
  assert.ok(parsed.bodyHtml.includes('<table class="column-table">'));
  assert.ok(!parsed.bodyHtml.includes('<h1>'));
  assert.equal(parsed.ctaHeading, 'もっと深く知りたい人へ');
  assert.ok(parsed.ctaLead.includes('毎晩21:30から'));
});

test('renderMarkdown supports escaped pipes in GFM tables', () => {
  const html = renderMarkdown('| 項目 | 備考 |\n|---|---|\n| A\\|B | 値 |');
  assert.ok(html.includes('<td>A|B</td>'));
  assert.ok(html.includes('<td>値</td>'));
});

test('renderMarkdown auto-links https URLs safely and escapes raw HTML', () => {
  const html = renderMarkdown('公式 https://keirin.jp/ と <script>alert(1)</script>');
  assert.ok(html.includes('<a href="https://keirin.jp/" target="_blank" rel="noopener noreferrer">https://keirin.jp/</a>'));
  assert.ok(!html.includes('<script>'));
});

test('withUtm appends utm_source and utm_content for relative and absolute URLs', () => {
  assert.equal(withUtm('/line.html', { source: 'column', content: 'gp-winners' }), '/line.html?utm_source=column&utm_content=gp-winners');
  assert.equal(
    withUtm('https://keirin-dragon.com/', { source: 'column', content: 'gp-winners' }),
    'https://keirin-dragon.com/?utm_source=column&utm_content=gp-winners'
  );
});

test('validateContent rejects forbidden word 予想, inverted dates, and non-Roman race grades in columns', () => {
  const badWord = parseColumnMarkdown(
    '---\n種類: データ\n題: テスト\n説明文: 説明\n公開日:\n更新日: 2026-12-08\n書いた人: 編集部\n確かめた人:\n---\n\nこれは予想の記事です。',
    '2026-12-08-bad.md'
  );
  assert.throws(() => validateContent({ site, topics, faq, archives, columns: [badWord] }), /forbidden word 予想/);

  const badDates = parseColumnMarkdown(
    '---\n種類: データ\n題: テスト\n説明文: 説明\n公開日: 2026-12-10\n更新日: 2026-12-08\n書いた人: 編集部\n確かめた人:\n---\n\n本文です。',
    '2026-12-08-dates.md'
  );
  assert.throws(() => validateContent({ site, topics, faq, archives, columns: [badDates] }), /更新日 must not precede 公開日/);

  const badGrade = parseColumnMarkdown(
    '---\n種類: データ\n題: テスト\n説明文: 説明\n公開日:\n更新日: 2026-12-08\n書いた人: 編集部\n確かめた人:\n---\n\nG1を勝った選手です。',
    '2026-12-08-grade.md'
  );
  assert.throws(() => validateContent({ site, topics, faq, archives, columns: [badGrade] }), /Roman numerals/);
});

test('loaded D1 column gp-winners passes validation without forbidden words', () => {
  const d1 = columns.find((c) => c.slug === 'gp-winners');
  assert.ok(d1, 'gp-winners column must exist');
  assert.equal(d1.kind, 'データ');
  assert.match(d1.publishedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(d1.reviewer.length > 0);
  assert.ok(!d1.bodyMarkdown.includes('歴代の優勝者の一覧'));
  assert.ok(!d1.bodyMarkdown.includes('予想'));
  assert.equal(d1.ctaHeading, 'もっと深く知りたい人へ');
  assert.ok(d1.ctaLead.startsWith('競輪ドラゴンでは、グランプリを走ってきた'));
});

test('relatedColumns excludes itself and prefers shared keywords', () => {
  const mk = (slug, kind, keywords, publishedAt) => ({ slug, kind, keywords, publishedAt, title: slug });
  const a = mk('a', 'データ', '競輪 最高配当／競輪 万車券', '2026-12-10');
  const b = mk('b', '出来事', '競輪 万車券 歴代', '2026-12-01');
  const c = mk('c', 'データ', '競輪 賞金ランキング', '2026-12-09');
  const d = mk('d', '出来事', '競輪 オフ会', '2026-12-11');
  const r = relatedColumns(a, [a, b, c, d], 2);
  assert.deepEqual(r.map((x) => x.slug), ['b', 'c']);
  assert.equal(relatedColumns(a, [a]).length, 0);
});

test('every published column gets at least one related link', () => {
  if (columns.length < 2) return;
  for (const col of columns) {
    const r = relatedColumns(col, columns);
    assert.ok(r.length >= 1, col.slug);
    assert.ok(r.every((x) => x.slug !== col.slug));
  }
});

test('corner: コーナー欄が優先・出来事は読み物に入る', () => {
  assert.equal(normalizeKind('読み物コラム'), '読み物');
  assert.equal(normalizeKind('出来事'), '読み物');
  assert.equal(normalizeKind('データ'), 'データ');
  assert.equal(cornerName('読み物'), '読み物コラム');
  const md = ['---', 'コーナー: 読み物コラム', '種類: データ', '題: t', '説明文: d', '---', '', '本文'].join('\n');
  assert.equal(parseColumnMarkdown(md, '2026-12-12-x.md').kind, '読み物');
});
