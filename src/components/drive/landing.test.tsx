import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Landing } from './landing.tsx'

const theme = vi.hoisted(() => ({ theme: 'light', toggleTheme: vi.fn() }))
vi.mock('../../context/theme-provider.tsx', () => ({ useTheme: () => theme }))

afterEach(() => {
  cleanup()
  theme.theme = 'light'
  theme.toggleTheme.mockClear()
})

describe('VYDRIA landing', () => {
  it('does not open the inherited EVM wallet flow', () => {
    const view = render(<Landing />)
    const iframe = view.container.querySelector('iframe')
    if (!iframe?.contentWindow) throw new Error('Missing landing iframe')

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: location.origin,
          source: iframe.contentWindow,
          data: 'open-drive',
        })
      )
    })

    expect(view.container.querySelector('[role="dialog"]')).toBeNull()
  })

  it('only accepts theme messages from its own iframe', () => {
    render(<Landing />)
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: location.origin,
          source: window,
          data: 'toggle-theme',
        })
      )
    })
    expect(theme.toggleTheme).not.toHaveBeenCalled()
  })

  it('syncs theme changes to the iframe and accepts its theme toggle', () => {
    const view = render(<Landing />)
    const iframe = view.container.querySelector('iframe')
    if (!iframe?.contentWindow) throw new Error('Missing landing iframe')
    const postMessage = vi.spyOn(iframe.contentWindow, 'postMessage')

    fireEvent.load(iframe)
    expect(postMessage).toHaveBeenLastCalledWith({ type: 'drive-theme', theme: 'light' }, location.origin)

    theme.theme = 'dark'
    view.rerender(<Landing />)
    expect(postMessage).toHaveBeenLastCalledWith({ type: 'drive-theme', theme: 'dark' }, location.origin)

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: location.origin,
          source: iframe.contentWindow,
          data: 'toggle-theme',
        })
      )
    })
    expect(theme.toggleTheme).toHaveBeenCalledOnce()
  })
})
