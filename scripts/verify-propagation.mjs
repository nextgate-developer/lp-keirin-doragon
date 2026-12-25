// Modify only a disposable copy: never touch the editing data or the normal dist.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { topics, columns } from '../src/lib/data-node.mjs';
fs.mkdirSync('test-results',{recursive:true});
const fixture=fs.mkdtempSync(path.resolve('test-results/propagation-'));
const data=path.join(fixture,'data'),output=path.join(fixture,'dist');
fs.cpSync('src/data',data,{recursive:true});
const topic=structuredClone(topics[0]);
// Make the fixture visible on the homepage even when the real topic is no longer featured.
topic.featuredOrder=Math.max(0,...topics.map(t=>t.featuredOrder||0))+1;
const day=topic.sessions[0].startsAt.slice(0,10);
topic.sessions[0].startsAt=day+'T20:15:00+09:00';
topic.sessions[0].endsAt=day+'T21:15:00+09:00';
topic.sessions[0].guest='日程同期検証ゲスト';
fs.writeFileSync(path.join(data,'topics',topic.slug+'.json'),JSON.stringify(topic,null,2));
fs.writeFileSync(path.join(data,'archives.json'),JSON.stringify([{id:'verification-video',title:'公開動画の生成検証',publishedAt:'2026-10-06',videoUrl:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',description:'テスト専用・公開しない'}]));
// Verify that a 出来事 column appears on the homepage (top 3 newsColumns) & top of /column.html even after 3+ real 読み物 columns exist.
const latestColMs=Math.max(Date.parse('2026-12-08T00:00:00Z'),...columns.map(c=>Date.parse((c.publishedAt||c.updatedAt||c.fileDate||'2026-12-08')+'T00:00:00Z')).filter(Number.isFinite));
const sampleNewsDate=new Date(latestColMs+86400000).toISOString().slice(0,10);
fs.mkdirSync(path.join(data,'columns'),{recursive:true});
fs.writeFileSync(path.join(data,'columns',`${sampleNewsDate}-sample-news.md`),[
  '---',
  '種類: 出来事',
  '題: 試しの出来事記事テスト',
  '説明文: トップ表示と一覧表示の切り替えを確認するテスト記事です。',
  '狙う言葉: テスト',
  `公開日: ${sampleNewsDate}`,
  `更新日: ${sampleNewsDate}`,
  '書いた人: 競輪ドラゴン編集部（株式会社ネクストゲート）',
  '確かめた人: テスト',
  '出どころ: KEIRIN.JP https://keirin.jp/',
  '---',
  '',
  '## テスト見出し',
  '',
  '出来事の記事がトップに表示されるかを確認します。',
].join('\n'),'utf8');
const result=spawnSync(process.execPath,['node_modules/astro/bin/astro.mjs','build'],{env:{...process.env,ASTRO_TELEMETRY_DISABLED:'1',KD_DATA_DIR:data,KD_BUILD_DIR:output},encoding:'utf8'});
if(result.status!==0)throw new Error(result.error?.message||result.stdout+'\n'+result.stderr);
const read=route=>load(fs.readFileSync(path.join(output,route),'utf8'));
const home=read('index.html'),list=read('topics.html'),detail=read('topics/'+topic.slug+'.html');
assert.ok(home(`.topic-teasers a[href="/topics/${topic.slug}.html"]`).text().includes('20:15頃〜21:15頃'));
const countdown=JSON.parse(home('#kd-sessions-data').text());
assert.equal(countdown[0].start,Date.parse(topic.sessions[0].startsAt));
assert.equal(countdown[0].end,Date.parse(topic.sessions[0].endsAt));
const card=list('[data-topic-card]').filter((_,el)=>list(el).find('h2 a').attr('href')==='/topics/'+topic.slug+'.html');
assert.ok(card.text().includes('20:15頃〜21:15頃'));
assert.ok(card.attr('data-search').includes('日程同期検証ゲスト'));
assert.ok(detail('.broadcast-schedule li').first().text().includes('20:15頃〜21:15頃'));
assert.ok(detail('.broadcast-schedule li').first().text().includes('日程同期検証ゲスト'));
const archive=read('archives.html');
assert.equal(archive('.archive-grid').length,1);
assert.equal(archive('.archive-card').length,1);
assert.equal(archive('.archive-empty').length,0);
assert.equal(archive('[data-archive-count]').text(),'1本の公開動画');
assert.equal(archive('.archive-player iframe').length,0);
assert.equal(archive('.archive-grid [data-archive-player-src]').attr('data-archive-player-src'),'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=0&rel=0');
assert.equal(home('[data-home-column="sample-news"]').length,1,'出来事 column must appear on homepage');
assert.equal(home('[data-home-column="gp-winners"]').length,0,'データ column must not appear on homepage');
const colListOut=read('column.html');
assert.equal(colListOut('.column-news-section [data-column-card="sample-news"]').length,1,'出来事 column must appear at top of column list');
assert.equal(colListOut('.column-data-section [data-column-card="gp-winners"]').length,1,'データ column must appear in data section of column list');
const sitemapOut=fs.readFileSync(path.join(output,'sitemap.xml'),'utf8');
assert.ok(sitemapOut.includes(`/column/sample-news.html</loc><lastmod>${sampleNewsDate}</lastmod>`),'sitemap must include sample-news with lastmod');
assert.ok(sitemapOut.includes('/column/gp-winners.html</loc><lastmod>'),'sitemap must include gp-winners with lastmod');
fs.writeFileSync('test-results/propagation-latest.json',JSON.stringify({output}));
assert.deepEqual(JSON.parse(fs.readFileSync('src/data/topics/'+topic.slug+'.json','utf8')),topics[0]);
console.log('One-session change propagated to homepage, countdown, list, detail and search. Nonempty archive generation passed. Source data unchanged.');
