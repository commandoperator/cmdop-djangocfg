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
