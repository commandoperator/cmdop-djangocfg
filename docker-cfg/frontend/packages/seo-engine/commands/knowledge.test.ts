import assert from 'node:assert/strict';
import { test } from 'node:test';
import { knowledgePage } from './knowledge.js';

test('MDX index includes prose and literal code, never expressions or imports', () => {
  const page = knowledgePage([
    '---', 'title: "Example"', 'description: A test page', '---', '',
    'import Secret from "./implementation"', '', '# Heading', '',
    'Use **DatabaseConfig** with `port`.', '',
    '{privateExpression}', '', '<Callout>Visible text</Callout>', '',
    '~~~python', 'port = 5432', '~~~',
  ].join('\n'), '/configuration/database');
  assert.equal(page.title, 'Example');
  assert.equal(page.category, 'configuration');
  assert.match(page.content, /Use DatabaseConfig with port/);
  assert.match(page.content, /Visible text/);
  assert.match(page.content, /port = 5432/);
  assert.doesNotMatch(page.content, /privateExpression|implementation|import Secret/);
});
test('component-only landing uses its public description', () => {
  assert.equal(knowledgePage('---\ntitle: Landing\ndescription: Public overview\n---\n\n<Hero />', '/').content,
    'Public overview');
});
