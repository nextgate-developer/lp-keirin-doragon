import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { topics,faq,site,featured } from '../src/lib/data-node.mjs';
import { displayTime,sessionDay,allSessions } from '../src/lib/schedule.mjs';
const routes=['index.html','topics.html','faq.html','archives.html',...topics.map(t=>'topics/'+t.slug+'.html')];
{const vg=fs.readFileSync('dist/viewing-guide.html','utf8');assert.ok(vg.includes('https://keirin-dragon.com/')&&vg.includes('noindex'),'viewing-guide.html must forward to the site');}
for(const route of routes){
  const html=fs.readFileSync('dist/'+route,'utf8'),$=load(html);
  assert.ok($('h1').length||route==='index.html',route+': heading missing');
  assert.ok($('title').text().trim(),route+': title missing');
  assert.ok($('meta[name="description"]').attr('content'),route+': description missing');
  assert.equal($('link[rel="canonical"]').attr('href'),new URL(route==='index.html'?'/':'/'+route,site.site).href);
  for(const name of ['og:title','og:description','og:url','og:image'])assert.ok($(`meta[property="${name}"]`).attr('content'),route+': '+name);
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
