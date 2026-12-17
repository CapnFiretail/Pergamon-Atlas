// Atlas Studio › Infrastructure › Monitoring: a first, honest renderer. No
// verified data source (worker status, Claude activity, telemetry) is integrated
// yet, so every signal is shown as unknown. Nothing is fetched, counted or
// implied to be live. When a source is verified, feed its state into SIGNALS
// (see status.js for the states) rather than adding text here.
(function () {
  'use strict';
  const ns = window.PergamonStudio = window.PergamonStudio || {};

  const SIGNALS = [
    { id: 'worker', name: 'Worker availability', icon: 'services', state: 'unknown',
      text: 'Whether the Atlas worker can take work is not known. No worker status source is connected.' },
    { id: 'claude', name: 'Claude activity', icon: 'workflows', state: 'unknown',
      text: 'What Claude is working on, if anything, is not known. No activity source is connected.' },
    { id: 'telemetry', name: 'Telemetry freshness', icon: 'analytics', state: 'unknown',
      text: 'When data was last received is not known. No telemetry source is connected, so there is no last-updated time.' }
  ];

  function render(view, ctx) {
    const { el, header } = ctx;
    view.append(header('Monitoring', 'The health of the site and its services. Nothing here is live yet: each signal stays unknown until a verified data source is connected.'));
    const list = el('ul', 'st-cards');
    list.setAttribute('aria-label', 'Monitoring signals');
    SIGNALS.forEach(s => list.append(ns.status.card(ctx, s)));
    view.append(list);
  }

  ns.monitoring = { SIGNALS };
  ns.app.register('infrastructure/monitoring', { render });
})();
