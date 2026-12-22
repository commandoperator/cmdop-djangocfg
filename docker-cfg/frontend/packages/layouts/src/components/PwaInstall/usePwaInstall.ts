'use client';

import { useCallback, useSyncExternalStore } from 'react';

import { useBrowserDetect, useIsPwa, useIsTouch } from '@djangocfg/ui-core/hooks';

import { classifyInstallRoute, type InstallRoute } from './decide';
import {
  getInstallState,
  getServerInstallState,
  openNativeInstall,
  pausePwaInstall,
  subscribeInstall,
  type InstallOutcome,
  type InstallState,
} from './store';

export interface UsePwaInstallReturn {
  /** How this visitor can install; `none` when they cannot or already have. */
  route: InstallRoute;
  canInstall: boolean;
  /** Opens the browser's own dialog (`route === 'native'`); call it from a click. Other routes need the steps shown. */
  install: () => Promise<InstallOutcome>;
  /** Holds the automatic offer back; call the returned function to let it appear again. */
  pause: () => () => void;
}

/** @internal The whole state behind the hook. */
export function useInstallState(desktop: boolean): { route: InstallRoute; state: InstallState } {
  const state = useSyncExternalStore(subscribeInstall, getInstallState, getServerInstallState);
  const standalone = useIsPwa();
  const touch = useIsTouch();
  const browser = useBrowserDetect();
  // An iPad says it is a Mac; only the touch screen tells them apart.
  const ipad =
    /macintosh/i.test(browser.userAgent) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1;
  const route = classifyInstallRoute({
    // Not known yet (server, first render): nothing is offered.
    installed: standalone || state.installed || state.memory === null || state.memory.installedAt !== undefined,
    touch,
    desktop,
    inApp: browser.isInAppBrowser,
    ios: browser.isIOSBrowser || ipad,
    native: state.native,
  });
  return { route, state };
}

/** The decision without our look, for a project's own button or page. */
export function usePwaInstall({ desktop = true }: { desktop?: boolean } = {}): UsePwaInstallReturn {
  const { route } = useInstallState(desktop);
  const install = useCallback(() => openNativeInstall(), []);
  return { route, canInstall: route !== 'none', install, pause: pausePwaInstall };
}
