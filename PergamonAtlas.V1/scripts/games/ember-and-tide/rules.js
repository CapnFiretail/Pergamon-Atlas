// Moonwell physics. Positions are foot centres, in a 1000 × 600 room.
// Each tick is 8 ms. No DOM, wall clock or rendering state.
(function () {
  'use strict';
  const floors = [
    [0,560,1000], [0,420,844], [156,280,844], [0,140,844],
    [922,490,78], [0,350,78], [922,210,78]
  ];
  // x, surface, width, element (2 is blight)
  const pools = [
    [190,560,78,0], [685,560,80,1],
    [698,420,76,1], [302,420,86,2],
    [236,280,76,0], [448,280,80,1], [744,280,72,2],
    [567,140,87,2], [380,140,72,0], [208,140,72,1]
  ];
  // Gate x, floor, Ember seal, Tide seal, spirit holding the gate.
  // The last pair must light together.
  const locks = [[485,560,355,600,0], [500,420,435,632,1], [684,280,363,598,null]];
  const gems = [
    [228,542,0],[575,482,1],[725,542,1],
    [735,402,1],[349,343,0],[175,402,0],
    [272,262,0],[487,262,1],[780,201,1],
    [610,62,0],[415,122,0],[243,122,1]
  ];
  const exits = [55,135];
  function create() {
    return {
      players: [58,118].map(x => ({ x, y:560, vy:0, dir:1, moving:false, ground:true, grace:10, buffer:0 })),
      taken: gems.map(() => 0), latched: locks.map(() => false),
      count:0, doors:0, failure:'', won:false, ticks:0
    };
  }
  function pressed(s, n, i) {
    const p = s.players[i];
    return p.ground && p.y === locks[n][1] && Math.abs(p.x - locks[n][2+i]) <= 29;
  }
  function open(s, n) {
    const [x,y,,,holder] = locks[n];
    return s.latched[n] || (holder !== null && pressed(s,n,holder)) ||
      s.players.some(p => Math.abs(p.x-x) < 20 && p.y > y-120 && p.y <= y);
  }
  function atDoor(p,i) {
    return p.ground && p.y === 140 && Math.abs(p.x-exits[i]) <= 28;
  }
  function move(p, { axis=0, jump=false, brake=false }, blocks) {
    // Buffer an early jump and forgive a late jump at the lip of a stair.
    if (jump) p.buffer = 14;
    if (p.buffer && p.grace) {
      p.vy = -4.8;
      p.grace = p.buffer = 0;
    }
    if (p.buffer) p.buffer--;
    if (p.grace) p.grace--;
    const dx = brake ? 0 : axis * 2;
    if (dx) p.dir = Math.sign(dx);
    const old = p.x;
    p.x = Math.max(10, Math.min(990,p.x+dx));
    for (const [x,y,w,h=22] of blocks) {
      if (p.y <= y || p.y-30 >= y+h) continue;
      if (old+10 <= x) p.x = Math.min(p.x,x-10);
      if (old-10 >= x+w) p.x = Math.max(p.x,x+w+10);
    }
    p.moving = p.x !== old;
    p.vy += 0.13;
    p.ground = false;
    const prev = p.y;
    p.y += p.vy;
    for (const [x,y,w,h=22] of blocks) {
      if (p.x+10 <= x || p.x-10 >= x+w) continue;
      if (prev <= y && p.y >= y) {
        p.y = y;
        p.vy = 0;
        p.ground = true;
        p.grace = 10;
      } else if (prev-30 >= y+h && p.y-30 < y+h) {
        p.y = y+h+30;
        p.vy = 0;
      }
    }
  }
  function tick(s, input=[]) {
    if (s.failure || s.won) return;
    s.ticks++;
    const blocks = floors.slice();
    locks.forEach(([x,y],n) => {
      if (!open(s,n)) blocks.push([x-10,y-118,20,118]);
    });
    s.players.forEach((p,i) => {
      move(p,input[i] || {},blocks);
      for (const [x,y,w,k] of pools) {
        if (k !== i && p.y === y && p.x > x-4 && p.x < x+w+4)
          s.failure = ['Ember','Tide'][i] + ' fell into ' + ['fire','water','blight'][k];
      }
      gems.forEach(([x,y,k],n) => {
        if (!s.taken[n] && k === i && Math.abs(p.x-x)<21 && Math.abs(p.y-16-y)<26) {
          s.taken[n] = s.ticks;
          s.count++;
        }
      });
    });
    locks.forEach(([x,y,a,b,holder],n) => {
      if (holder === null ? pressed(s,n,0) && pressed(s,n,1) : pressed(s,n,1-holder))
        s.latched[n] = true;
    });
    s.doors = s.players.filter(atDoor).length;
    s.won = s.doors === 2 && !s.failure;
  }
  const api = { create, tick, floors, pools, locks, gems, exits, open, pressed, atDoor };
  if (typeof module === 'object') module.exports = api;
  else window.Moonwell = api;
})();
