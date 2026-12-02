import {
  dbGet,
  isBurnAddress,
  normalizeTaprootAddress,
  TREASURY_ADDRESS
} from '../../../utils/db'
import {
  apiError,
  BoundedTtlCache,
  fromSatoshi,
  isValidAddressParam,
  normalizeAmount,
  setCacheControl,
  SPECIAL_ADDRESS_LABELS,
  toSatoshi
} from '../../../utils/api'
import { callRpc } from '../../../utils/rpc'
import { getCachedMempoolSummary } from '../../mempool'
import { isSegwitAddress, isTaprootAddress } from '../../../../app/utils/protocol'

const balanceCache = new BoundedTtlCache<any>(3000, 300)

export default defineEventHandler(async (event) => {
  const rawAddr = decodeURIComponent((event.context.params?.id || '').trim())
  const address = normalizeTaprootAddress(rawAddr)

  if (!isValidAddressParam(address)) {
    return apiError(event, 400, 'Invalid wallet address format', 'INVALID_ADDRESS')
  }

  const query = getQuery(event)
  const includeMempool = String(query.includeMempool ?? 'true').toLowerCase() !== 'false'

  try {
    setCacheControl(event, 3, 5)
    const cacheKey = `${address}:${includeMempool ? 'mp' : 'nomp'}`

    return await balanceCache.getOrLoad(cacheKey, async () => {
      const heightRow = await dbGet('SELECT MAX(height) as height FROM blocks')
      const currentHeight = heightRow?.height || 0

      const unspentRow = await dbGet(
        `SELECT
           COALESCE(SUM(amount), 0) as total,
           COUNT(*) as utxo_count,
           COALESCE(SUM(CASE
             WHEN script_type IN ('adam_coinlock', 'adam_powlock', 'cltv_timelock')
              AND (lock_height IS NULL OR lock_height > ?)
             THEN amount ELSE 0 END), 0) as locked_total,
           MAX(lock_height) as max_lock_height
         FROM vout
         WHERE address = ? AND spent_txid IS NULL AND amount > 0`,
        [currentHeight, address]
      )

      const receivedRow = await dbGet(
        'SELECT COALESCE(SUM(amount), 0) as total FROM vout WHERE address = ?',
        [address]
      )
      const sentRow = await dbGet(
        'SELECT COALESCE(SUM(amount), 0) as total FROM vin WHERE address = ?',
        [address]
      )

      const balanceSats = Math.max(0, toSatoshi(unspentRow?.total))
      const lockedSats = Math.min(balanceSats, Math.max(0, toSatoshi(unspentRow?.locked_total)))
      const spendableSats = Math.max(0, balanceSats - lockedSats)
      const receivedSats = toSatoshi(receivedRow?.total)
      const sentSats = toSatoshi(sentRow?.total)

      let unconfirmedReceivedSats = 0
      let unconfirmedSentSats = 0
      let unconfirmedTxCount = 0

      if (includeMempool) {
        try {
          const { payload, addressDeltas } = await getCachedMempoolSummary()
          if ((payload?.size || 0) > 0 && addressDeltas) {
            const delta = addressDeltas.get(address)
            if (delta) {
              unconfirmedReceivedSats = delta.receivedSats
              unconfirmedSentSats = delta.sentSats
              unconfirmedTxCount = delta.txCount
            }
          }
        } catch (_) {}
      }

      const unconfirmedDeltaSats = unconfirmedReceivedSats - unconfirmedSentSats

      let accruedReward: any = null
      if (!SPECIAL_ADDRESS_LABELS.has(address)) {
        try {
          const ar = await callRpc('getaccruedreward', [address])
          if (ar && typeof ar === 'object' && ar.hasEntry) {
            accruedReward = {
              hasEntry: true,
              balance: normalizeAmount(ar.balance),
              flushThreshold: normalizeAmount(ar.flushThreshold),
              progressPct: Math.round((Number(ar.progressPct) || 0) * 100) / 100,
              eligibleForNextFlush: Boolean(ar.eligibleForNextFlush)
            }
          }
        } catch (_) {
          accruedReward = null
        }
      }

      return {
        success: true,
        address,
        currentHeight,
        isBurnAddress: isBurnAddress(address),
        isTreasuryAddress: address === TREASURY_ADDRESS,
        isSegwitAddress: isSegwitAddress(address),
        isTaprootAddress: isTaprootAddress(address),
        balance: fromSatoshi(balanceSats),
        spendableBalance: fromSatoshi(spendableSats),
        lockedBalance: fromSatoshi(lockedSats),
        accruedBalance: accruedReward?.balance ?? 0,
        accruedReward,
        balanceSatoshis: balanceSats,
        spendableSatoshis: spendableSats,
        lockedSatoshis: lockedSats,
        maxLockHeight: unspentRow?.max_lock_height || null,
        utxoCount: unspentRow?.utxo_count || 0,
        totalReceived: fromSatoshi(receivedSats),
        totalSent: fromSatoshi(sentSats),
        unconfirmed: includeMempool
          ? {
              received: fromSatoshi(unconfirmedReceivedSats),
              sent: fromSatoshi(unconfirmedSentSats),
              delta: fromSatoshi(unconfirmedDeltaSats),
              txCount: unconfirmedTxCount
            }
          : null
      }
    })
  } catch (err: any) {
    console.error(`[API /address/${address}/balance] Error:`, err?.message || err)
    return apiError(event, 500, 'Failed to fetch address balance', 'ADDRESS_BALANCE_FAILED')
  }
})
