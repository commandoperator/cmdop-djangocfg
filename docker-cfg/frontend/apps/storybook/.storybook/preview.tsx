import './preview-globals.css';
import type { Preview } from '@storybook/nextjs-vite';
import { withThemeFromJSXProvider } from '@storybook/addon-themes';
import { configure } from 'storybook/test';
import { presetGlobalType, withPreset } from './preview/preset-switcher';
import { deviceGlobalType, displayModeGlobalType, safeAreaGlobalType, withDisplayMode } from './preview/display-mode-switcher';
import { withStoryHarness } from './preview/story-harness';
import { ThemedDocsContainer } from './preview/theme-docs-container';
import { CanvasThemeClass, canvasThemes, firstTheme } from './preview/theme-class-provider';
import { storyLifecycle } from './preview/lifecycle';
import { disableMediaCaptureUnderTest } from './preview/headless-media';
import { beginConsoleCapture, endConsoleCapture } from './preview/console-gate';
import { checkStoryImages } from './preview/image-gate';
import { checkControlNames } from './preview/name-gate';
import { beginRenderLoopWatch, endRenderLoopWatch, withRenderLoopGuard } from './preview/render-loop-guard';

// `waitFor` and `findBy` give up after a second by default. On a loaded machine a correct story then fails (the stand, load 60, 2026-12-30).
// What is waited for stays as strict; a story that never gets there still fails, inside the 15 seconds of the test.
configure({ asyncUtilTimeout: 5000 });

disableMediaCaptureUnderTest();

/**
 * Storybook preview config — global parameters + decorators.
 *
 * Provider strategy:
 *   - addon-themes owns selection, toolbar and story locks. Its JSX-provider
 *     strategy applies the single canvas class writer in the React layout commit.
 *     Token CSS does the rest; no persistent app theme provider is mounted.
 *   - We intentionally do NOT mount `@djangocfg/ui-core/theme#ThemeProvider`
 *     in the global decorator. It also writes to `html.className` from
 *     localStorage and would race against addon-themes. Stories that need
 *     `useThemeContext()` should wrap themselves locally.
 *   - `TooltipProvider` + `DialogProvider` are required by lots of ui-core
 *     components and have no side effects — safe at the global level.
 *
 * MSW loader is added in phase 4 (demo migration).
 */

const preview: Preview = {
  beforeEach: (context) => {
    beginConsoleCapture();
    beginRenderLoopWatch();
    return storyLifecycle(context);
  },
  // `afterEach`, not the `beforeEach` cleanup: Storybook runs this inside the
  // story's own lifecycle, so a console write fails the story that made it
  // rather than the one that happens to run next.
  afterEach: async (context) => {
    endRenderLoopWatch(context);
    endConsoleCapture(context);
    await checkStoryImages(context);
    await checkControlNames(context);
  },
  parameters: {
    // Stories use the local placeholders in public/workbench/img/; a remote image fails the story (image-gate.ts).
    forbidExternalImages: true,
    layout: 'padded',
    backgrounds: { disabled: true },
    // Phone and tablet presets for the PWA / drawer review (see the Display mode and Safe area toolbar items).
    viewport: {
      options: {
        iphone14: { name: 'iPhone 14 (390x844)', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        iphoneSe: { name: 'iPhone SE (375x667)', styles: { width: '375px', height: '667px' }, type: 'mobile' },
        iphone16: { name: 'iPhone 16 Pro (402x874)', styles: { width: '402px', height: '874px' }, type: 'mobile' },
        iphone14ProMax: { name: 'iPhone Pro Max (430x932)', styles: { width: '430px', height: '932px' }, type: 'mobile' },
        iphone13mini: { name: 'iPhone mini (375x812)', styles: { width: '375px', height: '812px' }, type: 'mobile' },
        ipadMini: { name: 'iPad mini (768x1024)', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
      },
    },
    nextjs: { appDirectory: true },
    a11y: { test: 'todo' },
    docs: {
      codePanel: true,
      // Theme the autodocs page to match the preview toolbar toggle.
      container: ThemedDocsContainer,
    },
    options: {
      storySort: {
        order: [
          'Welcome',
          'UI Core',
          'UI Tools',
          'Layouts',
          'Payments',
          'Devtools',
          'API Client',
          'i18n',
          'Next.js Utils',
          '_smoke',
        ],
      },
    },
  },
  initialGlobals: { preset: 'default', device: 'off', displayMode: 'auto', safeArea: 'none' },
  globalTypes: { preset: presetGlobalType, device: deviceGlobalType, displayMode: displayModeGlobalType, safeArea: safeAreaGlobalType },
  // Storybook applies decorators in array order, the first one innermost: the render-loop guard measures the story
  // itself, not the providers around it.
  decorators: [
    withRenderLoopGuard,
    withPreset,
    withDisplayMode,
    withThemeFromJSXProvider({
      Provider: CanvasThemeClass,
      themes: canvasThemes,
      defaultTheme: firstTheme,
    }),
    withStoryHarness,
  ],
};

export default preview;
