// Chromium playthrough and homepage reference preview on the persistent server.
// node tests/site/ember-and-tide.mjs [screenshot directory]
import assert from 'node:assert/strict';
import { chromium,context,open } from './lib.mjs';
import { play } from '../games/moonwell-route.mjs';

const browser=await chromium.launch();
try {
  let home=null;
  const c=await context(browser,{ size:[1440,1050],answer:(_,fn,a)=>({
    data:fn==='get_published_content' && a.p_page==='home'?home:null
  }) });
  const p=await open(c,'/');
  // Feed the real loader a schema-2 page, keeping the fallback untouched.
  home=await p.evaluate(()=>{
    const content=PergamonCMS.content.upgradeDocument(PergamonHomeContent.document);
    const id='ember-and-tide';
    const order=content.components['home.carousel'].order;
    order.unshift(id);
    const games={};
    for (const game of order) {
      content.components['home.carousel.'+game]={game};
      games[game]={...PergamonGameLibrary.games[game]};
      delete games[game].id;
    }
    return {page:'home',version:10,schema:PergamonCMS.pages.get('home').schemaVersion,content,media:{},library:{version:11,games}};
  });
  await p.reload();
  await p.waitForTimeout(1200);
  const tile=p.locator('.home-carousel a[href="/games/ember-and-tide/"]:visible').first();
  await tile.waitFor();
  await tile.scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  assert.match(await tile.innerText(),/Ember & Tide/i);
  const shot=async(name,el)=> {
    if (process.argv[2]) await el.screenshot({path:process.argv[2]+'/'+name+'.png'});
  };
  await shot('carousel',p.locator('.home-carousel').first());
  await tile.click();
  await p.waitForURL('**/games/ember-and-tide/');
  await p.waitForTimeout(500);
  await shot('start',p);
  const title=()=>p.locator('[data-overlay-title]').innerText();
  const stat=k=>p.locator('[data-stat="'+k+'"]').innerText();
  assert.equal(await title(),'The Moonwell');
  console.log('Carousel reference opens the playable page');
  // Drive only animation time. The page receives real Playwright keyboard
  // events and the test never reads or changes the room's internal state.
  await p.evaluate(()=>{
    let now=0, id=0;
    const queue=new Map();
    // No new input handlers should be installed by play, pause or retry.
    window.extraHandlers=[];
    const add=EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener=function(type,...args) {
      if (['keydown','keyup','blur','visibilitychange'].includes(type)) window.extraHandlers.push(type);
      return add.call(this,type,...args);
    };
    window.requestAnimationFrame=fn=>{queue.set(++id,fn);return id;};
    window.cancelAnimationFrame=i=>queue.delete(i);
    window.advance=ms=>{
      do {
        const dt=Math.min(32,ms);
        now+=dt; ms-=dt;
        const callbacks=[...queue.values()]; queue.clear();
        callbacks.forEach(fn=>fn(now));
      } while (ms>0);
      return queue.size;
    };
  });
  const wait=t=>p.evaluate(ms=>window.advance(ms),t*8);
  const press=k=>p.keyboard.press(k);
  const send=async(i,axis,t,jump)=>{
    const keys=[];
    if (i!==1) keys.push(axis>0?'d':'a');
    if (i!==0) keys.push(axis>0?'ArrowRight':'ArrowLeft');
    for (const k of keys) await p.keyboard.down(k);
    if (jump) await press(i?'ArrowUp':'w');
    await wait(t);
    for (const k of keys) await p.keyboard.up(k);
    if (jump && t<80) await wait(80-t);
  };
  await press('r'); await wait(0);
  await send(0,1,148,false);
  await send(1,1,20,false);
  await send(1,1,171,true);
  await send(1,1,50,true);
  assert.equal(await stat('gems'),'2 / 12');
  await send(0,1,180,false);
  assert.equal(await title(),'Ember fell into water');
  await press('Enter'); await wait(0);
  assert.equal(await stat('gems'),'0 / 12');
  assert.match(await p.locator('[data-guidance]').innerText(),/orange seal/);
  await send(1,1,45,false);
  assert.equal(await title(),'Tide fell into fire');
  for (let i=0;i<15;i++) await press('r');
  assert.equal(await wait(0),1);
  await p.keyboard.down('ArrowRight');
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
  assert.equal(await title(),'Paused');
  await press('Enter'); await wait(0); await wait(100);
  await p.keyboard.up('ArrowRight');
  assert.equal(await stat('gems'),'0 / 12');
  assert.ok(await p.locator('[data-overlay]').isHidden());
  const scroll=await p.evaluate(()=>scrollY);
  await play(send,async stage=>{
    console.log(stage,await stat('gems'),await stat('doors'));
    if (stage==='one') assert.equal(await stat('doors'),'1 / 2');
    if (stage==='first') await shot('temple',p);
  });
  assert.equal(await stat('doors'),'2 / 2');
  assert.equal(await stat('gems'),'12 / 12');
  assert.equal(await title(),'Moonwell restored');
  assert.equal(await p.evaluate(()=>scrollY),scroll);
  await shot('victory',p);
  await press('Enter'); await wait(0);
  assert.equal(await stat('doors'),'0 / 2');
  assert.equal(await stat('gems'),'0 / 12');
  await shot('game',p);
  assert.deepEqual(await p.evaluate(()=>window.extraHandlers),[]);
  // Restore native frames for layout transitions and verify the ready card.
  await p.reload();
  for (const width of [1280,768,390,320]) {
    await p.setViewportSize({width,height:800});
    await p.waitForTimeout(450);
    const sizes=await p.evaluate(()=>{
      const bounds=s=>document.querySelector(s).getBoundingClientRect();
      return [document.documentElement.scrollWidth,bounds('.arcade-field').height,bounds('.arcade-card').height];
    });
    console.log(width,sizes);
    assert.ok(sizes[0]<=width && sizes[1]>=sizes[2]);
  }
  assert.deepEqual(c.errs.filter(e=>!/googlesyndication/.test(e)),[]);
  console.log('ALL OK');
} finally { await browser.close(); }
