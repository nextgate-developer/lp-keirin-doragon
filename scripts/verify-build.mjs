import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { topics,faq,site,featured,columns,newsColumns,dataColumns } from '../src/lib/data-node.mjs';
import guestsData from '../src/data/guests.json' with { type: 'json' };
import { guestPages } from '../src/lib/guests.mjs';
import { displayTime,sessionDay,allSessions } from '../src/lib/schedule.mjs';
const routes=['index.html','topics.html','faq.html','archives.html','guests.html',...guestPages(guestsData).map(g=>'guests/'+g.slug+'.html'),'column.html',...topics.map(t=>'topics/'+t.slug+'.html'),...columns.map(c=>'column/'+c.slug+'.html')];
{const vg=fs.readFileSync('dist/viewing-guide.html','utf8');assert.ok(vg.includes('https://keirin-dragon.com/')&&vg.includes('noindex'),'viewing-guide.html must forward to the site');}
for(const route of routes){
  const html=fs.readFileSync('dist/'+route,'utf8'),$=load(html);
  assert.ok($('h1').length||route==='index.html',route+': heading missing');
  assert.ok($('title').text().trim(),route+': title missing');
  assert.ok($('meta[name="description"]').attr('content'),route+': description missing');
  assert.equal($('link[rel="canonical"]').attr('href'),new URL(route==='index.html'?'/':'/'+route,site.site).href);
  for(const name of ['og:title','og:description','og:url','og:image'])assert.ok($(`meta[property="${name}"]`).attr('content'),route+': '+name);
  assert.equal($('meta[property="og:type"]').attr('content'),route.startsWith('column/')?'article':'website',route+': og:type mismatch');
  assert.equal($('template[data-route]').length,0,route+': legacy templates remain');
  const ids=$('[id]').toArray().map(el=>$(el).attr('id'));
  assert.equal(new Set(ids).size,ids.length,route+': duplicate HTML ids');
  assert.ok(fs.existsSync(path.join('dist',new URL($('meta[property="og:image"]').attr('content')).pathname)),route+': OGP image missing');
  for(const el of $('[srcset]').toArray())for(const item of $(el).attr('srcset').split(',')){
    const asset=item.trim().split(/\s+/)[0];
    assert.ok(fs.existsSync(path.join('dist',asset)),route+': missing responsive image '+asset);
  }
  for(const el of $('[src],a[href]').toArray()){
    const value=$(el).attr('src')||$(el).attr('href');
    assert.ok(!value.startsWith('#/'),route+': old internal link remains');
    if(!value.startsWith('/'))continue;
    const local=value.split(/[?#]/)[0];
    assert.ok(fs.existsSync(path.join('dist',local==='/'?'index.html':local)),route+': missing '+local);
  }
}
const home=load(fs.readFileSync('dist/index.html','utf8'));
const list=load(fs.readFileSync('dist/topics.html','utf8'));
assert.equal(list('[data-topic-card]').length,topics.length);
assert.deepEqual(JSON.parse(home('#kd-sessions-data').text()),allSessions(topics));
for(const topic of topics){
  const detail=load(fs.readFileSync('dist/topics/'+topic.slug+'.html','utf8'));
  const card=list(`[data-topic-card]`).filter((_,el)=>list(el).find('h2 a').attr('href')==='/topics/'+topic.slug+'.html');
  assert.equal(detail('.broadcast-schedule li').length,topic.sessions.length);
  for(const [i,s] of topic.sessions.entries()){
    const row=detail('.broadcast-schedule li').eq(i);
    assert.equal(row.find('time').attr('datetime'),sessionDay(s));assert.equal(row.find('.session-time').text(),displayTime(s));
    if(s.guest)assert.equal(row.find('.session-guest strong').text(),s.guestLabel||'ゲスト',topic.slug+': guest label changed');
    assert.ok(card.find('time').toArray().some(el=>list(el).attr('datetime')===sessionDay(s)));
    assert.ok(card.text().includes(displayTime(s)));assert.ok(card.attr('data-search').includes(s.guest));
  }
  if(featured.includes(topic)){
    const teaser=home(`.topic-teasers a[href="/topics/${topic.slug}.html"]`);
    assert.ok(teaser.length);assert.ok(teaser.find('.teaser-time').text().includes(displayTime(topic.sessions[0])));
  }
}
assert.equal(load(fs.readFileSync('dist/faq.html','utf8'))('.faq-item').length,faq.reduce((n,g)=>n+g.questions.length,0));
assert.equal((fs.readFileSync('dist/sitemap.xml','utf8').match(/<loc>/g)||[]).length,routes.length);
const sitemapXml=fs.readFileSync('dist/sitemap.xml','utf8');
assert.ok(sitemapXml.includes('<loc>'+new URL('/column.html',site.site).href+'</loc>'),'sitemap missing /column.html');
// トップの Organization JSON-LD（1回だけ）
const homeJsonLd=home('script[type="application/ld+json"]').toArray().map(el=>JSON.parse(home(el).text()));
const orgLd=homeJsonLd.filter(x=>x['@type']==='Organization');
assert.equal(orgLd.length,1,'index.html must include Organization JSON-LD once');
assert.ok(orgLd[0].name&&orgLd[0].logo&&Array.isArray(orgLd[0].sameAs)&&orgLd[0].sameAs.length>=3,'Organization JSON-LD incomplete');
// トップには「出来事」だけ表示し、「データ」は出さない
for(const c of dataColumns)assert.equal(home(`[data-home-column="${c.slug}"]`).length,0,`data column ${c.slug} must not appear on homepage`);
for(const c of newsColumns.slice(0,3))assert.equal(home(`[data-home-column="${c.slug}"]`).length,1,`news column ${c.slug} missing on homepage`);
// コラム一覧と各記事ページの検査
const colList=load(fs.readFileSync('dist/column.html','utf8'));
assert.equal(colList('meta[name="robots"]').length,0,'column.html must not be noindex');
for(const c of columns){
  const colPath='dist/column/'+c.slug+'.html';
  const colHtml=fs.readFileSync(colPath,'utf8');
  const col=load(colHtml);
  assert.equal(col('meta[name="robots"]').length,0,`${c.slug} must not be noindex`);
  const lds=col('script[type="application/ld+json"]').toArray().map(el=>JSON.parse(col(el).text()));
  const articleLd=lds.find(x=>x['@type']==='Article');
  const crumbLd=lds.find(x=>x['@type']==='BreadcrumbList');
  assert.ok(articleLd,`${c.slug}: Article JSON-LD missing`);
  assert.equal(articleLd.headline,c.title);
  assert.equal(articleLd.datePublished,`${c.datePublishedIso}T00:00:00+09:00`);
  assert.equal(articleLd.dateModified,`${c.dateModifiedIso}T00:00:00+09:00`);
  assert.ok(articleLd.image,`${c.slug}: Article image missing`);
  assert.equal(articleLd.author?.['@type'],'Organization');
  assert.equal(articleLd.author?.logo,undefined);
  assert.equal(articleLd.publisher?.['@type'],'Organization');
  assert.ok(articleLd.publisher?.logo?.url,`${c.slug}: publisher logo missing`);
  assert.ok(crumbLd&&crumbLd.itemListElement?.length===3,`${c.slug}: BreadcrumbList JSON-LD missing`);
  assert.ok(!lds.some(x=>x['@type']==='FAQPage'),`${c.slug}: FAQPage JSON-LD must not be included`);
  const expectedLoc=new URL(`/column/${c.slug}.html`,site.site).href;
  assert.ok(sitemapXml.includes(`<loc>${expectedLoc}</loc><lastmod>${c.dateModifiedIso}</lastmod>`),`sitemap missing ${c.slug} with lastmod`);
  const lineBtn=col('.column-cta-line').attr('href')||'';
  const regBtn=col('.column-cta-register').attr('href')||'';
  assert.equal(lineBtn,`/line.html?utm_source=column&utm_content=${c.slug}`,`${c.slug}: LINE CTA UTM mismatch`);
  assert.ok(regBtn.includes('utm_source=column')&&regBtn.includes(`utm_content=${c.slug}`),`${c.slug}: registration CTA UTM missing`);
  assert.ok(!col('.column-article').text().includes('予想'),`${c.slug}: forbidden word 予想 found in rendered article`);
  assert.ok(col('.column-meta-footer').text().includes('書いた人')&&col('.column-meta-footer').text().includes('確かめた人'),`${c.slug}: author/reviewer meta missing`);
  if(c.kind==='データ'){
    assert.equal(colList(`.column-data-section [data-column-card="${c.slug}"]`).length,1,`data column ${c.slug} must be in column-data-section`);
  }else{
    assert.equal(colList(`.column-news-section [data-column-card="${c.slug}"]`).length,1,`news column ${c.slug} must be in column-news-section`);
  }
}
// 出演者の個別ページ：一覧からのリンク・パンくず・動画の構造化データ・サイトマップ
const guestList=load(fs.readFileSync('dist/guests.html','utf8'));
for(const g of guestPages(guestsData)){
  const route='/guests/'+g.slug+'.html',gp=load(fs.readFileSync('dist'+route,'utf8'));
  assert.equal(guestList(`a.guest-more[href="${route}"]`).length,1,`${g.slug}: link missing on guests.html`);
  const lds=gp('script[type="application/ld+json"]').toArray().map(el=>JSON.parse(gp(el).text()));
  assert.equal(lds.find(x=>x['@type']==='BreadcrumbList')?.itemListElement?.length,3,`${g.slug}: BreadcrumbList JSON-LD missing`);
  const videoLd=lds.find(x=>x['@type']==='VideoObject');
  assert.ok(videoLd?.name&&videoLd.thumbnailUrl&&videoLd.uploadDate,`${g.slug}: VideoObject JSON-LD incomplete`);
  assert.ok(gp('h1').text().includes(g.name+g.honorific),`${g.slug}: h1 must include the guest name`);
  assert.equal(gp('.column-body section').length,g.page.sections.length,`${g.slug}: section count mismatch`);
  assert.ok(sitemapXml.includes(`<loc>${new URL(route,site.site).href}</loc><lastmod>${g.page.updatedAt}</lastmod>`),`sitemap missing ${g.slug}`);
}
assert.equal(load(fs.readFileSync('dist/archives.html','utf8'))('.archive-grid').length,1);
assert.equal(load(fs.readFileSync('dist/404.html','utf8'))('meta[name="robots"]').attr('content'),'noindex,follow');
// 公式LINEへの中継ページ（X広告用）：検索に出さず、サイトマップに載せず、2つのボタンを別々に数える
const bridge=load(fs.readFileSync('dist/line.html','utf8'));
assert.equal(bridge('meta[name="robots"]').attr('content'),'noindex,follow');
assert.ok(!fs.readFileSync('dist/sitemap.xml','utf8').includes('/line.html'),'line.html must stay out of the sitemap');
for(const placement of ['line_bridge_app','line_bridge_web'])assert.equal(bridge(`a[data-link="line"][data-track-placement="${placement}"][href^="https://line.me/"]`).length,1,placement);
assert.ok(fs.existsSync('dist/assets/images/rd/line-add-qr.png'),'LINE QR image missing');
// ゲスト6人のショートはボタンより下（主役はボタン）。サムネはすべて dist にあり、i.ytimg.com を直接読まない（11/19 4人→6人）
assert.equal(bridge('.lb-open ~ .lb-shorts li').length,6,'line.html must list 6 guest shorts below the LINE button');
assert.equal(bridge('.lb-shorts a').length,6,'every guest short on line.html must link to YouTube');
for(const el of bridge('.lb-shorts img').toArray()){
  const files=[bridge(el).attr('src'),...(bridge(el).attr('srcset')||'').split(',').map((s)=>s.trim().split(' ')[0])].filter(Boolean);
  for(const f of files)assert.ok(f.startsWith('/assets/')&&fs.existsSync(`dist${f}`),`line.html short thumbnail must be a local file: ${f}`);
}
// リンクのあるサムネは、YouTube のショートを開き、動画の計測（content_click）が数えられる書き方
for(const el of bridge('.lb-shorts a').toArray()){
  const a=bridge(el),id=a.attr('data-track-video-id');
  assert.match(id||'',/^[-\w]{11}$/,'line.html short needs data-track-video-id');
  assert.equal(a.attr('href'),`https://www.youtube.com/shorts/${id}`);
  assert.equal(a.attr('data-track-video-action'),'external');
  assert.equal(a.attr('data-track-video-kind'),'youtube_video');
  assert.ok(a.attr('data-track-video-title'),'line.html short needs data-track-video-title');
}
console.log(`Generated HTML verified: ${routes.length} routes, ${topics.length} topics, all session displays and metadata.`);
