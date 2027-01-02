import type { PublicKey, Transaction } from '@solana/web3.js'
export const treasury: string
export const usdc: string
export function ata(wallet: PublicKey): PublicKey
export function payment(details: {
  seller: string
  buyer: string
  cents: number
  order: string
  blockhash: string
}): Transaction
