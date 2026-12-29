// @vitest-environment jsdom
/** What a visitor of a production site gets of the devtools: nothing over the page, and their own shortcuts. */
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../internal', async (original) => ({ ...(await original<typeof import('../internal')>()), isDevelopment: false }))

import { DevtoolsButton } from '../panel/DevtoolsButton'

let host: HTMLDivElement
let root: Root
const draw = () => act(async () => root.render(<DevtoolsButton />))
/** Whether the browser may go on with its own meaning of ⌘D. */
const pressCmdD = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', code: 'KeyD', metaKey: true, bubbles: true, cancelable: true }))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  window.history.replaceState(null, '', '/')
})

describe('DevtoolsButton for a visitor', () => {
  it('lays nothing over the page and leaves ⌘D to the browser', async () => {
    await draw()
    expect(host.innerHTML).toBe('')
    expect(pressCmdD()).toBe(true)
  })

  it('is there after ?debug=1', async () => {
    window.history.replaceState(null, '', '/?debug=1')
    await draw()
    expect(host.querySelector('button')?.getAttribute('aria-label')).toBe('Open devtools')
    let went = true
    await act(async () => { went = pressCmdD() })
    expect(went).toBe(false)
  })
})
