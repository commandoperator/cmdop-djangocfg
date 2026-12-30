import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'

import { visitorChatHeaders } from '../src/visit/chat.ts'

afterEach(() => { delete globalThis.window })

const browser = (kept) => { globalThis.window = { sessionStorage: { getItem: (name) => kept[name] ?? null } } }

test('a visitor who wrote in the chat sends its token, anybody else nothing', () => {
  assert.deepEqual(visitorChatHeaders(), {}, 'on the server')
  browser({})
  assert.deepEqual(visitorChatHeaders(), {})
  browser({ 'djangocfg.chat.visitor.token': 'signed', 'other.token': 'mine' })
  assert.deepEqual(visitorChatHeaders(), { 'X-Visitor-Token': 'signed' })
  assert.deepEqual(visitorChatHeaders('other'), { 'X-Visitor-Token': 'mine' })
})

test('a browser that forbids its storage costs the header, not the form', () => {
  globalThis.window = { get sessionStorage() { throw new Error('forbidden') } }
  assert.deepEqual(visitorChatHeaders(), {})
})

test('the chat keeps its token where this looks for it', () => {
  const widget = readFileSync(new URL('../../../widgets/chat/src/assistant/session/threads/visitor.ts', import.meta.url), 'utf8')
  assert.match(widget, /createVisitorStore\(key = 'djangocfg\.chat\.visitor'/)
  assert.match(widget, /setToken: \(token\) => write\('token', token\)/)
  assert.match(widget, /const HEADER = 'X-Visitor-Token'/)
})
