import test from 'node:test';
import assert from 'node:assert/strict';
import r from '../../PergamonAtlas.V1/scripts/games/ember-and-tide/rules.js';
import clock from '../../PergamonAtlas.V1/scripts/games/arcade/clock.js';
import { play } from './moonwell-route.mjs';

test('the same second at 30, 60, 120 and 144 Hz moves both spirits identically',()=>{
  for (const hz of [30,60,120,144]) {
    const s=r.create();
    let frame;
    const timer=clock.createClock({
      raf:fn=>{ frame=fn; return 1; }, caf:()=>{}, maxSteps:24,
      onTick:()=>r.tick(s,[{axis:1},{axis:-1,jump:s.ticks===0}])
    });
    timer.start(8);
    for (let i=0;i<=hz;i++) frame(i*1000/hz);
    assert.equal(s.ticks,125);
    assert.deepEqual(s.players.map(p=>[p.x,p.y]),[[308,560],[10,560]]);
    timer.stop();
  }
});

test('a stair blocks a jump from below and neither spirit can double jump',()=>{
  const s=r.create(), [a,b]=s.players;
  a.x=960;
  for (let t=0;t<75;t++) {
    r.tick(s,[{jump:t===0},{jump:t===0||t===28}]);
    assert.ok(a.y>=542 && b.y>=472);
  }
  assert.ok(a.ground && b.ground);
});

test('the third seal needs simultaneous contact and doors require the right spirit',()=>{
  const s=r.create(), [a,b]=s.players;
  Object.assign(a,{x:363,y:280});
  r.tick(s);
  assert.ok(!r.open(s,2));
  Object.assign(b,{x:598,y:280});
  r.tick(s);
  assert.ok(s.latched[2]);
  Object.assign(a,{x:135,y:140});
  Object.assign(b,{x:55,y:140});
  r.tick(s);
  assert.equal(s.doors,0);
  assert.ok(!s.won);
});

test('twelve gems, three locks and two doors from spawn',async()=>{
  const s=r.create();
  await play((i,axis,duration,jump)=>{
    for (let t=0;t<Math.max(duration,jump?80:0);t++) {
      r.tick(s,s.players.map((_,k)=>i===2||i===k?{axis:t<duration?axis:0,jump:jump&&t===0}:{}));
      assert.equal(s.failure,'',JSON.stringify(s));
    }
  },stage=>{
    assert.equal(s.won,stage==='both',JSON.stringify(s));
    if (stage==='one') assert.equal(s.doors,1);
  });
  assert.deepEqual(s.latched,[true,true,true]);
  assert.equal(s.count,12,JSON.stringify(s.taken));
});
test('all pools reject the wrong spirit, including both for blight',()=>{
  for (const [x,y,w,k] of r.pools) for (const i of [0,1]) {
    const s=r.create();
    Object.assign(s.players[i],{x:x+w/2,y});
    r.tick(s);
    assert.equal(!!s.failure,k!==i);
  }
});
test('closed gate, momentary hold, permanent latch, reset and gem ownership',()=>{
  const s=r.create();
  const [a,b]=s.players;
  b.x=175; b.y=420;
  r.tick(s);
  assert.equal(s.count,0);
  a.x=175; a.y=420;
  for (let i=0;i<30;i++) r.tick(s);
  assert.equal(s.count,1);
  a.x=354; a.y=560;
  r.tick(s);
  assert.ok(r.open(s,0));
  a.x=460;
  for (let i=0;i<40;i++) r.tick(s,[{axis:1}]);
  assert.equal(a.x,465);
  b.x=600; b.y=560;
  r.tick(s);
  assert.ok(s.latched[0]);
  assert.equal(r.create().count,0);
  assert.ok(!r.open(r.create(),0));
});
