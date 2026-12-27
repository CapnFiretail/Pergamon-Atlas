// Ricochet's Power Ups view, in the settings: which power-ups (powers.js) may appear.
//
//   createPowerConfig({ box, key, onChange }) → config
//     box           the element it fills
//     key           where the choice is kept in this browser: { off: [id, …] }, so a
//                   power-up added later starts switched on
//     onChange(n, all)   after every change, and once at the start: how many are on
//   config.powers   { spawn, on: { id: false } }: what rules.js reads; the same object
//                   always, so a change counts from the next pickup. Everything off: none
(function (root) {
  'use strict';
  const X = root.PergamonRicochet, P = X.powers;
  const TITLES = { offensive: 'Offensive', defensive: 'Defensive', mobility: 'Mobility', tactical: 'Tactical' };

  function createPowerConfig(o) {
    let saved = null;
    try { saved = JSON.parse(root.localStorage.getItem(o.key)); } catch (e) { /* none, or unreadable */ }
    const off = saved && Array.isArray(saved.off) ? saved.off : [];
    const powers = { spawn: true, on: {} };
    P.ROSTER.forEach(p => { powers.on[p.id] = !off.includes(p.id); });

    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const all = el('div', 'ricochet-powers-all');
    const buttons = [['All on', true], ['All off', false]].map(([text, on]) => {
      const b = el('button', 'game-button', text);
      b.type = 'button';
      b.addEventListener('click', () => { for (const id in powers.on) powers.on[id] = on; show(true); });
      return b;
    });
    all.append(...buttons);
    o.box.append(all);
    for (const kind in TITLES) {
      const set = el('fieldset', 'game-section');
      const list = el('div');
      for (const p of P.ROSTER.filter(q => q.kind === kind)) {
        const row = el('label', 'ricochet-power'), img = el('img'), words = el('span'), i = el('input', 'ricochet-switch'), text = el('span', 'game-note', p.text);
        Object.assign(img, { src: X.powerArt.icon(p.id), alt: '', width: 34, height: 34 });
        Object.assign(i, { type: 'checkbox', name: 'ricochet-power', value: p.id, autocomplete: 'off' });
        text.id = 'ricochet-power-' + p.id;
        i.setAttribute('role', 'switch');
        i.setAttribute('aria-label', p.name);
        i.setAttribute('aria-describedby', text.id);
        words.append(el('span', 'ricochet-power-name', p.name), text);
        row.append(img, words, i);
        list.append(row);
      }
      set.append(el('legend', 'game-label', TITLES[kind]), list);
      o.box.append(set);
    }
    const boxes = [...o.box.querySelectorAll('[name="ricochet-power"]')];

    function show(keep) {
      boxes.forEach(b => { b.checked = powers.on[b.value]; });
      if (keep) try { root.localStorage.setItem(o.key, JSON.stringify({ off: boxes.filter(b => !b.checked).map(b => b.value) })); } catch (e) { /* no storage */ }
      o.onChange(boxes.filter(b => b.checked).length, boxes.length);
    }
    o.box.addEventListener('change', e => { powers.on[e.target.value] = e.target.checked; show(true); });
    show(false);
    return { powers };
  }

  X.powerConfig = { createPowerConfig };
})(window);
