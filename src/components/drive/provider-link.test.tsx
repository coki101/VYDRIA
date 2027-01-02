import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ProviderLink } from './provider-link.tsx'

const mocks = vi.hoisted(() => ({ resolve: vi.fn() }))
vi.mock('../../lib/filecoin-pin/provider-explorer.ts', () => ({
  resolveProviderExplorerLink: mocks.resolve,
}))

beforeEach(() => {
  mocks.resolve.mockReset()
})

it('waits for the provider explorer address before rendering its link', async () => {
  mocks.resolve.mockResolvedValue('https://pdp.filecoin.cloud/mainnet/providers/0x1234')

  render(<ProviderLink network="mainnet" providerId="4" />)

  const link = await screen.findByRole('link', { name: 'Provider' })
  expect(link.getAttribute('href')).toBe('https://pdp.filecoin.cloud/mainnet/providers/0x1234')
  expect(mocks.resolve).toHaveBeenCalledWith('4', 'mainnet')
})

it('shows a retry action after a failed lookup and resolves it after retry', async () => {
  mocks.resolve
    .mockRejectedValueOnce(new Error('RPC unavailable'))
    .mockResolvedValueOnce('https://pdp.filecoin.cloud/mainnet/providers/0x1234')

  render(<ProviderLink network="mainnet" providerId="4" />)

  const retry = await screen.findByRole('button', { name: 'Provider · retry' })
  expect(retry.getAttribute('title')).toBe('Unable to load provider address. Click to retry.')
  fireEvent.click(retry)

  const link = await screen.findByRole('link', { name: 'Provider' })
  expect(link.getAttribute('href')).toBe('https://pdp.filecoin.cloud/mainnet/providers/0x1234')
  expect(mocks.resolve).toHaveBeenCalledTimes(2)
})
