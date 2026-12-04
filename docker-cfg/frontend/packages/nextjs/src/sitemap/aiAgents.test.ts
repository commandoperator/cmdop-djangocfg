import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AI_AGENT_ROBOTS_TOKENS, createRobotsTxtRoute, renderRobotsTxt } from './aiAgents';
import { createRobots } from './robots';

const groups = (text: string) => text.trim().split('\n\n').filter((g) => g.includes('User-agent'));

test('allow (default) adds nothing', () => {
  const rules = createRobots({ host: 'https://example.com' })().rules;
  assert.deepEqual(rules, [{ userAgent: '*', allow: '/', disallow: ['/account/', '/auth', '/api/'] }]);
  assert.ok(!renderRobotsTxt({}).includes('Content-Signal'));
});

test('deny adds the token group and never disallows / for *', () => {
  const rules = createRobots({ host: 'https://example.com', aiAgents: { mode: 'deny' } })().rules;
  assert.deepEqual(rules, [
    { userAgent: '*', allow: '/', disallow: ['/account/', '/auth', '/api/'] },
    { userAgent: [...AI_AGENT_ROBOTS_TOKENS], disallow: '/' },
  ]);
});

test('text form carries the signal lines in the * group', () => {
  const text = renderRobotsTxt({
    aiAgents: { mode: 'deny', policyUrl: 'https://example.com/ai-policy' },
    disallow: ['/', '/api/'],
  });
  const [ai = '', star = ''] = groups(text);
  assert.ok(ai.includes('User-agent: GPTBot'));
  assert.ok(ai.split('\n').includes('Disallow: /'));
  assert.deepEqual(star.split('\n'), [
    'User-agent: *',
    'Content-Signal: search=yes, ai-input=no, ai-train=no',
    'Content-Usage: train-ai=n, ai-use=n',
    'Allow: /',
    'Disallow: /api/',
  ]);
  assert.ok(text.includes('# Policy: https://example.com/ai-policy'));
});

test('route handler serves text/plain', async () => {
  const response = createRobotsTxtRoute({ aiAgents: { mode: 'deny' } })();
  assert.ok(response.headers.get('Content-Type')?.includes('text/plain'));
  assert.ok((await response.text()).includes('User-agent: ClaudeBot'));
});

test('commercial preset reserves training while search and user agents inherit private-path rules', () => {
  const options = {
    host: 'https://example.com', disallow: ['/account/'],
    aiAgents: { mode: 'protect-commercial' as const },
  };
  const rules = createRobots(options)().rules;
  const [training = '', wildcard = ''] = groups(renderRobotsTxt(options));
  const denied = training.split('\n').filter((line) => line.startsWith('User-agent: ')).map((line) => line.slice(12));
  assert.ok(denied.includes('GPTBot'));
  assert.ok(denied.includes('Applebot-Extended'));
  for (const allowed of ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Agent']) {
    assert.ok(!denied.includes(allowed), allowed);
  }
  assert.deepEqual(rules, [
    { userAgent: '*', allow: '/', disallow: ['/account/'] },
    { userAgent: denied, disallow: '/' },
  ]);
  assert.ok(wildcard.includes('Disallow: /account/'));
  assert.ok(wildcard.includes('Content-Signal: search=yes, ai-input=yes, ai-train=no'));
  assert.ok(wildcard.includes('Content-Usage: train-ai=n\n'));
});

test('named presets preserve legacy robots results', () => {
  for (const [name, old] of [['allow-all', 'allow'], ['deny-all', 'deny']] as const) {
    assert.equal(renderRobotsTxt({ aiAgents: { mode: name } }), renderRobotsTxt({ aiAgents: { mode: old } }));
  }
});

test('commercial preset preserves private wildcard rules and a closed site', () => {
  const aiAgents = { mode: 'protect-commercial' } as const;
  assert.ok(renderRobotsTxt({ aiAgents }).includes('Disallow: /account/'));
  const closed = { host: 'https://example.com', disallow: ['/'], aiAgents };
  assert.ok(!renderRobotsTxt(closed).includes('Allow: /'));
  const rules = createRobots(closed)().rules;
  assert.ok(Array.isArray(rules));
  assert.deepEqual(rules[0], { userAgent: '*', disallow: ['/'] });
});
