import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  PROTOCOL_VERSION_CURRENT,
  SHMN_JOIN_PROTO_VERSION,
  ADAM_EMERGENCY_LIVENESS_HEIGHT,
  LLMQ_MID_EPOCH_TURNOVER_HEIGHT,
  calculateBlockSubsidy,
  calculateTotalSupply,
  calculateRewardFlushThreshold,
  calculateEpochBaseTreasuryPayout,
  calculatePendingEpochTreasury,
  buildConsensusInfo,
  calculateModelDSplits,
  calculateCoordinatorWeights,
  getDynamicLlmqSpec,
  getAdamTrackSpec,
  getSafeHashrateLookupWindow,
  classifyBlockRewardOutputs,
  isProtocolBurnScript,
  isLlmqReceiptScript,
  isSegwitAddress,
  detectSearchQueryType,
  hasBip324ServiceFlag,
  maskPeerAddr
} from '../app/utils/protocol.ts'
import {
  formatCoins,
  formatNumber,
  formatDate,
  formatRelativeTime,
  formatDurationSeconds,
  shortenHash,
  formatBytes,
  formatHashrate,
  decodeKtdip3ProTxAsm,
  decodeOpReturnAsm,
  decodeProtocolOpReturnAsm
} from '../app/utils/formatters.ts'
import { generateQrMatrix } from '../app/utils/qr.ts'
import {
  isBurnAddress,
  normalizeTaprootAddress,
  BURN_ADDRESSES,
  TREASURY_ADDRESS
} from '../server/utils/db.ts'
import {
  ALLOWED_RPC_METHODS,
  assertAllowedRpcMethod,
  isTxBroadcastEnabled,
  MAX_RAW_TX_HEX_LENGTH,
  validateRawTxHex
} from '../server/utils/rpc.ts'
import {
  BoundedTtlCache,
  isValidAddressParam,
  isValidBlsPubkey,
  isValidCompressedPubkey,
  isValidTxid,
  parsePagination
} from '../server/utils/api.ts'
import { computeFeeEstimates } from '../server/utils/fees.ts'
import { computeValidatorWindowStats } from '../server/utils/validatorStats.ts'
import {
  parseTopicsParam,
  publishExplorerEvent,
  registerSseClient,
  resetSseHubForTests
} from '../server/utils/events.ts'
import { buildOpenApiSpec } from '../server/utils/openapi.ts'
import {
  CANONICAL_EXPLORER_URL,
  EXPLORER_API_CSP,
  EXPLORER_PAGE_CSP,
  isApiRequestPath,
  isContentLengthExceeded,
  MAX_JSON_POST_BYTES,
  normalizeRequestPath,
  resolveClientIp,
  resolveSafeOpenApiServerUrl
} from '../server/utils/security.ts'
import {
  buildSharedMnOverview,
  sanitizeSharedMnOffer,
  sanitizeSharedMnJoinRequest,
  isSharedMnRpcUnavailableError
} from '../server/utils/sharedmn.ts'
import { explorerTranslations, translateKey } from '../app/composables/useI18n.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')

function listFilesRecursive(dir: string, ext: string): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, ext))
    } else if (entry.isFile() && full.endsWith(ext)) {
      out.push(full)
    }
  }
  return out
}

describe('KristaTech Protocol & Tokenomics Math (v2.6.0.0 / 71013)', () => {
  it('computes exact C++ CMasternode::GetBlockValue subsidy schedule', () => {
    assert.equal(calculateBlockSubsidy(0), 0)
    assert.equal(calculateBlockSubsidy(1), 0)
    assert.equal(calculateBlockSubsidy(2), 17)
    assert.equal(calculateBlockSubsidy(200), 17)
    assert.equal(calculateBlockSubsidy(259201), 17)
    // First quarterly 2.15% geometric decay at height 2 + 259,200 = 259,202: 17 * 0.9785 = 16.6345
    assert.equal(calculateBlockSubsidy(259202), 16.6345)
  })

  it('computes exact cumulative theoretical block supply across all epochs', () => {
    assert.equal(calculateTotalSupply(0), 0)
    assert.equal(calculateTotalSupply(1), 0)
    // Block 2..200 = 199 blocks * 17 = 3,383 KRISTA
    assert.equal(calculateTotalSupply(200), 3383)
    // Block 2..601 = 600 blocks * 17 = 10,200 KRISTA
    assert.equal(calculateTotalSupply(601), 10200)
    // Period 0 (Blocks 2..259201 = 259,200 blocks * 17) = 4,406,400 KRISTA
    assert.equal(calculateTotalSupply(259201), 4406400)
    // Block 259202 adds Period 1 reward 16.6345 -> 4,406,416.6345 KRISTA
    assert.equal(calculateTotalSupply(259202), 4406416.6345)
  })

  it('computes exact KTIP-0016 Model D splits @ #200+ (45/35/20 + M < 25 LLMQ ramp-in • 10-Seat • 2/3 BFT LLMQ) and KTIP-0015 flush/epoch treasury', () => {
    // At Block 200+ steady-state (M >= 25), gross subsidy is 17 KRISTA, 7% treasury = 1.19, 93% net = 15.81
    // KTIP-0016 Model D (45/35/20): 10% Passive MN, 35% LLMQ, 35% Committee (10 seats = 3.50%/seat), 20% Producer (PoS 17%+3%)
    const split200 = calculateModelDSplits(200)
    assert.equal(split200.subsidy, 17)
    assert.equal(split200.treasury, 1.19)
    assert.equal(split200.flushThreshold, 4.2)
    assert.equal(split200.netPool, 15.81)
    assert.equal(split200.passiveMn, 1.581) // 10% of 15.81
    assert.equal(split200.committeeSeats, 10)
    assert.equal(split200.committeeTotal, 5.5335) // 35% of 15.81
    assert.equal(split200.producer, 3.162) // 20% of 15.81 (PoW)
    assert.equal(split200.posStaker, 2.6877) // 17% of 15.81 (PoS Staker)
    assert.equal(split200.posCoordinator, 0.4743) // 3% of 15.81 (PoS Signing Coordinator - unchanged)
    assert.equal(split200.llmqTotal, 5.5335) // 35% of 15.81
    assert.equal(split200.llmqQuorumSize, 9) // Default M=25 => 9-member LLMQ
    assert.equal(split200.llmqPerSigner, 0.61483333) // floor(553,350,000 / 9) sats
    assert.equal(split200.llmqEffectivePct, 35)
    assert.equal(split200.committeeEffectivePct, 35)
    assert.equal(split200.llmqRampTargetMns, 25)
    assert.equal(split200.llmqRampActive, false)
    assert.equal(split200.committeeSeatEach, 0.55335) // Equal Work -> Equal Pay (35% / 10 = 3.50%)
    assert.equal(split200.mnSeatEach, 0) // KTIP-0016: MNs excluded from 10-seat miner committee
    assert.equal(split200.coinLockSeat, 0.55335)
    assert.equal(split200.openPowSeatEach, 0.55335)

    // Early-MN LLMQ Ramp-In (M < 25): shifts unused LLMQ share 1:1 to ADAM miners with 0% extra inflation
    for (const [m, expLlmq, expSigner, expComm, expSeat, expLlmqPct, expCommPct] of [
      [0, 0.22134, 0.044268, 10.84566, 1.084566, 1.4, 68.6],
      [1, 0.22134, 0.044268, 10.84566, 1.084566, 1.4, 68.6],
      [5, 1.1067, 0.22134, 9.9603, 0.99603, 7, 63],
      [10, 2.2134, 0.44268, 8.8536, 0.88536, 14, 56],
      [24, 5.31216, 1.062432, 5.75484, 0.575484, 33.6, 36.4]
    ] as const) {
      const ramped = calculateModelDSplits(200, 17, m)
      assert.equal(ramped.llmqTotal, expLlmq, `M=${m} llmqTotal`)
      assert.equal(ramped.llmqPerSigner, expSigner, `M=${m} llmqPerSigner`)
      assert.equal(ramped.committeeTotal, expComm, `M=${m} committeeTotal`)
      assert.equal(ramped.committeeSeatEach, expSeat, `M=${m} committeeSeatEach`)
      assert.equal(ramped.llmqEffectivePct, expLlmqPct, `M=${m} llmqEffectivePct`)
      assert.equal(ramped.committeeEffectivePct, expCommPct, `M=${m} committeeEffectivePct`)
      assert.equal(ramped.llmqRampActive, true, `M=${m} llmqRampActive`)
      assert.equal(ramped.posCoordinator, 0.4743, `M=${m} posCoordinator stays 3%`)
      const netSumSats =
        Math.round(ramped.passiveMn * 1e8) +
        Math.round(ramped.llmqTotal * 1e8) +
        Math.round(ramped.committeeTotal * 1e8) +
        Math.round(ramped.producer * 1e8)
      assert.equal(netSumSats, 15_8100_0000, `M=${m} exact 0%-inflation netPool invariant`)
    }

    // Bootstrap PoW (Blocks 2..199): 7% treasury + 93% producer
    const split100 = calculateModelDSplits(100)
    assert.equal(split100.treasury, 1.19)
    assert.equal(split100.passiveMn, 0)
    assert.equal(split100.producer, 15.81)
    assert.equal(split100.committeeSeats, 0)
    assert.equal(split100.llmqRampActive, false)

    // KTIP-0015 emission-scaled flush threshold & 240-block epoch treasury
    assert.equal(calculateRewardFlushThreshold(200), 4.2)
    assert.equal(calculateRewardFlushThreshold(259202), 4.1097)
    assert.equal(calculateEpochBaseTreasuryPayout(240), 284.41)
    assert.equal(calculateEpochBaseTreasuryPayout(480), 285.6)
    assert.equal(calculateEpochBaseTreasuryPayout(241), 0)
    assert.equal(calculatePendingEpochTreasury(240), 0)
    assert.equal(calculatePendingEpochTreasury(241), 1.19)

    // Dynamic LLMQ scaling across MN counts (Hardening v4 2/3 BFT supermajority vs pre-V4 majority)
    assert.deepEqual(getDynamicLlmqSpec(4), { size: 5, threshold: 4 })
    assert.deepEqual(getDynamicLlmqSpec(25), { size: 9, threshold: 7 })
    assert.deepEqual(getDynamicLlmqSpec(50), { size: 11, threshold: 8 })
    assert.deepEqual(getDynamicLlmqSpec(100), { size: 15, threshold: 11 })
    assert.deepEqual(getDynamicLlmqSpec(100, false), { size: 15, threshold: 8 })
    assert.equal(calculateModelDSplits(200, 17, 100).llmqPerSigner, 0.3689)

    // KTIP-0016 10-seat role-separated tracks: 0 MN + 5 Coin-Lock + 5 Free Entry (thr 5 -> 3)
    assert.deepEqual(getAdamTrackSpec(145), {
      isModelD: false,
      isBootstrapPow: true,
      committeeActive: false,
      committeeSize: 10,
      masternodeQuota: 0,
      coinLockQuota: 5,
      openPowQuota: 5,
      zeroCoinMaxSeats: 5,
      threshold: 5,
      minRelaxedThreshold: 3,
      committeePoolPct: 35,
      perSeatNetPct: 3.5,
      llmqEffectivePct: 35,
      llmqRampTargetMns: 25,
      llmqRampActive: false
    })
    assert.deepEqual(getAdamTrackSpec(200), {
      isModelD: true,
      isBootstrapPow: false,
      committeeActive: true,
      committeeSize: 10,
      masternodeQuota: 0,
      coinLockQuota: 5,
      openPowQuota: 5,
      zeroCoinMaxSeats: 5,
      threshold: 5,
      minRelaxedThreshold: 3,
      committeePoolPct: 35,
      perSeatNetPct: 3.5,
      llmqEffectivePct: 35,
      llmqRampTargetMns: 25,
      llmqRampActive: false
    })
    assert.deepEqual(getAdamTrackSpec(200, 5), {
      isModelD: true,
      isBootstrapPow: false,
      committeeActive: true,
      committeeSize: 10,
      masternodeQuota: 0,
      coinLockQuota: 5,
      openPowQuota: 5,
      zeroCoinMaxSeats: 5,
      threshold: 5,
      minRelaxedThreshold: 3,
      committeePoolPct: 63,
      perSeatNetPct: 6.3,
      llmqEffectivePct: 7,
      llmqRampTargetMns: 25,
      llmqRampActive: true
    })
  })

  it('computes ADAM_MN_COORD_V6 uniform MN Coordinator selection and cold-start fallback', () => {
    const mnUniform = calculateCoordinatorWeights(
      { masternode: 5, coin_lock: 4, pow_lock: 0 },
      200
    )
    assert.equal(mnUniform.isModelD, true)
    assert.equal(mnUniform.vrfVersion, 'ADAM_MN_COORD_V6')
    assert.equal(mnUniform.mode, 'mn_uniform')
    assert.equal(mnUniform.fallbackTimeoutSecs, 45)
    assert.equal(mnUniform.mnFloorPct, 100)
    assert.equal(mnUniform.mnFloorApplied, false)
    assert.equal(mnUniform.activeMnCount, 5)
    assert.equal(mnUniform.eligibleCoinLockSeats, 4)
    assert.equal(mnUniform.totalMnWeight, 5)
    assert.equal(mnUniform.totalCoinLockWeight, 0)
    assert.equal(mnUniform.totalPoolWeight, 5)
    assert.equal(mnUniform.mnSharePct, 100)
    assert.equal(mnUniform.perMnSeatPct, 20)
    assert.equal(mnUniform.coinLockSharePct, 0)
    assert.equal(mnUniform.perCoinLockSeatPct, 0)

    // Cold-start fallback when 0 Active MNs exist
    const fallback = calculateCoordinatorWeights({ masternode: 0, coin_lock: 4, pow_lock: 0 }, 200)
    assert.equal(fallback.mode, 'cold_start_fallback')
    assert.equal(fallback.mnSharePct, 0)
    assert.equal(fallback.coinLockSharePct, 100)
    assert.equal(fallback.perCoinLockSeatPct, 25)
  })

  it('guards early-chain getnetworkhashps window against Genesis timestamp distortion', () => {
    assert.equal(getSafeHashrateLookupWindow(0), 120)
    assert.equal(getSafeHashrateLookupWindow(1), 120)
    assert.equal(getSafeHashrateLookupWindow(2), 1)
    assert.equal(getSafeHashrateLookupWindow(120), 119)
    assert.equal(getSafeHashrateLookupWindow(121), 120)
    assert.equal(getSafeHashrateLookupWindow(601), 120)
  })

  it('maps consensus eras and milestones accurately across #200 & #601 transitions', () => {
    assert.equal(buildConsensusInfo(50).nextHeight, 200)
    assert.equal(buildConsensusInfo(200).currentEra, 'Model D (KTIP-0016 45/35/20 • KTIP-0015 rewarddb)')
    assert.equal(buildConsensusInfo(200).nextHeight, 601)
    assert.equal(buildConsensusInfo(601).currentEra, 'Model D (45/35/20 • PoBLS + 2/3 BFT LLMQ)')
    assert.equal(buildConsensusInfo(601).nextHeight, 259202)
    assert.equal(buildConsensusInfo(260000).currentEra, 'Model D • Epoch #2')
  })

  it('classifies PoS/PoW KTIP-0016 & KTIP-0015 block reward outputs including KTBRN zero-UTXO burns', () => {
    // Active KTIP-0015 rewarddb ledger mode (direct payouts are reward_flush, zero-UTXO KTBRN is protocol_burn)
    const classifiedFlush = classifyBlockRewardOutputs(
      [
        { n: 1, address: 'KTStakerAddr', amount: 2.6877 },
        { n: 2, address: 'KTAccruedMiner1', amount: 4.25 },
        { n: 3, address: TREASURY_ADDRESS, amount: 284.41 },
        { n: 4, address: 'OP_RETURN', amount: 0.4743, scriptType: 'nulldata', scriptHex: '6a054b5442524e', scriptAsm: 'OP_RETURN 4b5442524e' }
      ],
      {
        height: 240,
        isProofOfStake: true,
        rewardLedgerActive: true,
        activeMnCount: 25,
        treasuryAddress: TREASURY_ADDRESS,
        isBurnAddress
      }
    )
    assert.deepEqual(
      classifiedFlush.map((o) => o.role),
      ['staker', 'reward_flush', 'treasury', 'protocol_burn']
    )

    // Pre-rewarddb / direct legacy payout classification (KTIP-0016 v2.3.1 split values @ M=25: 1.581 MN, 0.61483333 LLMQ, 0.55335 seat, 0.4743 coord)
    const classifiedDirectModelD = classifyBlockRewardOutputs(
      [
        { n: 1, address: 'KTStakerAddr', amount: 2.6877 },
        { n: 2, address: 'KTPassiveMnAddr', amount: 1.581 },
        { n: 3, address: 'KTPrevLlmqSigner1', amount: 0.61483333 },
        { n: 4, address: 'KTSeat1Addr', amount: 0.55335 },
        { n: 5, address: 'KTCoordAddr', amount: 0.4743 },
        { n: 6, address: TREASURY_ADDRESS, amount: 1.19 },
        { n: 7, address: BURN_ADDRESSES[0]!, amount: 3.5 }
      ],
      {
        height: 200,
        isProofOfStake: true,
        rewardLedgerActive: false,
        adamCoordinator: 'KTCoordAddr',
        solvedCommitteeAddrs: new Set(['KTSeat1Addr']),
        solvedSeatCount: 1,
        prevLlmqSignerAddrs: new Set(['KTPrevLlmqSigner1']),
        activeMnCount: 25,
        treasuryAddress: TREASURY_ADDRESS,
        isBurnAddress
      }
    )
    assert.deepEqual(
      classifiedDirectModelD.map((o) => o.role),
      ['staker', 'masternode', 'llmq', 'committee', 'coordinator', 'treasury', 'protocol_burn']
    )

    const classifiedBootstrap = classifyBlockRewardOutputs(
      [
        { n: 0, address: 'KTMinerAddr', amount: 15.81 },
        { n: 1, address: TREASURY_ADDRESS, amount: 1.19 }
      ],
      {
        height: 100,
        isProofOfStake: false,
        rewardLedgerActive: false,
        treasuryAddress: TREASURY_ADDRESS,
        isBurnAddress
      }
    )
    assert.deepEqual(
      classifiedBootstrap.map((o) => o.role),
      ['miner_reward', 'treasury']
    )
  })

  it('recognizes KTBRN / KTLQ / SegWit scripts and detects smart search query types accurately', () => {
    assert.equal(isProtocolBurnScript('6a054b5442524e'), true)
    assert.equal(isProtocolBurnScript(null, 'OP_RETURN 4b5442524e'), true)
    assert.equal(isProtocolBurnScript('6a04deadbeef', 'OP_RETURN deadbeef'), false)
    assert.equal(isLlmqReceiptScript('OP_RETURN 4b544c51deadbeef'), true)
    assert.equal(isLlmqReceiptScript('OP_RETURN 4b5442524e'), false)

    assert.equal(decodeProtocolOpReturnAsm('OP_RETURN 4b5442524e')?.kind, 'ktbrn')
    assert.equal(decodeProtocolOpReturnAsm('OP_RETURN 4b544c51deadbeef')?.kind, 'ktlq')
    assert.equal(decodeProtocolOpReturnAsm('OP_RETURN aa21a9ed' + '00'.repeat(32))?.kind, 'witness_commitment')
    assert.equal(decodeProtocolOpReturnAsm('OP_RETURN deadbeef'), null)

    const sampleSegwit = 'kt1q' + 'q'.repeat(38)
    assert.equal(isSegwitAddress(sampleSegwit), true)
    assert.equal(detectSearchQueryType(''), 'empty')
    assert.equal(detectSearchQueryType('5000'), 'height')
    assert.equal(detectSearchQueryType('a'.repeat(64)), 'hash')
    assert.equal(detectSearchQueryType('02' + 'b'.repeat(64)), 'pubkey')
    assert.equal(detectSearchQueryType('03' + 'c'.repeat(64)), 'pubkey')
    assert.equal(detectSearchQueryType('kt1p' + 'q'.repeat(58)), 'taproot')
    assert.equal(detectSearchQueryType(sampleSegwit), 'address')
    assert.equal(detectSearchQueryType(TREASURY_ADDRESS), 'address')
    assert.equal(detectSearchQueryType('not-a-valid-query!'), 'unknown')
  })

  it('masks IPv4 and IPv6 peer socket endpoints without leaking full host IPs', () => {
    const maskedV4 = maskPeerAddr('168.119.227.178:27999')
    assert.equal(maskedV4, '168.119.xxx.xxx:27999')
    assert.ok(!maskedV4.includes('227.178'))

    const maskedV6 = maskPeerAddr('[2a01:4f8:c012:3456::1]:27999')
    assert.equal(maskedV6, '[2a01:4f8:xxxx:xxxx]:27999')
    assert.ok(!maskedV6.includes('c012'))
  })
})

describe('Formatters, OP_RETURN Decoder, QR Matrix & Taproot Normalizer', () => {
  it('formats coins, numbers, bytes, hashrate, and relative timestamps deterministically', () => {
    assert.equal(formatCoins(40), '40.00 KRISTA')
    assert.equal(formatCoins(14.715), '14.715 KRISTA')
    assert.equal(formatNumber(1234567.891, 2), '1,234,567.89')
    assert.equal(formatDate(1700000000), '2023-11-14 22:13:20 UTC')
    assert.equal(formatRelativeTime(990, 'en', 1000), '10s ago')
    assert.equal(formatRelativeTime(990, 'tr', 1000), '10 sn önce')
    assert.equal(formatDurationSeconds(125, 'en'), '2m 5s')
    assert.equal(formatDurationSeconds(125, 'tr'), '2 dk 5 sn')
    assert.equal(shortenHash('0123456789abcdef0123456789abcdef', 6), '012345...abcdef')
    assert.equal(formatBytes(2048), '2.00 KB')
    assert.equal(formatHashrate(2500000), '2.50 MH/s')
  })

  it('decodes printable UTF-8 OP_RETURN payloads and rejects non-printable binary safely', () => {
    const helloHex = Buffer.from('KristaTech v2.0', 'utf8').toString('hex')
    const decoded = decodeOpReturnAsm(`OP_RETURN ${helloHex}`)
    assert.ok(decoded)
    assert.equal(decoded.dataHex, helloHex)
    assert.equal(decoded.utf8Text, 'KristaTech v2.0')

    const binary = decodeOpReturnAsm('OP_RETURN ff00fe01')
    assert.ok(binary)
    assert.equal(binary.utf8Text, null)
    assert.equal(decodeOpReturnAsm('OP_DUP OP_HASH160 deadbeef OP_EQUALVERIFY OP_CHECKSIG'), null)
  })

  it('generates valid ISO/IEC 18004 QR matrices with intact 7x7 finder corners', () => {
    const mShort = generateQrMatrix('KRISTA')
    assert.equal(mShort.length, 21)
    assert.equal(mShort[0]!.length, 21)

    const mAddr = generateQrMatrix(TREASURY_ADDRESS)
    assert.equal(mAddr.length, 29) // 35 bytes + 2 header = 37 -> Version 3 (29x29)
    assert.equal(mAddr[0]!.length, 29)

    const mTaproot = generateQrMatrix('kt1p' + 'q'.repeat(58))
    assert.equal(mTaproot.length, 33) // 62 bytes + 2 header = 64 -> Version 4 (33x33)

    // Verify top-left, top-right, bottom-left 7x7 finder corners (outer ring + center module dark, inner ring light)
    for (const [top, left] of [
      [0, 0],
      [0, mAddr.length - 7],
      [mAddr.length - 7, 0]
    ] as const) {
      assert.equal(mAddr[top]![left], true)
      assert.equal(mAddr[top + 6]![left + 6], true)
      assert.equal(mAddr[top + 1]![left + 1], false)
      assert.equal(mAddr[top + 3]![left + 3], true)
    }

    // Deterministic output
    assert.deepEqual(mAddr, generateQrMatrix(TREASURY_ADDRESS))
  })

  it('identifies burn addresses and upgrades legacy 0x3fffffff Taproot addresses to BIP-350', () => {
    for (const b of BURN_ADDRESSES) {
      assert.equal(isBurnAddress(b), true)
    }
    assert.equal(isBurnAddress(TREASURY_ADDRESS), false)

    // Construct a synthetic 62-char legacy kt1p address with 0x3fffffff polymod checksum
    const charset = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
    const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]
    const polymod = (vals: number[]) => {
      let chk = 1
      for (const v of vals) {
        const top = chk >>> 25
        chk = ((chk & 0x1ffffff) << 5) ^ v
        for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i]!
      }
      return chk
    }
    const hrp = 'kt'
    const prefixVals = [hrp.charCodeAt(0) >>> 5, hrp.charCodeAt(1) >>> 5, 0, hrp.charCodeAt(0) & 31, hrp.charCodeAt(1) & 31]
    // Witness v1 ('p' = 1) + 52 five-bit data symbols = 53 symbols + 6 checksum symbols = 59 after 'kt1' (total len 62)
    const dataVals = [1, ...Array.from({ length: 52 }, (_, i) => i % 32)]
    const legacyMod = polymod([...prefixVals, ...dataVals, 0, 0, 0, 0, 0, 0]) ^ 0x3fffffff
    let legacyChk = ''
    for (let p = 0; p < 6; p++) legacyChk += charset[(legacyMod >>> (5 * (5 - p))) & 31]
    const legacyAddr = `kt1${dataVals.map((v) => charset[v]).join('')}${legacyChk}`

    const upgraded = normalizeTaprootAddress(legacyAddr)
    assert.notEqual(upgraded, legacyAddr)
    assert.equal(upgraded.length, 62)
    // Idempotent once upgraded to BIP-350 (0x2bc830a3)
    assert.equal(normalizeTaprootAddress(upgraded), upgraded)
  })
})

describe('i18n Parity & Prototype-Pollution Safety', () => {
  it('maintains 100% EN <-> TR key parity with non-empty translations', () => {
    const enKeys = Object.keys(explorerTranslations.en!).sort()
    const trKeys = Object.keys(explorerTranslations.tr!).sort()
    assert.deepEqual(trKeys, enKeys)
    assert.ok(enKeys.length >= 150, `Expected >= 150 keys, found ${enKeys.length}`)

    for (const k of enKeys) {
      assert.ok(explorerTranslations.en![k]!.trim().length > 0, `Empty EN translation for ${k}`)
      assert.ok(explorerTranslations.tr![k]!.trim().length > 0, `Empty TR translation for ${k}`)
    }
  })

  it('guards translateKey against Object.prototype keys', () => {
    assert.equal(translateKey('en', '__proto__'), '__proto__')
    assert.equal(translateKey('en', 'constructor'), 'constructor')
    assert.equal(translateKey('__proto__', 'explorer'), explorerTranslations.en!.explorer)
  })
})

describe('Static Security & Accessibility Audit (Vue + Nitro Server)', () => {
  it('contains zero unsafe DOM injection sinks across all Vue templates and scripts', () => {
    const vueFiles = listFilesRecursive(path.join(ROOT_DIR, 'app'), '.vue')
    assert.ok(vueFiles.length >= 14, `Expected >= 14 Vue files, found ${vueFiles.length}`)

    const forbidden = [/v-html\s*=/, /\.innerHTML\b/, /\.outerHTML\b/, /document\.write\s*\(/, /\beval\s*\(/]
    for (const file of vueFiles) {
      const src = fs.readFileSync(file, 'utf8')
      for (const pattern of forbidden) {
        assert.equal(pattern.test(src), false, `Forbidden sink ${pattern} found in ${path.relative(ROOT_DIR, file)}`)
      }

      // Every external target="_blank" link must include rel="noopener noreferrer"
      const blankTags = src.match(/<[a-zA-Z][^>]*target="_blank"[^>]*>/g) || []
      for (const tag of blankTags) {
        assert.match(tag, /rel="noopener noreferrer"/, `Missing rel="noopener noreferrer" in ${path.relative(ROOT_DIR, file)}: ${tag}`)
      }
    }
  })

  it('verifies every server RPC method is allowlisted and blocks mutating RPC commands', () => {
    const serverFiles = listFilesRecursive(path.join(ROOT_DIR, 'server'), '.ts')
    for (const file of serverFiles) {
      const src = fs.readFileSync(file, 'utf8')
      for (const m of src.matchAll(/callRpc\(\s*['"]([a-zA-Z0-9_]+)['"]/g)) {
        const method = m[1]!
        assert.equal(
          ALLOWED_RPC_METHODS.has(method),
          true,
          `RPC method '${method}' in ${path.relative(ROOT_DIR, file)} missing from ALLOWED_RPC_METHODS`
        )
      }
      for (const m of src.matchAll(/method:\s*['"]([a-zA-Z0-9_]+)['"]/g)) {
        const method = m[1]!
        if (method === 'POST') continue
        assert.equal(
          ALLOWED_RPC_METHODS.has(method),
          true,
          `Batch RPC method '${method}' in ${path.relative(ROOT_DIR, file)} missing from ALLOWED_RPC_METHODS`
        )
      }
    }

    assert.doesNotThrow(() => assertAllowedRpcMethod('getblockchaininfo', []))
    assert.doesNotThrow(() => assertAllowedRpcMethod('estimatesmartfee', [1]))
    assert.doesNotThrow(() => assertAllowedRpcMethod('decoderawtransaction', ['deadbeef']))
    for (const newReadOnly of ['getadammininginfo', 'getrewardledgerinfo', 'getaccruedreward', 'getburnaddresses']) {
      assert.equal(ALLOWED_RPC_METHODS.has(newReadOnly), true, `Missing ${newReadOnly} in ALLOWED_RPC_METHODS`)
      assert.doesNotThrow(() => assertAllowedRpcMethod(newReadOnly, []))
    }
    assert.equal(ALLOWED_RPC_METHODS.has('spork'), false)
    assert.equal(ALLOWED_RPC_METHODS.has('sendrawtransaction'), false)
    assert.throws(() => assertAllowedRpcMethod('spork', ['show']))
    assert.throws(() => assertAllowedRpcMethod('sendtoaddress', []))
    assert.throws(() => assertAllowedRpcMethod('sendrawtransaction', []))
  })
})

describe('API v2.3 Utilities, Validation, Caching, Fees, Validator Stats, SSE & OpenAPI', () => {
  it('validates addresses (Base58, SegWit kt1q..., Taproot kt1p...), txids, compressed pubkeys, pagination, and BoundedTtlCache', async () => {
    assert.equal(isValidAddressParam(TREASURY_ADDRESS), true)
    assert.equal(isValidAddressParam('kt1q' + 'q'.repeat(38)), true)
    assert.equal(isValidAddressParam('kt1p' + 'q'.repeat(58)), true)
    assert.equal(isValidAddressParam('invalid!addr'), false)
    assert.equal(isValidTxid('a'.repeat(64)), true)
    assert.equal(isValidTxid('g'.repeat(64)), false)
    assert.equal(isValidCompressedPubkey('02' + 'f'.repeat(64)), true)
    assert.equal(isValidCompressedPubkey('04' + 'f'.repeat(64)), false)

    assert.deepEqual(parsePagination({ page: '-5', limit: '999' }, { maxLimit: 100 }), {
      page: 1,
      limit: 100,
      offset: 0
    })
    assert.deepEqual(parsePagination({ page: '3', limit: '20' }), {
      page: 3,
      limit: 20,
      offset: 40
    })

    const cache = new BoundedTtlCache<number>(50, 2)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.set('c', 3)
    assert.equal(cache.size, 2)
    assert.equal(cache.get('a'), undefined)
    assert.equal(cache.get('c'), 3)

    let calls = 0
    const [r1, r2] = await Promise.all([
      cache.getOrLoad('shared', async () => {
        calls++
        await new Promise((r) => setTimeout(r, 10))
        return 42
      }),
      cache.getOrLoad('shared', async () => {
        calls++
        return 99
      })
    ])
    assert.equal(calls, 1)
    assert.equal(r1, 42)
    assert.equal(r2, 42)
  })

  it('validates raw transaction hex and defaults broadcast toggle to disabled', () => {
    assert.equal(isTxBroadcastEnabled({}), false)
    assert.equal(isTxBroadcastEnabled({ enableTxBroadcast: 'false' }), false)
    assert.equal(isTxBroadcastEnabled({ enableTxBroadcast: 'true' }), true)

    assert.equal(validateRawTxHex('').valid, false)
    assert.equal(validateRawTxHex('0102').valid, false) // too short
    assert.equal(validateRawTxHex('0'.repeat(21)).valid, false) // odd length
    assert.equal(validateRawTxHex('zz'.repeat(20)).valid, false) // non-hex
    assert.equal(validateRawTxHex('a'.repeat(MAX_RAW_TX_HEX_LENGTH + 2)).valid, false)

    const ok = validateRawTxHex('  0100000001' + 'aa'.repeat(30) + '  ')
    assert.equal(ok.valid, true)
    assert.equal(ok.byteLength, 35)
  })

  it('computes monotonic fee tiers with relayfee fallback when estimatesmartfee returns -1', () => {
    const fallback = computeFeeEstimates({
      smartFeeFast: { feerate: -1, blocks: 25 },
      smartFeeStandard: { feerate: -1, blocks: 25 },
      smartFeeEconomy: { feerate: -1, blocks: 25 },
      relayFeeKristaPerKb: 0.0001,
      feeInfo20: {
        'Starting block': 680,
        'Ending block': 699,
        txcount: 3,
        txcount_all: 23,
        txbytes: 750,
        ttlfee: '0.003',
        feeperkb: '0.004'
      }
    })
    assert.equal(fallback.source, 'relayfee_fallback')
    assert.equal(fallback.minRelay.satPerByte, 10)
    assert.equal(fallback.tiers.economy.satPerByte, 10)
    assert.ok(fallback.tiers.fast.satPerByte >= fallback.tiers.standard.satPerByte)
    assert.ok(fallback.tiers.standard.satPerByte >= fallback.tiers.economy.satPerByte)
    assert.equal(fallback.recent20Blocks?.txCount, 3)

    const smart = computeFeeEstimates({
      smartFeeFast: { feerate: 0.0005 },
      smartFeeStandard: { feerate: 0.00025 },
      smartFeeEconomy: { feerate: 0.00012 },
      relayFeeKristaPerKb: 0.0001
    })
    assert.equal(smart.source, 'estimatesmartfee')
    assert.equal(smart.tiers.fast.satPerByte, 50)
    assert.equal(smart.tiers.standard.satPerByte, 25)
    assert.equal(smart.tiers.economy.satPerByte, 12)
  })

  it('computes validator window statistics with 11+1 / 15+1 vAdamMiners alignment', () => {
    const target = 'KValAddr1'
    const miners16 = [
      target, 'KOther1', 'KOther2', 'KOther3', 'KOther4',
      'KOther5', 'KOther6', 'KOther7', 'KOther8', 'KOther9',
      'KOther10', 'KOther11', 'KOther12', 'KOther13', 'KOther14',
      'KCoordSlot'
    ]
    const stats = computeValidatorWindowStats(target, [
      {
        height: 5002,
        hash: 'h5002',
        time: 1700000060,
        is_pos: 1,
        adam_coordinator: target,
        producer_address: target,
        adam_miners: JSON.stringify(miners16),
        adam_solutions: JSON.stringify(['sol0', '', '', '', '', '', '', '', '', '', '', '', '', '', '']),
        adam_quorum_signers: JSON.stringify({ signers: [target, 'KOther1'] })
      },
      {
        height: 5001,
        hash: 'h5001',
        time: 1700000030,
        is_pos: 0,
        adam_coordinator: 'KOther1',
        producer_address: 'KOther1',
        adam_miners: JSON.stringify(['KOther1', target]),
        adam_solutions: JSON.stringify(['sol0', '']),
        adam_quorum_signers: JSON.stringify({ signers: ['KOther1'] })
      }
    ])

    assert.equal(stats.blocksEvaluated, 2)
    assert.equal(stats.committeeSelections, 2)
    assert.equal(stats.seatsSolved, 1)
    assert.equal(stats.solveRatePct, 50)
    assert.equal(stats.blocksCoordinated, 1)
    assert.equal(stats.blocksProduced, 1)
    assert.equal(stats.llmqSignatures, 1)
    assert.deepEqual(stats.recentActivity[0]?.roles, ['coordinator', 'producer', 'committee_solved', 'llmq_signer'])
    assert.deepEqual(stats.recentActivity[1]?.roles, ['committee_missed'])
  })

  it('enforces SSE topic filtering, per-IP caps, and global caps cleanly', () => {
    resetSseHubForTests()
    try {
      assert.deepEqual(Array.from(parseTopicsParam('block,invalid,reorg')), ['block', 'reorg'])
      assert.deepEqual(Array.from(parseTopicsParam(undefined)), ['block', 'mempool', 'reorg'])

      const receivedA: string[] = []
      const receivedB: string[] = []
      const r1 = registerSseClient('10.0.0.1', new Set(['block']), (c) => receivedA.push(c), () => {}, { maxClients: 4, maxPerIp: 2 })
      const r2 = registerSseClient('10.0.0.1', new Set(['mempool']), (c) => receivedB.push(c), () => {}, { maxClients: 4, maxPerIp: 2 })
      const r3 = registerSseClient('10.0.0.1', new Set(['block']), () => {}, () => {}, { maxClients: 4, maxPerIp: 2 })

      assert.equal(r1.ok, true)
      assert.equal(r2.ok, true)
      assert.equal(r3.ok, false)
      if (!r3.ok) assert.equal(r3.status, 429)

      const delivered = publishExplorerEvent('block', { height: 700 })
      assert.equal(delivered, 1)
      assert.equal(receivedA.length, 1)
      assert.equal(receivedB.length, 0)
      assert.match(receivedA[0]!, /event: block/)

      if (r1.ok) r1.unregister()
      if (r2.ok) r2.unregister()
    } finally {
      resetSseHubForTests()
    }
  })

  it('builds valid OpenAPI 3.1.0 specification listing all v2.6 API paths', () => {
    const spec = buildOpenApiSpec('https://explorer.kristalteknoloji.com')
    assert.equal(spec.openapi, '3.1.0')
    assert.equal(spec.info.version, '2.6.0')
    const paths = Object.keys(spec.paths)
    for (const requiredPath of [
      '/api/health',
      '/api/openapi.json',
      '/api/status',
      '/api/supply',
      '/api/fees',
      '/api/contracts',
      '/api/events',
      '/api/tx/{id}',
      '/api/tx/decode',
      '/api/tx/broadcast',
      '/api/address/{id}',
      '/api/address/{id}/balance',
      '/api/address/{id}/utxos',
      '/api/address/{id}/txs',
      '/api/validators',
      '/api/validator/{address}',
      '/api/sharedmn',
      '/api/sharedmn/{id}'
    ]) {
      assert.ok(paths.includes(requiredPath), `OpenAPI spec missing ${requiredPath}`)
    }
    const txTypeParam = spec.paths['/api/transactions'].get.parameters.find((p: any) => p.name === 'type')
    assert.ok(txTypeParam?.schema?.enum?.includes('protx'), 'OpenAPI /api/transactions missing protx enum')
  })

  it('supports KTDIP3 ProTx decoding, read-only protx RPC guard, BLS12-381 search, and BIP324 service flag', () => {
    // 1. Read-only protx RPC guard allows only list & info
    assert.doesNotThrow(() => assertAllowedRpcMethod('protx', ['list', 'detailed']))
    assert.doesNotThrow(() => assertAllowedRpcMethod('protx', ['info', 'a'.repeat(64)]))
    for (const mutating of ['register', 'update_service', 'update_registrar', 'revoke', 'wallet_list', 'set_alias', 'remove_meta', 'bls_generate']) {
      assert.throws(() => assertAllowedRpcMethod('protx', [mutating]))
    }

    // 2. Real mainnet KTDIP3 ProRegTx OP_RETURN prefix + other types
    const reg = decodeKtdip3ProTxAsm('OP_RETURN 4b544449503301010063ce833e')
    assert.ok(reg)
    assert.equal(reg.magic, 'KTDIP3')
    assert.equal(reg.code, 1)
    assert.equal(reg.type, 'protx_reg')
    assert.equal(reg.version, 1)

    assert.equal(decodeKtdip3ProTxAsm('OP_RETURN 4b5444495033020100')?.type, 'protx_upserv')
    assert.equal(decodeKtdip3ProTxAsm('OP_RETURN 4b5444495033030100')?.type, 'protx_upreg')
    assert.equal(decodeKtdip3ProTxAsm('OP_RETURN 4b5444495033040100')?.type, 'protx_uprev')
    assert.equal(decodeKtdip3ProTxAsm('OP_RETURN 4b5444495033000100'), null)
    assert.equal(decodeKtdip3ProTxAsm('OP_RETURN 4b5444495033050100'), null)
    assert.equal(decodeKtdip3ProTxAsm('OP_RETURN deadbeef'), null)

    // 3. BIP324 NODE_P2P_V2 (1 << 11 = 0x800) flag parsing
    assert.equal(hasBip324ServiceFlag('0000000000000805'), true)
    assert.equal(hasBip324ServiceFlag(0x805), true)
    assert.equal(hasBip324ServiceFlag('0000000000000005'), false)
    assert.equal(hasBip324ServiceFlag(null), false)
    assert.equal(hasBip324ServiceFlag('invalid-hex'), false)

    // 4. 96-hex BLS12-381 operator pubkey detection & validation
    const blsHex = 'b70a455de3ce61b9df7854b928fd4d4a75adb0adf61852996e42b8b8f26a909dd54ddaa0ad88e50d6533882c2713ce80'
    assert.equal(detectSearchQueryType(blsHex), 'bls_pubkey')
    assert.equal(isValidBlsPubkey(blsHex), true)
    assert.equal(isValidBlsPubkey('b70a'), false)
  })

  it('hardens proxy IP resolution, double-slash normalization, OpenAPI host guard, CSP & payload limits', () => {
    // 1. Path normalization prevents //api/* and /%2fapi/* middleware bypasses
    assert.equal(normalizeRequestPath('//api/tx/broadcast?foo=1'), '/api/tx/broadcast')
    assert.equal(normalizeRequestPath('/%2fapi/health'), '/api/health')
    assert.equal(isApiRequestPath('//api/tx/broadcast'), true)
    assert.equal(isApiRequestPath('/%2fapi/status?x=1'), true)
    assert.equal(isApiRequestPath('/blocks'), false)

    // 2. Reverse-proxy IP extraction prevents X-Forwarded-For loopback spoofing
    assert.deepEqual(
      resolveClientIp({
        xRealIp: '203.0.113.55',
        xForwardedFor: '127.0.0.1, 198.51.100.2',
        remoteAddress: '127.0.0.1'
      }),
      { ip: '203.0.113.55', isDirectLoopback: false }
    )
    assert.deepEqual(
      resolveClientIp({
        xForwardedFor: '127.0.0.1, 198.51.100.77',
        remoteAddress: '127.0.0.1'
      }),
      { ip: '198.51.100.77', isDirectLoopback: false }
    )
    assert.deepEqual(
      resolveClientIp({ remoteAddress: '127.0.0.1' }),
      { ip: '127.0.0.1', isDirectLoopback: true }
    )
    assert.deepEqual(
      resolveClientIp({ xForwardedFor: '127.0.0.1', remoteAddress: '127.0.0.1' }),
      { ip: '127.0.0.1', isDirectLoopback: false }
    )

    // 3. OpenAPI host & scheme validation prevents cache-poisoning / XSS injection
    assert.equal(
      resolveSafeOpenApiServerUrl('evil.attacker.tld', 'javascript'),
      CANONICAL_EXPLORER_URL
    )
    assert.equal(
      resolveSafeOpenApiServerUrl('explorer.kristalteknoloji.com', 'javascript'),
      'https://explorer.kristalteknoloji.com'
    )
    assert.equal(
      resolveSafeOpenApiServerUrl('localhost:27799', 'http'),
      'http://localhost:27799'
    )

    // 4. Content-Length pre-check rejects oversized POST payloads before readBody()
    assert.equal(isContentLengthExceeded(String(MAX_JSON_POST_BYTES)), false)
    assert.equal(isContentLengthExceeded(String(MAX_JSON_POST_BYTES + 1)), true)
    assert.equal(isContentLengthExceeded(undefined), false)

    // 5. CSP invariants
    assert.match(EXPLORER_PAGE_CSP, /frame-ancestors 'none'/)
    assert.match(EXPLORER_PAGE_CSP, /object-src 'none'/)
    assert.equal(EXPLORER_API_CSP, "default-src 'none'; frame-ancestors 'none'")
  })

  it('supports Proto 71013 constants, read-only sharedmn RPC guard, and Shared MN overview sanitization', () => {
    // 1. Core v2.6.0.0 / Proto 71013 constants & height-gated milestones
    assert.equal(PROTOCOL_VERSION_CURRENT, 71013)
    assert.equal(SHMN_JOIN_PROTO_VERSION, 71013)
    assert.equal(ADAM_EMERGENCY_LIVENESS_HEIGHT, 12165)
    assert.equal(LLMQ_MID_EPOCH_TURNOVER_HEIGHT, 16600)

    // 2. Read-only sharedmn RPC guard allows only listoffers, getoffer, and listjoinrequests
    assert.equal(ALLOWED_RPC_METHODS.has('sharedmn'), true)
    assert.doesNotThrow(() => assertAllowedRpcMethod('sharedmn', ['listoffers']))
    assert.doesNotThrow(() => assertAllowedRpcMethod('sharedmn', ['getoffer', 'a'.repeat(64)]))
    assert.doesNotThrow(() => assertAllowedRpcMethod('sharedmn', ['listjoinrequests']))
    for (const mutating of [
      'publishoffer',
      'importoffer',
      'canceloffer',
      'joinrequest',
      'importjoinrequest',
      'create_vault',
      'verify_vault',
      'sign_protx_leaf',
      'build_ctv_exit',
      'build_coop_exit',
      'finalize_coop_exit',
      ''
    ]) {
      assert.throws(() => assertAllowedRpcMethod('sharedmn', [mutating]), `Expected sharedmn ${mutating} to be blocked`)
    }

    // 3. Sanitizer strips wallet-ownership flags & control characters, preserves package on getoffer, groups join requests
    const offerIdA = 'a'.repeat(64)
    const offerIdB = 'b'.repeat(64)
    const rawOffers = [
      {
        offerId: offerIdA,
        version: 1,
        source: 'p2p',
        isMine: true,
        coordinatorPubKey: '02' + '1'.repeat(64),
        mode: 'trustless',
        csvLock: 8640,
        csvLockType: 'blocks',
        csvLockDays: 3.004,
        adminM: 2,
        collateralAmountSat: 420000000000,
        collateralAmount: 4200,
        refundFeeSat: 1000,
        totalSlots: 2,
        openSlots: 1,
        joinRequestCount: 0,
        slots: [
          { slot: 0, role: 'coordinator', shareBps: 5000, sharePct: '50.00%', amountSat: 210000000000, amount: 2100 },
          { slot: 1, role: 'co-owner', shareBps: 5000, sharePct: '50.00%', amountSat: 210000000000, amount: 2100 }
        ],
        createdTime: 1797780000,
        expiresAt: 1797866400,
        expiresInSecs: 86400,
        fundsTxid: 'c'.repeat(64),
        fundsVout: 0,
        fundsAmountSat: 210000000000,
        fundsAmount: 2100,
        contact: 'tg:@alice\u0007\n',
        firstSeen: 1797780005,
        package: 'KTSMOFFER1abc'
      },
      {
        offerId: offerIdB,
        version: 1,
        source: 'local',
        isMine: false,
        coordinatorPubKey: '03' + '2'.repeat(64),
        mode: 'trustless',
        csvLock: 8640,
        csvLockType: 'blocks',
        csvLockDays: 3,
        adminM: 2,
        collateralAmountSat: 420000000000,
        collateralAmount: 4200,
        refundFeeSat: 1000,
        totalSlots: 4,
        openSlots: 3,
        joinRequestCount: 0,
        slots: [],
        createdTime: 1797781000,
        expiresAt: 1797867400,
        expiresInSecs: 86400,
        fundsTxid: 'd'.repeat(64),
        fundsVout: 1,
        fundsAmountSat: 105000000000,
        fundsAmount: 1050,
        contact: '',
        firstSeen: 1797781002
      }
    ]
    const rawJoins = [
      {
        joinId: 'e'.repeat(64),
        offerId: offerIdA,
        slotIndex: 1,
        shareBps: 5000,
        slotAmountSat: 210000000000,
        slotAmount: 2100,
        fundsTxid: 'f'.repeat(64),
        fundsVout: 0,
        fundsAmountSat: 210000000000,
        fundsAmount: 2100,
        fundsPubKey: '03' + '3'.repeat(64),
        participantPubKey: '03' + '4'.repeat(64),
        payoutAddress: TREASURY_ADDRESS,
        contact: 'mail\u0000@bob',
        createdTime: 1797780100,
        expiresAt: 1797866500,
        expiresInSecs: 86000,
        source: 'p2p',
        isMine: true,
        isForMyOffer: true
      }
    ]

    const sanitizedOffer = sanitizeSharedMnOffer(rawOffers[0])
    assert.ok(sanitizedOffer)
    assert.equal('isMine' in sanitizedOffer, false)
    assert.equal(sanitizedOffer.contact, 'tg:@alice')
    assert.equal(sanitizedOffer.package, 'KTSMOFFER1abc')
    assert.equal(sanitizedOffer.csvLockDays, 3)

    const sanitizedJoin = sanitizeSharedMnJoinRequest(rawJoins[0])
    assert.ok(sanitizedJoin)
    assert.equal('isMine' in sanitizedJoin, false)
    assert.equal('isForMyOffer' in sanitizedJoin, false)
    assert.equal(sanitizedJoin.contact, 'mail@bob')

    const overview = buildSharedMnOverview(rawOffers, rawJoins)
    assert.equal(overview.summary.offerCount, 2)
    assert.equal(overview.summary.totalSlots, 6)
    assert.equal(overview.summary.totalOpenSlots, 4)
    assert.equal(overview.summary.joinRequestCount, 1)
    assert.equal(overview.summary.totalCollateralKrista, 8400)
    // Sorted newest first
    assert.equal(overview.offers[0]!.offerId, offerIdB)
    assert.equal(overview.offers[1]!.offerId, offerIdA)
    assert.equal(overview.offers[1]!.joinRequestCount, 1)
    assert.equal(overview.offers[1]!.joinRequests?.length, 1)

    const filtered = buildSharedMnOverview(rawOffers, rawJoins, offerIdA)
    assert.equal(filtered.summary.offerCount, 1)
    assert.equal(filtered.summary.joinRequestCount, 1)
    assert.equal(filtered.offers[0]!.offerId, offerIdA)

    // 4. RPC unavailability detection
    assert.equal(isSharedMnRpcUnavailableError(new Error('RPC Error: {"code":-32601,"message":"Method not found"}')), true)
    assert.equal(isSharedMnRpcUnavailableError(new Error("Unknown sharedmn command 'listjoinrequests'")), true)
    assert.equal(isSharedMnRpcUnavailableError(new Error('Offer not found (expired, already cancelled, or unknown)')), false)
  })
})
