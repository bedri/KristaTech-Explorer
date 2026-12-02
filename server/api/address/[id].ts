import {
  dbGet,
  dbQuery,
  isBurnAddress,
  normalizeTaprootAddress,
  TREASURY_ADDRESS
} from '../../utils/db'
import {
  isValidAddressParam,
  normalizeAmount,
  setCacheControl,
  SPECIAL_ADDRESS_LABELS
} from '../../utils/api'
import { callRpc } from '../../utils/rpc'
import { getValidatorPoolData } from '../validators'
import {
  calculateBlockSubsidy,
  isSegwitAddress,
  isTaprootAddress
} from '../../../app/utils/protocol'

function toSatoshi(amount: number | null | undefined): number {
  return Math.round((amount || 0) * 1e8)
}

function fromSatoshi(sats: number): number {
  return Math.round(sats) / 1e8
}

export default defineEventHandler(async (event) => {
  const rawAddr = decodeURIComponent((event.context.params?.id || '').trim())
  const address = normalizeTaprootAddress(rawAddr)

  if (!isValidAddressParam(address)) {
    setResponseStatus(event, 400)
    return {
      success: false,
      error: 'Invalid wallet address format'
    }
  }

  const query = getQuery(event)
  const page = Math.max(1, parseInt((query.page as string) || '1', 10) || 1)
  const limit = Math.min(100, Math.max(10, parseInt((query.limit as string) || '50', 10) || 50))
  const direction = ((query.direction as string) || 'all').toLowerCase()
  const offset = (page - 1) * limit

  try {
    const heightRow = await dbGet('SELECT MAX(height) as height FROM blocks')
    const currentHeight = heightRow?.height || 0

    // 1. Calculate received, sent, and net balance using satoshi integer arithmetic
    const receivedRow = await dbGet('SELECT SUM(amount) as total FROM vout WHERE address = ?', [address])
    const sentRow = await dbGet('SELECT SUM(amount) as total FROM vin WHERE address = ?', [address])
    const lockedRow = await dbGet(
      "SELECT SUM(amount) as total, MAX(lock_height) as max_lock_height FROM vout WHERE address = ? AND spent_txid IS NULL AND script_type IN ('adam_coinlock', 'adam_powlock')",
      [address]
    )

    const receivedSats = toSatoshi(receivedRow?.total)
    const sentSats = toSatoshi(sentRow?.total)
    const balanceSats = Math.max(0, receivedSats - sentSats)
    const lockedBalanceSats = toSatoshi(lockedRow?.total)

    const totalReceived = fromSatoshi(receivedSats)
    const totalSent = fromSatoshi(sentSats)
    const balance = fromSatoshi(balanceSats)
    const lockedBalance = fromSatoshi(lockedBalanceSats)

    // 2. Get true total distinct transaction count for this address
    const countRow = await dbGet(
      `
      SELECT COUNT(*) as count FROM (
        SELECT txid FROM vout WHERE address = ?
        UNION
        SELECT txid FROM vin WHERE address = ?
      )
    `,
      [address, address]
    )
    const txCount = countRow?.count || 0

    let havingSql = ''
    if (direction === 'in') {
      havingSql = 'HAVING SUM(received) > 0 AND SUM(sent) = 0'
    } else if (direction === 'out') {
      havingSql = 'HAVING SUM(sent) > 0'
    }

    // 3. Fetch paginated transactions involving this address
    const rawTransactions = await dbQuery(
      `
      SELECT txid, SUM(received) as received, SUM(sent) as sent, MAX(time) as time, MAX(tx_type) as tx_type FROM (
        SELECT v.txid, v.amount as received, 0 as sent, t.time, t.tx_type
        FROM vout v
        JOIN transactions t ON v.txid = t.txid
        WHERE v.address = ?

        UNION ALL

        SELECT v.txid, 0 as received, v.amount as sent, t.time, t.tx_type
        FROM vin v
        JOIN transactions t ON v.txid = t.txid
        WHERE v.address = ?
      )
      GROUP BY txid
      ${havingSql}
      ORDER BY time DESC
      LIMIT ? OFFSET ?
    `,
      [address, address, limit, offset]
    )

    let filteredCount = txCount
    if (direction === 'in' || direction === 'out') {
      const dirCountRow = await dbGet(
        `SELECT COUNT(*) as count FROM (
           SELECT txid, SUM(received) as received, SUM(sent) as sent FROM (
             SELECT v.txid, v.amount as received, 0 as sent FROM vout v WHERE v.address = ?
             UNION ALL
             SELECT v.txid, 0 as received, v.amount as sent FROM vin v WHERE v.address = ?
           )
           GROUP BY txid
           ${havingSql}
         )`,
        [address, address]
      )
      filteredCount = dirCountRow?.count || 0
    }

    const totalPages = Math.max(1, Math.ceil(filteredCount / limit))

    const transactions = rawTransactions.map((tx: any) => ({
      txid: tx.txid,
      received: fromSatoshi(toSatoshi(tx.received)),
      sent: fromSatoshi(toSatoshi(tx.sent)),
      time: tx.time,
      txType: tx.tx_type || 'standard'
    }))

    // 4. Fetch Unspent Outputs (UTXOs) for this address (exclude burn pseudo-ledger if needed, or show top 100)
    const utxoRows = await dbQuery(
      `SELECT
         v.txid, v.n, v.amount, v.script_type, v.lock_height,
         t.time, b.height as block_height
       FROM vout v
       LEFT JOIN transactions t ON v.txid = t.txid
       LEFT JOIN blocks b ON t.block_hash = b.hash
       WHERE v.address = ? AND v.spent_txid IS NULL AND v.amount > 0
       ORDER BY v.amount DESC, t.time DESC
       LIMIT 100`,
      [address]
    )

    const utxos = (utxoRows || []).map((u: any) => ({
      txid: u.txid,
      n: u.n,
      amount: fromSatoshi(toSatoshi(u.amount)),
      scriptType: u.script_type || 'pubkeyhash',
      lockHeight: u.lock_height || null,
      unlockBlocksRemaining: u.lock_height ? Math.max(0, u.lock_height - currentHeight) : 0,
      time: u.time || null,
      blockHeight: u.block_height ?? null,
      confirmations:
        typeof u.block_height === 'number' ? Math.max(1, currentHeight - u.block_height + 1) : 0
    }))

    // 5. Validator, KTDIP3 Masternode roles & Quorum membership + produced/coordinated blocks
    let validatorEntries: any[] = []
    let quorumMember: any = null
    let masternodeRoles: any[] = []
    try {
      const pool = await getValidatorPoolData()
      validatorEntries = (pool.validators || []).filter((v: any) => v.address === address)
      quorumMember = (pool.quorum?.members || []).find((m: any) => m.addr === address) || null

      for (const mn of pool.masternodes || []) {
        const roles: ('owner' | 'payout' | 'voting')[] = []
        if (mn.ownerAddress === address || mn.addr === address) roles.push('owner')
        if (mn.payoutAddress === address) roles.push('payout')
        if (mn.votingAddress === address) roles.push('voting')
        if (roles.length > 0) {
          masternodeRoles.push({
            roles,
            proTxHash: mn.proTxHash || '',
            status: mn.status || 'ENABLED',
            dip3: Boolean(mn.dip3),
            posePenalty: mn.posePenalty ?? 0,
            registeredHeight: mn.registeredHeight ?? 0,
            ownerAddress: mn.ownerAddress || mn.addr || '',
            payoutAddress: mn.payoutAddress || mn.addr || '',
            votingAddress: mn.votingAddress || mn.addr || '',
            operatorPubKey: mn.operatorPubKey || mn.pubkey || '',
            serviceMasked: mn.serviceMasked || null
          })
        }
      }
    } catch (_) {}

    const producedRows = await dbQuery(
      `SELECT height, hash, time, is_pos, reward, solved_seats, adam_coordinator
       FROM blocks
       WHERE producer_address = ? OR adam_coordinator = ?
       ORDER BY height DESC
       LIMIT 25`,
      [address, address]
    )

    const producedBlocks = (producedRows || []).map((b: any) => ({
      height: b.height,
      hash: b.hash,
      time: b.time,
      isPos: Boolean(b.is_pos),
      reward: fromSatoshi(toSatoshi(b.reward || calculateBlockSubsidy(b.height))),
      solvedSeats: b.solved_seats || 0,
      isCoordinator: b.adam_coordinator === address
    }))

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
            firstCreditHeight: ar.firstCreditHeight ?? 0,
            lastCreditHeight: ar.lastCreditHeight ?? 0,
            blocksSinceLastCredit: ar.blocksSinceLastCredit ?? 0,
            blocksUntilInactivityFlush: ar.blocksUntilInactivityFlush ?? 0,
            eligibleForNextFlush: Boolean(ar.eligibleForNextFlush)
          }
        }
      } catch (_) {
        accruedReward = null
      }
    }

    setCacheControl(event, 5, 5)

    return {
      success: true,
      address,
      currentHeight,
      isBurnAddress: isBurnAddress(address),
      isTreasuryAddress: address === TREASURY_ADDRESS,
      isSegwitAddress: isSegwitAddress(address),
      isTaprootAddress: isTaprootAddress(address),
      accruedReward,
      balance,
      lockedBalance,
      maxLockHeight: lockedRow?.max_lock_height || null,
      totalReceived,
      totalSent,
      txCount,
      page,
      limit,
      direction,
      totalPages,
      transactions,
      utxos,
      validatorEntries,
      masternodeRoles,
      quorumMember,
      producedBlocks
    }
  } catch (err: any) {
    console.error(`[API /address/${address}] Error:`, err.message || err)
    setResponseStatus(event, 500)
    return {
      success: false,
      error: 'Failed to fetch address details'
    }
  }
})
