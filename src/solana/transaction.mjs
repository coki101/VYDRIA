import { PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import { Buffer } from 'buffer'

export const treasury = 'GzLgSgkR2a1ZQeY5L4GZDmKGdoxFRrzULskvGdRuMjcd'
export const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const mint = new PublicKey(usdc)
const token = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const associated = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
const meta = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isSigner, isWritable })
export function ata(wallet) {
  return PublicKey.findProgramAddressSync([wallet.toBuffer(), token.toBuffer(), mint.toBuffer()], associated)[0]
}
// Only legacy USDC. All amounts are integer micro-USDC, with prices in whole cents.
export function payment({ seller, buyer, cents, order, blockhash }) {
  const payer = new PublicKey(buyer)
  const tx = new Transaction({ feePayer: payer, recentBlockhash: blockhash })
  for (const [address, amount] of [
    [seller, cents * 9500],
    [treasury, cents * 500],
  ]) {
    const owner = new PublicKey(address),
      dest = ata(owner)
    tx.add(
      new TransactionInstruction({
        programId: associated,
        keys: [
          meta(payer, true, true),
          meta(dest, true),
          meta(owner),
          meta(mint),
          meta(PublicKey.default),
          meta(token),
        ],
        data: Buffer.from([1]),
      })
    )
    const data = Buffer.alloc(10)
    data[0] = 12 // SPL TransferChecked
    data.writeBigUInt64LE(BigInt(amount), 1)
    data[9] = 6
    tx.add(
      new TransactionInstruction({
        programId: token,
        keys: [meta(ata(payer), true), meta(mint), meta(dest, true), meta(payer, false, true)],
        data,
      })
    )
  }
  tx.add(
    new TransactionInstruction({
      programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
      keys: [],
      data: Buffer.from('VYDRIA:order:' + order),
    })
  )
  return tx
}
