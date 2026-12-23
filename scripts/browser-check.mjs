import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { topics,featured,archives } from '../src/lib/data-node.mjs';
import { allSessions, sessionTimes } from '../src/lib/schedule.mjs';
import clipsPreview from '../src/data/youtube.json' with {type:'json'};

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.pdf':'application/pdf'};
let servingDirectory='dist';
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const legacy=pathname.startsWith('/legacy/');
  const root=path.resolve(legacy?'.':servingDirectory);
  const relative=legacy?pathname.slice(8):pathname.slice(1);
  const file=path.resolve(root,relative||'index.html');
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end('Not found');return;}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch().catch(()=>chromium.launch({channel:'chrome'}));
fs.mkdirSync('test-results',{recursive:true});
try{
  for(const width of [320,375,393]){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
    await page.goto(base+'/');
    const heading=page.locator('#about-title');
    const metrics=await heading.evaluate(el=>{
      const text=el.lastElementChild;
      return {lines:text.getBoundingClientRect().height/parseFloat(getComputedStyle(text).lineHeight),
        fontSize:parseFloat(getComputedStyle(el).fontSize),overflow:document.documentElement.scrollWidth>innerWidth+1};
    });
    assert.ok(metrics.lines<=2.1,'about heading exceeds two lines at '+width);
    assert.equal(metrics.overflow,false,'horizontal overflow at '+width);
    if(width===393)assert.equal(metrics.fontSize,23,'existing wider-phone font changed');
    await heading.screenshot({path:`test-results/about-heading-${width}.png`});
    await page.close();
  }
  for(const width of [390,1440]){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    await page.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
    await page.clock.setFixedTime(new Date('2026-10-06T12:00:00+09:00'));
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)errors.push(r.status()+' '+r.url());});
    const open=async route=>{await page.goto(base+route);await page.waitForLoadState('networkidle');};
    const checkWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow at '+width+' '+page.url());
    await open('/');
    await checkWidth();
    const promotion=page.locator('#promo-video');
    assert.equal(await promotion.getAttribute('data-pr-video-id'),clipsPreview.promotion.id);
    assert.equal(await promotion.locator('iframe').count(),0,'PR player must load only after interaction');
    assert.ok(await page.evaluate(()=>{
      const hero=document.querySelector('.hero'),riders=document.querySelector('#active-riders'),pr=document.querySelector('#promo-video'),topics=document.querySelector('#topics'),people=document.querySelector('#people'),toreca=document.querySelector('#toreca'),reg=document.querySelector('#registration');
      const sections=Array.from(hero.parentElement.children).filter(el=>el.tagName==='SECTION');
      return sections[sections.indexOf(hero)+1]===riders&&sections[sections.indexOf(riders)+1]===pr&&sections[sections.indexOf(pr)+1]===topics&&sections[sections.indexOf(people)+1]===toreca&&sections[sections.indexOf(toreca)+1]===reg;
    }),'active-riders belongs after hero, PR before TOPICS, and toreca before registration');
    await promotion.locator('.promo-poster').focus();await page.keyboard.press('Enter');
    assert.equal(await promotion.locator('iframe').getAttribute('src'),`https://www.youtube-nocookie.com/embed/${clipsPreview.promotion.id}?autoplay=0&rel=0`);
    await open('/');
    const clips=page.locator('#live-clips');
    assert.equal(await clips.locator('[data-clip-id]').count(),Math.min(3,clipsPreview.videos.length));
    assert.equal(await clips.locator('iframe').count(),0,'Shorts player must not load before a click');
    assert.ok(await page.evaluate(()=>{
      const live=document.querySelector('#live'),clips=document.querySelector('#live-clips'),contents=document.querySelector('#contents');
      return Boolean(live.compareDocumentPosition(clips)&Node.DOCUMENT_POSITION_FOLLOWING)&&Boolean(clips.compareDocumentPosition(contents)&Node.DOCUMENT_POSITION_FOLLOWING);
    }),'clips must follow LIVE and precede other contents');
    await clips.locator('.clip-poster').first().click();
    assert.equal(await clips.locator('iframe').count(),1);
    const newestClip=[...clipsPreview.videos].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt))[0];
    assert.equal(await clips.locator('iframe').getAttribute('src'),`https://www.youtube-nocookie.com/embed/${newestClip.id}?autoplay=0&rel=0`);
    assert.ok(await clips.locator('iframe').getAttribute('title'));
    await open('/');
    assert.ok((await page.locator('[data-next-live-label]').textContent())?.includes('次回'));
    assert.equal(await page.locator('[data-link="registration"]').first().getAttribute('href'),'https://keirin-dragon.com/');
    await page.screenshot({path:`test-results/home-${width}.png`,fullPage:true});
    await page.locator('.hero').screenshot({path:`test-results/hero-${width}.png`});
    await page.locator('.about-panel').screenshot({path:`test-results/about-${width}.png`});
    // 12/8 からトップの Coming soon の行き先は無くなった。ダイアログの動きだけ、仮の押しどころを足して確かめる
    await page.evaluate(()=>{const a=document.createElement('a');a.id='kd-test-soon';a.setAttribute('role','button');a.setAttribute('tabindex','0');a.setAttribute('data-coming-soon','test');a.textContent='test';document.body.append(a);});
    await page.locator('#kd-test-soon').click();
    await page.locator('#coming-soon-dialog').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#coming-soon-dialog').evaluate(el=>el.open),false);
    assert.equal(await page.evaluate(()=>(window.dataLayer||[]).filter(item=>item?.event?.startsWith('kd_')).length),0,'localhost must not emit tracking events');
    await open('/legacy/');
    await page.screenshot({path:`test-results/legacy-home-${width}.png`,fullPage:true});
    const sessions=allSessions(topics),first=sessions[0];
    for(const [time,state] of [[first.start-1,'upcoming'],[first.start,'scheduled-window'],[first.end,'upcoming'],[sessions.at(-1).end,'empty']]){
      await page.clock.setFixedTime(new Date(time));await open('/');
      assert.equal(await page.locator('[data-next-live]').getAttribute('data-next-live-state'),state);
    }
    const pending=sessions.find(s=>s.start===null);
    if(pending){
      await page.clock.setFixedTime(new Date(pending.date+'T12:00:00+09:00'));await open('/');
      assert.equal(await page.locator('[data-next-live]').getAttribute('data-next-live-state'),'date-only');
      assert.equal(await page.locator('[data-next-live-countdown]').isVisible(),false);
      assert.equal(await page.locator('[data-next-live-time]').textContent(),pending.time);
      const topic=topics.find(t=>pending.route==='/topics/'+t.slug+'.html');
      if(topic.headingSuffix) for(const cls of ['.topic-heading-full','.topic-heading-mobile'])
        assert.ok((await page.locator(cls).textContent()).includes(topic.headingSuffix));
      await checkWidth();
    }
    const kumamoto=topics.find(t=>t.slug==='2026-10-21-kumamoto');
    const kumamotoEnd=Math.max(...kumamoto.sessions.map(s=>Date.parse(s.endsAt)));
    const kumamotoCard=page.locator('[data-home-topic]').filter({has:page.locator(`a[href="/topics/${kumamoto.slug}.html"]`)});
    await page.clock.setFixedTime(new Date(kumamotoEnd-1));await open('/');
    assert.equal(await kumamotoCard.isVisible(),true,'home keeps a topic until its final broadcast ends');
    assert.ok((await page.locator('.topic-heading-full').textContent()).includes('火の国杯争奪戦'));
    await page.clock.setFixedTime(new Date(kumamotoEnd));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    assert.equal(await kumamotoCard.isVisible(),false,'home hides an ended topic without a rebuild');
    assert.ok((await page.locator('.topic-heading-full').textContent()).includes('周防国府杯争奪戦'));
    assert.ok((await page.locator('.topic-heading-mobile>span').first().textContent()).includes('周防国府杯争奪戦'));
    await page.clock.setFixedTime(new Date('2026-10-27T12:00:00+09:00'));await open('/');
    const activeFeatured=featured.filter(t=>t.sessions.some(s=>sessionTimes(s).end>Date.parse('2026-10-27T12:00:00+09:00')));
    assert.equal(await page.locator('[data-home-topic]:visible').count(),Math.min(activeFeatured.length,width<768?3:Infinity),'mobile must count only non-ended topics');
    assert.equal(await page.locator('.promo-watch').count(),0);
    await page.clock.setFixedTime(new Date(sessions.at(-1).end));await open('/');
    assert.equal(await page.locator('[data-home-topic]:visible').count(),0);
    assert.equal(await page.locator('[data-home-topic-empty]').isVisible(),true);
    assert.equal(await page.locator('.topic-heading-full').textContent(),'次回の配信予定は準備中です。');
    await page.clock.setFixedTime(new Date('2026-10-06T12:00:00+09:00'));
    await open('/topics.html');await checkWidth();
    await page.locator('input[name="search"]').fill('平原康多');
    assert.ok(await page.locator('[data-topic-card]:visible').count()>0);
    await page.locator('input[name="search"]').fill('存在しないテスト検索');
    assert.equal(await page.locator('[data-topic-card]:visible').count(),0);
    assert.equal(await page.locator('[data-no-results]').isVisible(),true);
    await page.locator('button[type="reset"]').click();
    await page.waitForFunction(n=>document.querySelectorAll('[data-topic-card]:not([hidden])').length===n,topics.length);
    assert.equal(await page.locator('[data-topic-card]:visible').count(),topics.length);
    await page.screenshot({path:`test-results/topics-${width}.png`,fullPage:true});
    // A multi-day topic remains until its final broadcast ends, including search/reset.
    const expiry=Math.max(...topics[0].sessions.map(s=>Date.parse(s.endsAt)));
    const expiring=page.locator('[data-topic-card]').filter({has:page.locator(`h2 a[href="/topics/${topics[0].slug}.html"]`)});
    await page.clock.setFixedTime(new Date(Date.parse(topics[0].sessions[0].endsAt)));
    await open('/topics.html');
    assert.equal(await expiring.isVisible(),true,'partly ended topic must remain');
    await page.clock.setFixedTime(new Date(expiry-1));
    await open('/topics.html');
    assert.equal(await expiring.isVisible(),true,'topic must remain before final end');
    await page.clock.setFixedTime(new Date(expiry));
    await page.waitForFunction(slug=>Array.from(document.querySelectorAll('[data-topic-card]')).find(c=>c.querySelector('h2 a').getAttribute('href')==='/topics/'+slug+'.html').hidden,topics[0].slug);
    const remaining=topics.filter(t=>t.sessions.some(s=>sessionTimes(s).end>expiry)).length;
    assert.equal(await page.locator('[data-topic-card]:visible').count(),remaining);
    assert.equal(await page.locator('[data-topic-count]').textContent(),remaining+'件のトピック');
    await page.locator('input[name="search"]').fill(topics[0].title);
    assert.equal(await expiring.isVisible(),false,'search must not restore ended topic');
    await page.locator('button[type="reset"]').click();
    await page.waitForFunction(n=>document.querySelectorAll('[data-topic-card]:not([hidden])').length===n,remaining);
    await page.clock.setFixedTime(new Date(sessions.at(-1).end));
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await page.locator('[data-topic-card]:visible').count(),0);
    assert.equal(await page.locator('[data-no-results]').isVisible(),true);
    await page.reload();
    assert.equal(await page.locator('[data-topic-card]:visible').count(),0,'reload must retain expiry filtering');
    await page.clock.setFixedTime(new Date('2026-10-06T12:00:00+09:00'));
    await open('/topics/'+topics[0].slug+'.html');await checkWidth();await page.reload();
    assert.equal(await page.locator('.broadcast-schedule li').count(),topics[0].sessions.length);
    await page.screenshot({path:`test-results/detail-${width}.png`,fullPage:true});
    await open('/#/topics/'+topics[0].slug+'.html');
    await page.waitForURL('**/topics/'+topics[0].slug+'.html');
    await open('/#/faq.html#faq-q-21');await page.waitForURL('**/faq.html#faq-q-21');
    await checkWidth();
    await page.locator('#faq-q-21 summary').click();
    assert.ok((await page.locator('#faq-q-21').textContent()).includes('American Express'));
    await page.screenshot({path:`test-results/faq-${width}.png`,fullPage:true});
    await open('/column.html');await checkWidth();
    await page.screenshot({path:`test-results/column-list-${width}.png`,fullPage:true});
    await open('/column/gp-winners.html');await checkWidth();
    assert.equal(await page.locator('.column-cta-line').getAttribute('href'),'/line.html?utm_source=column&utm_content=gp-winners');
    assert.equal(await page.locator('.column-cta-register').getAttribute('href'),'https://keirin-dragon.com/?utm_source=column&utm_content=gp-winners');
    await page.screenshot({path:`test-results/column-gp-winners-${width}.png`,fullPage:true});
    if(width===390){
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:'test-results/column-gp-winners-390-top.png'});
      await page.locator('.column-table-wrap').first().scrollIntoViewIfNeeded();
      await page.screenshot({path:'test-results/column-gp-winners-390-table.png'});
      await page.locator('.column-cta').scrollIntoViewIfNeeded();
      await page.screenshot({path:'test-results/column-gp-winners-390-cta.png'});
    }
    for(const route of ['/archives.html']){
      await open(route);await checkWidth();
      if(route==='/archives.html'){
        const archiveClips=page.locator('#archive-clips');
        assert.equal(await archiveClips.locator('[data-clip-id]').count(),Math.min(6,clipsPreview.videos.length));
        assert.equal(await archiveClips.locator('#archive-clips-title').textContent(),'ライブの魅力を切り抜きで');
        assert.equal(await archiveClips.locator('iframe').count(),0);
        assert.equal(await page.locator('[data-archive-empty]').count(),0,'the obsolete coming-soon introduction must be removed');
        await archiveClips.locator('.clip-poster').first().focus();
        await page.keyboard.press('Enter');
        assert.equal(await archiveClips.locator('iframe').count(),1,'archive preview supports keyboard playback');
        assert.ok((await archiveClips.locator('iframe').getAttribute('src')).includes(clipsPreview.videos[0].id));
        const track=archiveClips.locator('.clips-grid');
        const layout=await track.evaluate(el=>({rows:getComputedStyle(el).gridTemplateRows.split(' ').length,flow:getComputedStyle(el).gridAutoFlow,scrollable:el.scrollWidth>el.clientWidth}));
        assert.equal(layout.rows,1,'archive preview must stay on one row');
        assert.equal(layout.flow,'column');
        await page.reload();
        const nextButton=page.locator('#archive-clips [data-clip-scroll="1"]');
        assert.equal(await page.locator('#archive-clips [data-clip-scroll="-1"]').isDisabled(),true);
        if(layout.scrollable){
          await nextButton.click();
          await page.waitForFunction(()=>document.querySelector('#archive-clips .clips-grid').scrollLeft>0);
        }else{
          assert.equal(await nextButton.isDisabled(),true);
        }
        await page.locator('#archive-clips .clip-card').last().scrollIntoViewIfNeeded();
        assert.equal(await page.locator('#archive-clips .clip-card').last().isVisible(),true);
      }
    }
    assert.deepEqual(errors,[],`browser errors at ${width}`);
    await page.close();
  }
  // Render the local build under the production hostname, without contacting GTM/GA4.
  // Block actual navigation after a click so we can inspect the queued dataLayer event.
  for(const width of [390,1440]){
    const origin='https://lp.keirin-dragon.com';
    const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
    await context.route('**/*',route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||['image','font','media'].includes(request.resourceType()))return route.abort();
      const root=path.resolve('dist'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:'Not found'});
      return route.fulfill({status:200,contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
    });
    await context.addInitScript(()=>document.addEventListener('click',event=>{
      if(event.target.closest('a[href]'))event.preventDefault();
    }));
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-10-06T12:00:00+09:00'));
    const open=async route=>{await page.goto(origin+route);await page.waitForLoadState('networkidle');};
    const events=()=>page.evaluate(()=>(window.dataLayer||[]).filter(item=>item?.event?.startsWith('kd_')));
    const check=async(selector,name,placement,target,type,extra={})=>{
      const before=(await events()).length;
      await page.locator(selector).first().click();
      await page.waitForFunction(n=>(window.dataLayer||[]).filter(item=>item?.event?.startsWith('kd_')).length===n,before+1);
      const event=(await events()).at(-1);
      assert.equal(event.event,'kd_'+name);assert.equal(event.kd_placement,placement);
      assert.equal(event.kd_target,target);assert.equal(event.kd_destination_type,type);
      for(const [key,value] of Object.entries(extra))assert.equal(event[key],value);
      if(type==='coming_soon'){
        assert.equal(await page.locator('#coming-soon-dialog').evaluate(el=>el.open),true);
        await page.keyboard.press('Escape');
      }
    };
    await open('/?email=not-collected@example.com#not-collected');
    await check('.hero-cta .cta-label','registration_click','hero','registration','external');
    assert.equal((await events()).at(-1).kd_page_path,'/');
    assert.ok(!JSON.stringify(await events()).includes('not-collected'));
    await check('.registration-cta .cta-label','registration_click','bottom_registration','registration','external');
    await check('.live-cta .live-play','live_click','live_section','live','external');
    await check('.content-card-line .content-card-label','line_click','contents_cards','line','internal');
    await check('.social-link[data-link="line"]','line_click','footer_sns','line','external');
    await check('.social-link[data-link="youtube"]','sns_click','footer_sns','youtube','external');
    await check('.social-link[data-link="x"]','sns_click','footer_sns','x','external');
    await check('.content-card-event .content-card-label','content_click','contents_cards','events','internal');
    await check('.movie-card-watch','content_click','contents_movie','movie','external');
    await check('.movie-teaser-link','content_click','contents_preview','previewMovie','external');
    await check('.topic-button','schedule_click','top_topics','topics','internal');
    await check('.live-schedule-link','schedule_click','live_section','topics','internal');
    if(featured.length)await check('.topic-teasers li:first-child a','topic_click','top_topics','topic','internal',{kd_topic_slug:featured[0].slug});
    await check('[data-next-live-link]','topic_click','next_live','topic','internal',{kd_topic_slug:topics[0].slug});
    await check('.footer-faq-link','faq_click','footer_nav','faq','internal');
    const beforeLegal=(await events()).length;
    await page.locator('.footer-nav-link[href$="terms-20261005.pdf"]').click();
    assert.equal((await events()).length,beforeLegal,'low-priority PDF excluded');
    await open('/topics.html');
    await check('.floating-registration-cta .cta-label','registration_click','floating','registration','external');
    await check('.topic-list-card h2 a','topic_click','topic_list','topic','internal',{kd_topic_slug:topics[0].slug});
    await check('.article-more','topic_click','topic_list','topic','internal',{kd_topic_slug:topics[0].slug});
    await open('/faq.html');
    const beforeFaq=(await events()).length;
    await page.locator('#faq-q-21 summary').focus();await page.keyboard.press('Enter');
    await page.waitForFunction(n=>(window.dataLayer||[]).filter(item=>item?.event==='kd_faq_open').length===n,beforeFaq+1);
    const faqEvent=(await events()).at(-1);
    assert.equal(faqEvent.kd_faq_number,21);assert.equal(faqEvent.kd_placement,'faq_question');
    assert.equal(faqEvent.kd_faq_category,await page.locator('#faq-q-21').evaluate(el=>el.closest('.faq-group').id));
    await page.keyboard.press('Enter');await page.waitForTimeout(50);
    assert.equal((await events()).length,beforeFaq+1,'closing FAQ must not emit an event');
    await page.locator('#faq-q-21 summary').click();
    await page.waitForFunction(n=>(window.dataLayer||[]).filter(item=>item?.event==='kd_faq_open').length===n,beforeFaq+2);
    await check('.faq-related a[href="/topics.html"]','schedule_click','faq_related','topics','internal');
    assert.equal((await events()).at(-1).kd_faq_number,'','FAQ context must not leak into the next click');
    await open('/line.html');
    await check('.lb-app','line_click','line_bridge_app','line','external');
    await check('.lb-web','line_click','line_bridge_web','line','external');
    await open('/column/gp-winners.html');
    await check('.column-cta-line','line_click','column_cta','line','internal',{kd_page_path:'/column/gp-winners.html'});
    await check('.column-cta-register','registration_click','column_cta','registration','external',{kd_page_path:'/column/gp-winners.html'});
    await open('/archives.html');
    await check('.service-register','registration_click','service_registration','registration','external');
    await check('.service-nav a[href="/topics.html"]','schedule_click','service_nav','topics','internal');
    const titleFor=video=>Array.from(video.title).slice(0,100).join('');
    const prExtra={kd_video_id:clipsPreview.promotion.id,kd_video_title:titleFor(clipsPreview.promotion)};
    await open('/');
    await check('.promo-original','content_click','top_pr_video','pr_video','external',prExtra);
    const beforePr=(await events()).length;
    await page.locator('.promo-poster').focus();await page.keyboard.press('Enter');
    await page.waitForFunction(n=>(window.dataLayer||[]).filter(item=>item?.event==='kd_content_click'&&item?.kd_destination_type==='player').length===n,1);
    assert.equal((await events()).length,beforePr+1,'keyboard player open emits exactly once');
    assert.equal((await events()).at(-1).kd_video_id,clipsPreview.promotion.id);
    assert.equal((await events()).at(-1).kd_video_title,prExtra.kd_video_title);
    assert.equal(await page.locator('#promo-video iframe').count(),1);
    const latest=[...clipsPreview.videos].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
    for(const [route,placement,limit] of [['/','top_youtube_videos',3],['/archives.html','archive_youtube_videos',6]]){
      await open(route);
      for(const video of latest.slice(0,limit)){
        const card=`[data-clip-id="${video.id}"]`;
        const extra={kd_video_id:video.id,kd_video_title:titleFor(video)};
        await check(`${card} h3 a`,'content_click',placement,'youtube_video','external',extra);
        await check(`${card} .clip-poster`,'content_click',placement,'youtube_video','player',extra);
        assert.equal(await page.locator(`${card} iframe`).count(),1);
      }
      await check('.clips-channel','sns_click',placement,'youtube','external',{kd_video_id:'',kd_video_title:''});
    }
    assert.deepEqual(errors,[],`tracking errors at ${width}`);
    await context.close();
  }
  const nojs=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
  await nojs.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort());
  await nojs.goto(base+'/faq.html');assert.equal(await nojs.locator('.faq-item').count(),33);
  await nojs.goto(base+'/topics/'+topics[0].slug+'.html');assert.equal(await nojs.locator('.broadcast-schedule li').count(),topics[0].sessions.length);
  await nojs.close();
  if(fs.existsSync('test-results/propagation-latest.json')){
    servingDirectory=JSON.parse(fs.readFileSync('test-results/propagation-latest.json','utf8')).output;
    assert.ok(path.resolve(servingDirectory).startsWith(path.resolve('test-results')+path.sep));
    const archivePage=await browser.newPage();
    const externalRequests=[];
    await archivePage.route('**/*',route=>{
      const request=route.request();
      const url=new URL(request.url());
      if(url.origin===base)return route.continue();
      const type=request.resourceType();
      const isGoogleFont=url.protocol==='https:'&&(
        (url.hostname==='fonts.googleapis.com'&&type==='stylesheet')||
        (url.hostname==='fonts.gstatic.com'&&type==='font')
      );
      if(!isGoogleFont)externalRequests.push(url.href);
      return route.abort();
    });
    await archivePage.goto(base+'/archives.html');await archivePage.waitForLoadState('networkidle');
    assert.equal(await archivePage.locator('.archive-card').count(),1);
    assert.equal(await archivePage.locator('.archive-player iframe').count(),0);
    assert.deepEqual(externalRequests.filter(url=>!/^https:\/\/i(?:[1-4])?\.ytimg\.com\//.test(url)),[],'only thumbnails and approved font resources may be requested before playback');
    await archivePage.locator('.archive-watch').click();
    assert.equal(await archivePage.locator('.archive-player iframe').getAttribute('src'),'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=0&rel=0');
    await archivePage.setViewportSize({width:390,height:900});
    await archivePage.goto(base+'/');await archivePage.waitForLoadState('networkidle');
    assert.equal(await archivePage.locator('#columns [data-home-column="sample-news"]').count(),1);
    assert.ok(await archivePage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow on propagation home 390');
    await archivePage.locator('#columns').screenshot({path:'test-results/propagation-home-columns-390.png'});
    await archivePage.goto(base+'/column.html');await archivePage.waitForLoadState('networkidle');
    assert.ok(await archivePage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow on propagation column.html 390');
    await archivePage.screenshot({path:'test-results/propagation-column-list-390.png',fullPage:true});
    await archivePage.close();
  }
  console.log('Browser checks passed: 390/1440px, responsive layout, direct access/reload, old links, search, FAQ, dialog, assets, no-JS body and all medium-priority tracking events (one push per action, local disabled, FAQ keyboard/close and privacy checks).');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
