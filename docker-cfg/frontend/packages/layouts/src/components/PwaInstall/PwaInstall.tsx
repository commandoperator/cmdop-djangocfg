'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAnalytics } from '@djangocfg/analytics';
import { useLocation, useMediaQuery } from '@djangocfg/ui-core/hooks';

import { isManifestMissing } from '../../layouts/AppLayout/pwaMeta';
import { useProjectName } from '../../shared/ProjectContext';
import { isAutomated } from '../LocaleSuggestion/decide';
import { isHiddenOn, mayShow, type InstallRoute } from './decide';
import { usePwaInstallCopy, type PwaInstallCopy } from './i18n';
import { PwaInstallSheet, PwaInstallView } from './PwaInstallView';
import { openNativeInstall, remember } from './store';
import type { PwaInstallConfig, PwaInstallEvent } from './types';
import { useInstallState } from './usePwaInstall';

const RETRY_MS = 2000;
/** Google's sign-in prompt draws itself outside React. */
const GOOGLE_PROMPT = '#credential_picker_container, #credential_picker_iframe';

/** Name, icon and words, from the config, else from the page. */
export function useOfferFacts({ name, icon, messages }: Pick<PwaInstallConfig, 'name' | 'icon' | 'messages'>): {
  copy: PwaInstallCopy;
  name: string;
  icon?: string;
} {
  const base = usePwaInstallCopy();
  const project = useProjectName();
  const [page, setPage] = useState<{ name?: string; icon?: string }>({});
  useEffect(() => {
    setPage({
      name: document.querySelector<HTMLMetaElement>('meta[name="application-name"]')?.content.trim() || undefined,
      icon: document.querySelector<HTMLLinkElement>('link[rel~="apple-touch-icon"]')?.href,
    });
  }, []);
  const copy = useMemo(() => ({ ...base, ...messages }), [base, messages]);
  return { copy, name: name ?? page.name ?? (project || copy.thisApp), icon: icon ?? page.icon };
}

/**
 * Offers to install the site as an app, once in a while and quietly. Mounted by `BaseApp pwaInstall`.
 *
 * Renders nothing on the server and on the first client render, nothing without a manifest, for crawlers, in the
 * installed app, and nothing until the visit, the silence after a "no" and the delay allow it.
 * `?install-prompt=1` shows it on purpose.
 */
export function PwaInstall(config: PwaInstallConfig) {
  const { variant = 'auto', minVisits = 2, delayMs = 8000, cooldownDays = 14, desktop = true } = config;
  const { allowNever = true, offsetBottom, hideOn, onEvent } = config;
  const { route, state } = useInstallState(desktop);
  const { pathname } = useLocation();
  const wide = useMediaQuery('(min-width: 768px)');
  const facts = useOfferFacts(config);
  const { event: track } = useAnalytics();
  const [due, setDue] = useState(false);
  const [steps, setSteps] = useState(false);

  const report = useRef<(event: PwaInstallEvent) => void>(() => {});
  report.current = onEvent ?? ((name) => track(`pwa_install_${name}`, { category: 'engagement' }));

  const { memory } = state;
  const allowed = memory !== null && mayShow(memory, { minVisits, cooldownDays }, Date.now());

  // The browser confirms an install made here or from its own menu.
  useEffect(() => {
    if (state.installed) report.current('installed');
  }, [state.installed]);

  useEffect(() => {
    setDue(false);
    if (route === 'none' || isManifestMissing(document)) return;
    const forced = new URLSearchParams(window.location.search).get('install-prompt') === '1';
    if (!forced && (!allowed || isAutomated(navigator.userAgent, navigator.webdriver))) return;
    let timer = window.setTimeout(function appear() {
      if (document.hidden || document.querySelector(GOOGLE_PROMPT)) timer = window.setTimeout(appear, RETRY_MS);
      else setDue(true);
    }, forced ? 300 : delayMs);
    return () => window.clearTimeout(timer);
  }, [route, allowed, delayMs]);

  const visible = due && route !== 'none' && !state.paused && !isHiddenOn(pathname, hideOn);
  useEffect(() => {
    if (visible) report.current('shown');
  }, [visible]);

  const close = useCallback((event: 'dismissed' | 'declined' | 'never') => {
    report.current(event);
    setDue(false);
    setSteps(false);
    if (event === 'never') remember({ never: true });
    else remember({ dismissedAt: Date.now(), dismissals: (memory?.dismissals ?? 0) + 1 });
  }, [memory]);

  const act = useCallback(async () => {
    if (route !== 'native') {
      setSteps(true);
      return;
    }
    setDue(false);
    const outcome = await openNativeInstall();
    if (outcome === 'accepted') report.current('accepted');
    else if (outcome === 'dismissed') close('declined');
  }, [route, close]);

  if (!visible) return null;
  const offer: Exclude<InstallRoute, 'none'> = route;
  const look = variant === 'auto' ? (wide ? 'card' : 'bar') : variant;
  const never = () => close('never');

  if (steps) {
    return (
      <PwaInstallSheet
        {...facts}
        route={offer}
        open
        onOpenChange={(open) => {
          if (!open) close('dismissed');
        }}
        onNever={allowNever ? never : undefined}
      />
    );
  }
  return (
    <PwaInstallView
      {...facts}
      route={offer}
      variant={look}
      allowNever={allowNever}
      offsetBottom={offsetBottom}
      onAct={() => void act()}
      onDismiss={() => close('dismissed')}
      onNever={never}
    />
  );
}
