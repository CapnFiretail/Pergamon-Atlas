// /handbook/: what the page shows. Verified administrators (admin-access.js, the
// site's one check) get the Handbook, whose styles and scripts
// load only then; everyone else gets a generic access-denied notice that
// doesn't name the Handbook. Signing out (or into a non-admin account) while
// the page is open replaces the Handbook with the notice at once.
(function () {
  'use strict';
  const root = document.getElementById('handbook-root');
  const access = window.PergamonAdmin;
  if (typeof window.loadSnippets === 'function') window.loadSnippets('');
  if (!root) return;

  const ASSETS = [
    { css: '/styles/handbook.css' },
    { js: '/scripts/design/typography.js', ready: () => !!(window.PergamonDesign && window.PergamonDesign.typography) },
    { js: '/scripts/handbook/handbook.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.app) },
    { js: '/scripts/handbook/typography-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.typographyPage) },
    { js: '/scripts/design/colors.js', ready: () => !!(window.PergamonDesign && window.PergamonDesign.colors) },
    { js: '/scripts/handbook/colors-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.colorsPage) },
    { js: '/scripts/design/surfaces.js', ready: () => !!(window.PergamonDesign && window.PergamonDesign.surfaces) },
    { js: '/scripts/handbook/spacing-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.spacingPage) },
    // Atlas Grid: the engine, the widget sizing contracts and the renderer.
    { css: '/styles/grid.css' },
    { js: '/scripts/grid/atlas-grid.js', ready: () => !!(window.PergamonGrid && window.PergamonGrid.validateLayout) },
    { js: '/scripts/grid/widget-types.js', ready: () => !!(window.PergamonGrid && window.PergamonGrid.widgetTypes) },
    { js: '/scripts/grid/renderer.js', ready: () => !!(window.PergamonGrid && window.PergamonGrid.renderer) },
    { js: '/scripts/handbook/vision-content.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.vision) },
    { js: '/scripts/handbook/vision-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.visionPage) },
    // The component library, for the Widgets page's live previews.
    { css: '/styles/components/feature-banner.css' },
    { css: '/styles/components/content-card.css' },
    { css: '/styles/components/carousel.css' },
    { css: '/styles/components/atlas-navigation.css' },
    { css: '/styles/components/page-heading.css' },
    { css: '/styles/components/card-grid.css' },
    { js: '/scripts/glide.js', ready: () => !!window.PergamonGlide },
    { js: '/scripts/components/feature-banner.js', ready: () => !!(window.PergamonComponents && window.PergamonComponents.featureBanner) },
    { js: '/scripts/components/content-card.js', ready: () => !!(window.PergamonComponents && window.PergamonComponents.contentCard) },
    { js: '/scripts/components/carousel.js', ready: () => !!(window.PergamonComponents && window.PergamonComponents.carousel) },
    { js: '/scripts/components/atlas-navigation.js', ready: () => !!(window.PergamonComponents && window.PergamonComponents.atlasNavigation) },
    { js: '/scripts/components/page-heading.js', ready: () => !!(window.PergamonComponents && window.PergamonComponents.pageHeading) },
    { js: '/scripts/components/card-grid.js', ready: () => !!(window.PergamonComponents && window.PergamonComponents.cardGrid) },
    // The Game Library's names and states, for its entry there.
    { js: '/scripts/cms/pages.js', ready: () => !!(window.PergamonCMS && window.PergamonCMS.pages) },
    { js: '/scripts/cms/widgets.js', ready: () => !!(window.PergamonCMS && window.PergamonCMS.widgets) },
    { js: '/scripts/cms/content.js', ready: () => !!(window.PergamonCMS && window.PergamonCMS.content) },
    { js: '/scripts/cms/library.js', ready: () => !!(window.PergamonCMS && window.PergamonCMS.library) },
    { js: '/scripts/handbook/component-examples.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.componentExamples) },
    { js: '/scripts/handbook/widgets-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.widgetsPage) },
    // Library › Elements and Layouts: the game elements and the game
    // workspaces (split and arcade), drawn by their own styles.
    { css: '/styles/game-workspace.css' },
    { css: '/styles/arcade-workspace.css' },
    { css: '/styles/dual-workspace.css' },
    { css: '/styles/trio-workspace.css' },
    { css: '/styles/game-elements.css' },
    { js: '/scripts/handbook/elements-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.elementsPage) },
    { js: '/scripts/handbook/layouts-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.layoutsPage) },
    { js: '/scripts/handbook/grid-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.gridPage) },
    // Canvas design: shared by the Layout Lab and the Node Canvas.
    { css: '/styles/canvas-kit.css' },
    { js: '/scripts/design/canvas-kit.js', ready: () => !!(window.PergamonDesign && window.PergamonDesign.canvasKit) },
    // Layout Lab: the editing engine, its controller and decorations.
    { css: '/styles/grid-editor.css' },
    { js: '/scripts/grid/editor.js', ready: () => !!(window.PergamonGrid && window.PergamonGrid.editor) },
    { js: '/scripts/grid/overlay.js', ready: () => !!(window.PergamonGrid && window.PergamonGrid.overlay) },
    { js: '/scripts/grid/interaction.js', ready: () => !!(window.PergamonGrid && window.PergamonGrid.interaction) },
    { js: '/scripts/handbook/layout-lab.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.layoutLab) },
    // Node Canvas: the canvas Atlas Studio uses, drawn live.
    { css: '/styles/canvas.css' },
    { js: '/scripts/canvas/geometry.js', ready: () => !!(window.PergamonCanvas && window.PergamonCanvas.geometry) },
    { js: '/scripts/canvas/renderer.js', ready: () => !!(window.PergamonCanvas && window.PergamonCanvas.renderer) },
    { js: '/scripts/canvas/interaction.js', ready: () => !!(window.PergamonCanvas && window.PergamonCanvas.interaction) },
    { js: '/scripts/handbook/canvas-page.js', ready: () => !!(window.PergamonHandbook && window.PergamonHandbook.canvasPage) }
  ];
  let loading = null;
  let shown = null;                    // 'handbook' | 'denied'

  function load(a) {
    if (a.css) {
      if (document.querySelector(`link[href="${a.css}"]`)) return Promise.resolve();
      return new Promise(resolve => {
        const l = document.createElement('link');
        l.rel = 'stylesheet'; l.href = a.css;
        l.onload = l.onerror = () => resolve();
        document.head.append(l);
      });
    }
    if (a.ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = a.js; s.async = false;         // keep order: registry before the pages
      s.onload = () => (a.ready() ? resolve() : reject(new Error(a.js)));
      s.onerror = () => reject(new Error(a.js));
      document.head.append(s);
    });
  }

  function denied() {
    if (shown === 'denied') return;
    shown = 'denied';
    if (window.PergamonHandbook && window.PergamonHandbook.app) window.PergamonHandbook.app.stop();
    document.title = 'Pergamon Atlas';
    root.removeAttribute('aria-busy');
    root.innerHTML =
      '<section class="pa-placeholder" aria-labelledby="denied-title">' +
        '<svg class="pa-placeholder-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/></svg>' +
        '<h1 id="denied-title">Access denied</h1>' +
        '<p>You don’t have permission to view this page.</p>' +
        '<div class="pa-placeholder-actions"><a class="is-primary" href="/">Go to the homepage</a></div>' +
      '</section>';
  }

  function handbook() {
    if (shown === 'handbook') return;
    loading = loading || Promise.all(ASSETS.map(load));
    loading.then(() => {
      if (!access.isAdmin()) return;               // signed out while loading
      if (shown === 'handbook') return;            // verify() and onChange can both get here
      shown = 'handbook';
      root.removeAttribute('aria-busy');
      window.PergamonHandbook.app.start(root);
    }, () => { loading = null; denied(); });
  }

  if (!access) { denied(); return; }
  access.verify().then(ok => (ok ? handbook() : denied()));
  access.onChange(ok => (ok ? handbook() : denied()));
})();
