// Browser adapter. One shared arcade clock, one set of input handlers.
// Reset replaces only the room and input, including buffered jumps.
(function (r, arcade) {
  'use strict';
  const root = document.querySelector('[data-game="ember-and-tide"]');
  const draw = r.renderer(root.querySelector('canvas'));
  const gems = root.querySelector('[data-stat="gems"]');
  const doors = root.querySelector('[data-stat="doors"]');
  const message = root.querySelector('[data-guidance]');
  const controls = [['KeyA','KeyD','KeyW','KeyS'],['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']];
  const held = new Set(), jumps = new Set();
  let state = r.create(), phase = 'ready';
  const shell = arcade.shell.createShell({
    root, id:'ember-and-tide', title:'Ember & Tide', phase:()=>phase, pause, resume
  });
  const clock = arcade.clock.createClock({ onTick:step, onFrame:()=>draw(state), maxSteps:24 });

  function hint() {
    if (state.won) return state.count===r.gems.length?'Every gem recovered. The Moonwell shines again.':'Find all twelve gems to restore the Moonwell.';
    if (!state.latched[0]) return 'Ember holds the orange seal. Send Tide through to light the blue one.';
    if (!state.latched[1]) return 'Climb the right steps. Tide holds the blue seal for Ember. Jump over violet blight!';
    if (!state.latched[2]) return 'Climb the left steps. Light both triple seals at the same time.';
    return 'Climb right, then head left. Stand in both matching doors to finish.';
  }
  function update() {
    gems.textContent = state.count + ' / ' + r.gems.length;
    doors.textContent = state.doors + ' / 2';
    message.textContent = hint();
    shell.announce(message.textContent + ' ' + state.count + ' gems.');
  }
  function card(next,title,text,play) {
    phase = next;
    held.clear(); jumps.clear();
    state.players.forEach(p=>{ p.buffer=0; });
    shell.card({title,text,play,restart:phase==='paused'});
    shell.sync();
    shell.announce(title + '. ' + text);
    if (phase !== 'ready') shell.focusPlay();
  }
  function pause() {
    if (phase !== 'playing') return;
    clock.pause();
    card('paused','Paused',hint(),'Resume');
  }
  function resume() {
    phase = 'playing';
    shell.card(null);
    shell.sync();
    shell.focusField();
    clock.resume();
  }
  function start() {
    clock.stop();
    state = r.create();
    held.clear(); jumps.clear();
    update(); resume(); draw(state);
    clock.start(8);
  }
  function step() {
    const input = controls.map(([left,right,up,down])=>({
      axis:Number(held.has(right))-Number(held.has(left)), jump:jumps.has(up), brake:held.has(down)
    }));
    jumps.clear();
    const { count, doors } = state;
    const locks = state.latched.indexOf(false);
    r.tick(state,input);
    if (count !== state.count || doors !== state.doors || locks !== state.latched.indexOf(false)) update();
    if (!state.won && !state.failure) return;
    clock.stop();
    draw(state);
    if (state.failure) card('lost',state.failure,'Cross your own element. Jump the other colors.','Try again');
    else card('won',state.count===r.gems.length?'Moonwell restored':'Together at last',
      state.count+' of '+r.gems.length+' gems • '+Math.floor(state.ticks*0.008)+' seconds','Play again');
  }
  shell.keys(e=>{
    if (e.code==='KeyR') {
      if (!e.repeat) start();
      return true;
    }
    if (!controls.some(keys=>keys.includes(e.code))) return false;
    if (!e.repeat && phase==='ready') start();
    if (!e.repeat && phase==='playing') {
      held.add(e.code);
      if (controls.some(keys=>keys[2]===e.code)) jumps.add(e.code);
    }
    return true;
  });
  shell.onKeyUp(e=>held.delete(e.code));
  shell.onBlur(pause);
  shell.onPlay(()=>phase==='paused'?resume():start());
  shell.onRestart(start);
  root.querySelector('[data-reset]').addEventListener('click',start);
  shell.fit(root.querySelector('canvas'),()=>draw(state));
  update();
  card('ready','The Moonwell','Cross your color. Jump the others. Match gems and doors.','Start');
})(window.Moonwell,window.PergamonArcade);
