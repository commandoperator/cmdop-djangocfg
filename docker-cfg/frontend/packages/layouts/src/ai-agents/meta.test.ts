// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { AI_AGENT_META_SCRIPT, aiAgentMetadata, mergeRobotsContent } from './meta';
import { policyFromBackend } from './types';

const deny = { mode: 'deny' as const, policyUrl: '/ai-policy' };

describe('aiAgentMetadata', () => {
  it('allow emits nothing', () => {
    expect(aiAgentMetadata({ mode: 'allow' })).toEqual({});
    expect(aiAgentMetadata(undefined, 'noindex')).toEqual({ robots: 'noindex' });
  });

  it('deny merges with an existing robots value and adds tdm-reservation', () => {
    expect(aiAgentMetadata(deny, 'noindex, nofollow')).toEqual({
      robots: 'noindex, nofollow, noai, noimageai',
      other: { 'tdm-reservation': '1' },
    });
    expect(aiAgentMetadata(deny).robots).toBe('noai, noimageai');
  });

  it('merge drops duplicates case-insensitively', () => {
    expect(mergeRobotsContent('NOAI, index', ['noai', 'noimageai'])).toBe('NOAI, index, noimageai');
  });

  it('keeps the commercial policy and existing indexing rules in server metadata', () => {
    const policy = policyFromBackend({ mode: 'protect-commercial', policy_url: '/ai-policy' });
    expect(policy.mode).toBe('protect-commercial');
    expect(aiAgentMetadata(policy, 'noindex, nofollow')).toEqual({
      robots: 'noindex, nofollow', other: { 'tdm-reservation': '1' },
    });
  });

  it('maps the backend JSON', () => {
    expect(policyFromBackend({ mode: 'allow' })).toEqual({ mode: 'allow' });
    expect(policyFromBackend({ mode: 'deny', policy_url: 'https://example.com/ai-policy', notice: 'x' })).toEqual({
      mode: 'deny',
      policyUrl: 'https://example.com/ai-policy',
      notice: 'x',
    });
  });
});

describe('AI_AGENT_META_SCRIPT', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });

  const run = () => new Function(AI_AGENT_META_SCRIPT)();

  it('merges into the existing robots meta, keeping noindex', () => {
    document.head.innerHTML = '<meta name="robots" content="noindex, nofollow">';
    run();
    expect(document.head.querySelectorAll('meta[name="robots"]')).toHaveLength(1);
    expect(document.head.querySelector('meta[name="robots"]')!.getAttribute('content')).toBe(
      'noindex, nofollow, noai, noimageai',
    );
    expect(document.head.querySelector('meta[name="tdm-reservation"]')!.getAttribute('content')).toBe('1');
  });

  it('adds a robots meta when there is none, and is idempotent', () => {
    run();
    run();
    expect(document.head.querySelector('meta[name="robots"]')!.getAttribute('content')).toBe('noai, noimageai');
    expect(document.head.querySelectorAll('meta[name="tdm-reservation"]')).toHaveLength(1);
  });
});
