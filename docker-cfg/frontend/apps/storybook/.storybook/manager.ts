import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming';

// The sidebar and the browser tab name the project, not "Storybook"; each project sets its own title and link.
// The dev server usually runs in a container, where "open in editor" cannot reach the developer's editor.
addons.setConfig({
  // The addon panel (Controls, Actions, Interactions) starts closed; open it with A when needed (owner, 2026-12-02).
  showPanel: false,
  theme: create({ base: 'light', brandTitle: 'Django-CFG' }),
  toolbar: { 'open-in-editor': { hidden: true } },
});

// The tab title is "<story> ⋅ Storybook" whatever the theme says; name the project there too.
const titleEl = document.querySelector('title');
if (titleEl) {
  new MutationObserver(() => {
    if (document.title.endsWith('⋅ Storybook')) document.title = document.title.replace(/Storybook$/, 'Django-CFG');
  }).observe(titleEl, { childList: true });
}
