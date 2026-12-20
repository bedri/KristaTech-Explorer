export interface MilestoneInfo {
  currentEra: string
  currentEraTr: string
  algorithmLabel: string
  nextHeight: number
  nextLabel: string
  nextLabelTr: string
  progressPct: number
  blocksRemaining: number
  etaSeconds: number
}

export interface CoordinatorWeightSummary {
  isModelD: boolean
  vrfVersion: 'ADAM_MN_COORD_V6'
  mode: 'mn_uniform' | 'cold_start_fallback'
  fallbackTimeoutSecs: number
  mnFloorPct: number
  mnFloorCondition: string
  vrfKeyMaturityBlocks: number
  mnWeightEach: number
  effectiveMnWeightEach: number
  coinLockWeightEach: number
  powLockWeightEach: number
  activeMnCount: number
  eligibleCoinLockSeats: number
  eligiblePowLockSeats: number
  totalMnWeight: number
  totalCoinLockWeight: number
  totalPowLockWeight: number
  totalPoolWeight: number
  mnSharePct: number
  coinLockSharePct: number
  powLockSharePct: number
  perMnSeatPct: number
  perCoinLockSeatPct: number
  perPowLockSeatPct: number
  mnFloorApplied: boolean
}

export interface AdamTrackSpec {
  isModelD: boolean
  isBootstrapPow: boolean
  committeeActive: boolean
  committeeSize: number
  masternodeQuota: number
  coinLockQuota: number
  openPowQuota: number
  zeroCoinMaxSeats: number
  threshold: number
  minRelaxedThreshold: number
  committeePoolPct: number
  perSeatNetPct: number
  llmqEffectivePct: number
  llmqRampTargetMns: number
  llmqRampActive: boolean
}

export const TARGET_BLOCK_TIME_SECONDS = 30
export const PROTOCOL_VERSION_CURRENT = 71013
export const SHMN_OFFER_PROTO_VERSION = 71011
export const SHMN_JOIN_PROTO_VERSION = 71013
export const ADAM_EMERGENCY_LIVENESS_HEIGHT = 12165
export const LLMQ_MID_EPOCH_TURNOVER_HEIGHT = 16600
export const DECAY_INTERVAL_BLOCKS = 259200
export const MODEL_D_ACTIVATION_HEIGHT = 200
export const STAKE_MATURITY_V2_HEIGHT = 601
export const TREASURY_PAYOUT_INTERVAL_BLOCKS = 240
export const ADAM_MODELD_MASTERNODE_TRACK_QUOTA = 0
export const ADAM_MODELD_COIN_LOCK_TRACK_QUOTA = 5
export const ADAM_MODELD_FREE_TRACK_QUOTA = 5
export const ADAM_MODELD_OPEN_POW_TRACK_QUOTA = 5
export const ADAM_MODELD_ZERO_COIN_OPEN_SEATS = 5
export const ADAM_MODELD_COMMITTEE_SIZE = 10
export const ADAM_MODELD_THRESHOLD = 5
export const ADAM_MODELD_MIN_RELAXED_THRESHOLD = 3
export const MODEL_D_LLMQ_RAMP_MNS = 25
export const MAX_ZEROCOIN_BOOTSTRAP_MINERS_FAIRNESS = 150
export const LLMQ_FALLBACK_COIN_LOCK_CAP = 2
export const ADAM_FALLBACK_COORDINATOR_TIMEOUT_SECS = 45
export const ADAM_VRF_KEY_MATURITY_BLOCKS = 100
export const ADAM_PUZZLE_ALGO_COUNT = 17
export const ADAM_V12_PERMUTATION_COUNT = 4080
export const REWARD_FLUSH_NUMERATOR = 21
export const REWARD_FLUSH_DENOMINATOR = 85
export const REWARD_FLUSH_FLOOR_SATS = 1_000_000
export const REWARD_INACTIVITY_FLUSH_BLOCKS = 2880
export const REWARD_DUST_PRUNE_BLOCKS = 259200
export const REWARD_MAX_FLUSHES_PER_BLOCK = 16
export const PROTOCOL_BURN_SCRIPT_HEX = '6a054b5442524e'
export const PROTOCOL_BURN_SCRIPT_ASM = 'OP_RETURN 4b5442524e'

/**
 * Checks whether an output script matches KRISTA UTXO Hygiene `OP_RETURN <"KTBRN">`.
 */
export function isProtocolBurnScript(
  scriptHex?: string | null,
  scriptAsm?: string | null
): boolean {
  const hexNorm = (scriptHex || '').trim().toLowerCase()
  if (hexNorm === PROTOCOL_BURN_SCRIPT_HEX) return true
  const asmNorm = (scriptAsm || '').trim().toLowerCase()
  return asmNorm === 'op_return 4b5442524e'
}

/**
 * Checks whether an output script carries a KTIP-0016 lag-1 `"KTLQ"` LLMQ quorum receipt.
 */
export function isLlmqReceiptScript(scriptAsm?: string | null): boolean {
  if (!scriptAsm) return false
  return /^OP_RETURN\s+4b544c51[0-9a-f]{2,}$/i.test(scriptAsm.trim())
}

/**
 * Validates Bech32 SegWit v0 addresses (`kt1q...` / `tk1q...` / `rt1q...`).
 */
export function isSegwitAddress(addr?: string | null): boolean {
  return /^(kt|tk|rt)1q[ac-hj-np-z02-9]{38,58}$/.test((addr || '').trim())
}

/**
 * Validates Bech32m Taproot addresses (`kt1p...` / `tk1p...` / `rt1p...`).
 */
export function isTaprootAddress(addr?: string | null): boolean {
  return /^(kt|tk|rt)1p[ac-hj-np-z02-9]{58}$/.test((addr || '').trim())
}

/**
 * Returns Bootstrap PoW (< 200) or KTIP-0016 10-seat Model D (5 Coin-Lock + 5 Free Entry @ #200+,
 * with M < 25 early-MN LLMQ ramp-in shifting unused LLMQ share 1:1 to ADAM miners).
 */
export function getAdamTrackSpec(
  height: number,
  activeMnCount = MODEL_D_LLMQ_RAMP_MNS
): AdamTrackSpec {
  const h = Math.max(0, Math.floor(Number(height) || 0))
  const isModelD = h >= MODEL_D_ACTIVATION_HEIGHT
  const mCount = Math.max(0, Math.floor(Number(activeMnCount) || 0))
  const effRampMns = Math.max(1, Math.min(mCount, MODEL_D_LLMQ_RAMP_MNS))
  const llmqEffectivePct = Math.round(((35 * effRampMns) / MODEL_D_LLMQ_RAMP_MNS) * 100) / 100
  const committeePoolPct = Math.round((70 - llmqEffectivePct) * 100) / 100
  const perSeatNetPct = Math.round((committeePoolPct / ADAM_MODELD_COMMITTEE_SIZE) * 1000) / 1000

  return {
    isModelD,
    isBootstrapPow: !isModelD,
    committeeActive: isModelD,
    committeeSize: ADAM_MODELD_COMMITTEE_SIZE,
    masternodeQuota: ADAM_MODELD_MASTERNODE_TRACK_QUOTA,
    coinLockQuota: ADAM_MODELD_COIN_LOCK_TRACK_QUOTA,
    openPowQuota: ADAM_MODELD_OPEN_POW_TRACK_QUOTA,
    zeroCoinMaxSeats: ADAM_MODELD_ZERO_COIN_OPEN_SEATS,
    threshold: ADAM_MODELD_THRESHOLD,
    minRelaxedThreshold: ADAM_MODELD_MIN_RELAXED_THRESHOLD,
    committeePoolPct,
    perSeatNetPct,
    llmqEffectivePct,
    llmqRampTargetMns: MODEL_D_LLMQ_RAMP_MNS,
    llmqRampActive: isModelD && mCount < MODEL_D_LLMQ_RAMP_MNS
  }
}

/**
 * Avoids walking back to Genesis block 0 when the chain height is within the default 120-block
 * hashrate lookup window, preventing Genesis timestamp gaps from collapsing reported hashrate.
 */
export function getSafeHashrateLookupWindow(height: number, defaultLookup = 120): number {
  const h = Math.max(0, Math.floor(Number(height) || 0))
  const windowSize = Math.max(1, Math.floor(Number(defaultLookup) || 120))
  if (h >= 2 && h <= windowSize) {
    return h - 1
  }
  return windowSize
}

/**
 * Dynamic BFT LLMQ quorum sizing matching src/llmq.cpp:GetTargetQuorumSize & GetQuorumThreshold.
 * Hardening v4 (height >= 1) enforces 2/3 BFT supermajority: floor(2N/3) + 1.
 */
export function getDynamicLlmqSpec(
  activeMnCount: number,
  hardeningV4 = true
): { size: number; threshold: number } {
  const count = Math.max(0, Math.floor(Number(activeMnCount) || 0))
  let size = 5
  if (count >= 100) size = 15
  else if (count >= 50) size = 11
  else if (count >= 25) size = 9

  const rawThreshold = hardeningV4 ? Math.floor((2 * size) / 3) + 1 : Math.floor(size / 2) + 1
  const threshold = Math.min(size, Math.max(2, rawThreshold))
  return { size, threshold }
}

export function toSatoshi(amount: number | null | undefined): number {
  return Math.round((amount || 0) * 1e8)
}

export function fromSatoshi(sats: number): number {
  return Math.round(sats) / 1e8
}

const FIXED_SCALE = 1000000000000000000n // 10^18
const DECAY_NUM = 978500000000000000n // 0.9785 * 10^18

function computeDecayedSubsidySats(period: number): number {
  let factor = FIXED_SCALE
  let base = DECAY_NUM
  let exp = Math.max(0, Math.floor(period))
  while (exp > 0) {
    if ((exp & 1) === 1) {
      factor = (factor * base + FIXED_SCALE / 2n) / FIXED_SCALE
    }
    exp >>= 1
    if (exp > 0) {
      base = (base * base + FIXED_SCALE / 2n) / FIXED_SCALE
    }
  }
  const rawSubsidy = BigInt(17 * 1e8) * factor
  return Number((rawSubsidy + FIXED_SCALE / 2n) / FIXED_SCALE)
}

/**
 * Exact C++ CMasternode::GetBlockValue(nHeight) schedule in KRISTA:
 * - Block 0..1: 0 KRISTA spendable (Zero Premine)
 * - Block >= 2: 17 * (0.9785 ^ floor((height - 2) / 259200)) via 128-bit fixed-point math
 */
export function calculateBlockSubsidy(height: number): number {
  if (!Number.isFinite(height) || height <= 1) return 0
  const h = Math.floor(height)
  const period = Math.floor((h - 2) / DECAY_INTERVAL_BLOCKS)
  return fromSatoshi(computeDecayedSubsidySats(period))
}

/**
 * Exact theoretical cumulative block emission up to `height` using satoshi integer math.
 */
export function calculateTotalSupply(height: number): number {
  if (!Number.isFinite(height) || height <= 1) return 0
  const h = Math.floor(height)
  let totalSats = 0

  let cur = 2
  while (cur <= h) {
    const period = Math.floor((cur - 2) / DECAY_INTERVAL_BLOCKS)
    const nextHeight = 2 + (period + 1) * DECAY_INTERVAL_BLOCKS
    const blocksInEpoch = Math.min(h - cur + 1, nextHeight - cur)
    const subsidySats = computeDecayedSubsidySats(period)
    totalSats += blocksInEpoch * subsidySats
    cur += blocksInEpoch
  }

  return fromSatoshi(totalSats)
}

/**
 * Exact KTIP-0015 emission-scaled `rewarddb` auto-flush threshold in KRISTA:
 * max(0.01 KRISTA, floor(GetBlockValue(max(2, H)) * 21 / 85)) -> 4.20000000 in Period 0.
 */
export function calculateRewardFlushThreshold(height: number): number {
  const effH = !Number.isFinite(height) || height <= 1 ? 2 : Math.floor(height)
  const period = Math.floor((effH - 2) / DECAY_INTERVAL_BLOCKS)
  const blockValSats = BigInt(computeDecayedSubsidySats(period))
  const scaled = (blockValSats * BigInt(REWARD_FLUSH_NUMERATOR)) / BigInt(REWARD_FLUSH_DENOMINATOR)
  const floor = BigInt(REWARD_FLUSH_FLOOR_SATS)
  return fromSatoshi(Number(scaled > floor ? scaled : floor))
}

function sumTreasurySplitSatsRange(startHeight: number, endHeight: number): number {
  if (endHeight < startHeight || endHeight <= 1) return 0
  let total = 0n
  let h = Math.max(2, startHeight)
  while (h <= endHeight) {
    const period = Math.floor((h - 2) / DECAY_INTERVAL_BLOCKS)
    const periodEnd = Math.min(endHeight, 2 + (period + 1) * DECAY_INTERVAL_BLOCKS - 1)
    const blockValSats = BigInt(computeDecayedSubsidySats(period))
    const perBlockTreasury = (blockValSats * 7n) / 100n
    total += perBlockTreasury * BigInt(periodEnd - h + 1)
    h = periodEnd + 1
  }
  return Number(total)
}

/**
 * Exact C++ GetEpochBaseTreasuryPayout(nHeight): pays accumulated 7% Base Treasury
 * once every 240 blocks (Blocks 2..240 -> 284.41 KRISTA, 241..480 -> 285.6 KRISTA, etc.).
 */
export function calculateEpochBaseTreasuryPayout(height: number): number {
  const h = Math.floor(Number(height) || 0)
  if (h <= 1 || h % TREASURY_PAYOUT_INTERVAL_BLOCKS !== 0) return 0
  const start = Math.max(2, h - TREASURY_PAYOUT_INTERVAL_BLOCKS + 1)
  return fromSatoshi(sumTreasurySplitSatsRange(start, h))
}

/**
 * Returns 7% Base Treasury accrued since the last 240-block payout boundary (0 on exact boundary).
 */
export function calculatePendingEpochTreasury(height: number): number {
  const h = Math.floor(Number(height) || 0)
  if (h <= 1 || h % TREASURY_PAYOUT_INTERVAL_BLOCKS === 0) return 0
  const lastPayout = h - (h % TREASURY_PAYOUT_INTERVAL_BLOCKS)
  const start = Math.max(2, lastPayout + 1)
  return fromSatoshi(sumTreasurySplitSatsRange(start, h))
}

export function buildConsensusInfo(height: number): MilestoneInfo {
  const h = Math.max(0, Math.floor(height || 0))

  if (h < MODEL_D_ACTIVATION_HEIGHT) {
    const rem = MODEL_D_ACTIVATION_HEIGHT - h
    return {
      currentEra: 'Bootstrap PoW (BASE_NETWORK)',
      currentEraTr: 'Başlangıç PoW (BASE_NETWORK)',
      algorithmLabel: 'Bootstrap PoW • X11KVS',
      nextHeight: MODEL_D_ACTIVATION_HEIGHT,
      nextLabel: 'UPGRADE_MODELD (10-Seat • 45/35/20 • KTIP-0016)',
      nextLabelTr: 'UPGRADE_MODELD (10-Koltuk • 45/35/20 • KTIP-0016)',
      progressPct: Math.min(100, Math.round((h / MODEL_D_ACTIVATION_HEIGHT) * 1000) / 10),
      blocksRemaining: rem,
      etaSeconds: rem * TARGET_BLOCK_TIME_SECONDS
    }
  }

  if (h < STAKE_MATURITY_V2_HEIGHT) {
    const rem = STAKE_MATURITY_V2_HEIGHT - h
    const span = STAKE_MATURITY_V2_HEIGHT - MODEL_D_ACTIVATION_HEIGHT
    return {
      currentEra: 'Model D (KTIP-0016 45/35/20 • KTIP-0015 rewarddb)',
      currentEraTr: 'Model D (KTIP-0016 45/35/20 • KTIP-0015 rewarddb)',
      algorithmLabel: 'Model D • 10-Seat (5 CL + 5 Free) & 2/3 BFT LLMQ',
      nextHeight: STAKE_MATURITY_V2_HEIGHT,
      nextLabel: 'PoS 600-Confirmation Staking Maturity',
      nextLabelTr: 'PoS 600-Onay Staking Olgunluğu',
      progressPct: Math.min(100, Math.round(((h - MODEL_D_ACTIVATION_HEIGHT) / span) * 1000) / 10),
      blocksRemaining: rem,
      etaSeconds: rem * TARGET_BLOCK_TIME_SECONDS
    }
  }

  const period = Math.floor((h - 2) / DECAY_INTERVAL_BLOCKS)
  const start = 2 + period * DECAY_INTERVAL_BLOCKS
  const nextHeight = start + DECAY_INTERVAL_BLOCKS
  const rem = nextHeight - h
  return {
    currentEra:
      period === 0
        ? 'Model D (45/35/20 • PoBLS + 2/3 BFT LLMQ)'
        : `Model D • Epoch #${period + 1}`,
    currentEraTr:
      period === 0
        ? 'Model D (45/35/20 • PoBLS + 2/3 BFT LLMQ)'
        : `Model D • Dönem #${period + 1}`,
    algorithmLabel: 'Model D • 10-Seat (5+5) • MN PoBLS & 2/3 LLMQ',
    nextHeight,
    nextLabel: `Emission Decay Epoch #${period + 2} (-2.15%)`,
    nextLabelTr: `Emisyon Azaltım Dönemi #${period + 2} (-%2.15)`,
    progressPct: Math.min(100, Math.round(((h - start) / DECAY_INTERVAL_BLOCKS) * 1000) / 10),
    blocksRemaining: rem,
    etaSeconds: rem * TARGET_BLOCK_TIME_SECONDS
  }
}

export function calculateModelDSplits(
  height: number,
  customSubsidy?: number,
  activeMnCount = MODEL_D_LLMQ_RAMP_MNS
) {
  const subsidy = customSubsidy !== undefined ? customSubsidy : calculateBlockSubsidy(height)
  const totalSats = toSatoshi(subsidy)
  const epochTreasuryPayout = customSubsidy !== undefined ? 0 : calculateEpochBaseTreasuryPayout(height)
  const flushThreshold = calculateRewardFlushThreshold(height)

  if (totalSats <= 0) {
    return {
      subsidy: 0,
      treasury: 0,
      epochTreasuryPayout,
      flushThreshold,
      netPool: 0,
      passiveMn: 0,
      producer: 0,
      posStaker: 0,
      posCoordinator: 0,
      llmqTotal: 0,
      llmqPerSigner: 0,
      llmqQuorumSize: 0,
      llmqEffectivePct: 0,
      committeeEffectivePct: 0,
      llmqRampTargetMns: MODEL_D_LLMQ_RAMP_MNS,
      llmqRampActive: false,
      committeeSeats: 0,
      committeeTotal: 0,
      committeeSeatEach: 0,
      mnSeatEach: 0,
      coinLockSeat: 0,
      openPowSeatEach: 0
    }
  }

  const treasurySats = Math.floor((totalSats * 7) / 100)
  const netPoolSats = totalSats - treasurySats

  if (height < MODEL_D_ACTIVATION_HEIGHT) {
    return {
      subsidy: fromSatoshi(totalSats),
      treasury: fromSatoshi(treasurySats),
      epochTreasuryPayout,
      flushThreshold,
      netPool: fromSatoshi(netPoolSats),
      passiveMn: 0,
      producer: fromSatoshi(netPoolSats),
      posStaker: fromSatoshi(netPoolSats),
      posCoordinator: 0,
      llmqTotal: 0,
      llmqPerSigner: 0,
      llmqQuorumSize: 0,
      llmqEffectivePct: 0,
      committeeEffectivePct: 0,
      llmqRampTargetMns: MODEL_D_LLMQ_RAMP_MNS,
      llmqRampActive: false,
      committeeSeats: 0,
      committeeTotal: 0,
      committeeSeatEach: 0,
      mnSeatEach: 0,
      coinLockSeat: 0,
      openPowSeatEach: 0
    }
  }

  // KTIP-0016 v2.3.1 ComputeModelDNetSplits (45/35/20 steady-state with M < 25 early-MN LLMQ ramp-in):
  // 10% Passive MN, 35% Signer-Only LLMQ scaled by max(1, min(M, 25))/25, unused shifted to 35% ADAM Committee, 20% Producer (PoS 17%+3%).
  const mCount = Math.max(0, Math.floor(Number(activeMnCount) || 0))
  const effRampMns = Math.max(1, Math.min(mCount, MODEL_D_LLMQ_RAMP_MNS))
  const passiveMnSats = Math.floor((netPoolSats * 10) / 100)
  const llmqFullSats = Math.floor((netPoolSats * 35) / 100)
  const committeeBaseSats = Math.floor((netPoolSats * 35) / 100)
  const llmqSats =
    effRampMns >= MODEL_D_LLMQ_RAMP_MNS
      ? llmqFullSats
      : Math.floor((llmqFullSats * effRampMns) / MODEL_D_LLMQ_RAMP_MNS)
  const committeeSats = committeeBaseSats + (llmqFullSats - llmqSats)
  const producerSats = netPoolSats - passiveMnSats - llmqSats - committeeSats
  const posCoordinatorSats = Math.floor((netPoolSats * 3) / 100)
  const posStakerSats = producerSats - posCoordinatorSats

  const llmqSpec = getDynamicLlmqSpec(mCount)
  const committeeSeatEach = fromSatoshi(Math.floor(committeeSats / ADAM_MODELD_COMMITTEE_SIZE))
  const llmqEffectivePct = Math.round(((100 * llmqSats) / netPoolSats) * 100) / 100
  const committeeEffectivePct = Math.round(((100 * committeeSats) / netPoolSats) * 100) / 100

  return {
    subsidy: fromSatoshi(totalSats),
    treasury: fromSatoshi(treasurySats),
    epochTreasuryPayout,
    flushThreshold,
    netPool: fromSatoshi(netPoolSats),
    passiveMn: fromSatoshi(passiveMnSats),
    producer: fromSatoshi(producerSats),
    posStaker: fromSatoshi(posStakerSats),
    posCoordinator: fromSatoshi(posCoordinatorSats),
    llmqTotal: fromSatoshi(llmqSats),
    llmqPerSigner: fromSatoshi(Math.floor(llmqSats / llmqSpec.size)),
    llmqQuorumSize: llmqSpec.size,
    llmqEffectivePct,
    committeeEffectivePct,
    llmqRampTargetMns: MODEL_D_LLMQ_RAMP_MNS,
    llmqRampActive: mCount < MODEL_D_LLMQ_RAMP_MNS,
    committeeSeats: ADAM_MODELD_COMMITTEE_SIZE,
    committeeTotal: fromSatoshi(committeeSats),
    committeeSeatEach,
    mnSeatEach: 0,
    coinLockSeat: committeeSeatEach,
    openPowSeatEach: committeeSeatEach
  }
}

/**
 * Computes KTIP-0016 PoBLS Coordinator selection odds (`ADAM_MN_COORD_V6`, src/adam/adam_election.cpp:252-314):
 * - Uniform random draw over matured Active Masternodes (100-blk VRF maturity; fallback to all Active MNs).
 * - Cold-start fallback to Coin-Lock -> Bootstrap -> Free Entry ONLY when 0 Active MNs exist.
 */
export function calculateCoordinatorWeights(
  counts: {
    masternode?: number
    coin_lock?: number
    pow_lock?: number
  },
  height = MODEL_D_ACTIVATION_HEIGHT
): CoordinatorWeightSummary {
  const h = Math.max(0, Math.floor(Number(height) || 0))
  const isModelD = h >= MODEL_D_ACTIVATION_HEIGHT
  const activeMnCount = Math.max(0, Math.floor(counts.masternode || 0))
  const eligibleCoinLockSeats = Math.max(0, Math.floor(counts.coin_lock || 0))
  const eligiblePowLockSeats = Math.max(0, Math.floor(counts.pow_lock || 0))

  if (activeMnCount > 0) {
    return {
      isModelD,
      vrfVersion: 'ADAM_MN_COORD_V6',
      mode: 'mn_uniform',
      fallbackTimeoutSecs: ADAM_FALLBACK_COORDINATOR_TIMEOUT_SECS,
      mnFloorPct: 100,
      mnFloorCondition: 'MN-Only Uniform (KTIP-0016)',
      vrfKeyMaturityBlocks: ADAM_VRF_KEY_MATURITY_BLOCKS,
      mnWeightEach: 1,
      effectiveMnWeightEach: 1,
      coinLockWeightEach: 0,
      powLockWeightEach: 0,
      activeMnCount,
      eligibleCoinLockSeats,
      eligiblePowLockSeats,
      totalMnWeight: activeMnCount,
      totalCoinLockWeight: 0,
      totalPowLockWeight: 0,
      totalPoolWeight: activeMnCount,
      mnSharePct: 100,
      coinLockSharePct: 0,
      powLockSharePct: 0,
      perMnSeatPct: Math.round(10000 / activeMnCount) / 100,
      perCoinLockSeatPct: 0,
      perPowLockSeatPct: 0,
      mnFloorApplied: false
    }
  }

  return {
    isModelD,
    vrfVersion: 'ADAM_MN_COORD_V6',
    mode: 'cold_start_fallback',
    fallbackTimeoutSecs: ADAM_FALLBACK_COORDINATOR_TIMEOUT_SECS,
    mnFloorPct: 100,
    mnFloorCondition: 'Cold-Start Miner Fallback (0 MNs)',
    vrfKeyMaturityBlocks: ADAM_VRF_KEY_MATURITY_BLOCKS,
    mnWeightEach: 1,
    effectiveMnWeightEach: 0,
    coinLockWeightEach: eligibleCoinLockSeats > 0 ? 1 : 0,
    powLockWeightEach: 0,
    activeMnCount: 0,
    eligibleCoinLockSeats,
    eligiblePowLockSeats,
    totalMnWeight: 0,
    totalCoinLockWeight: eligibleCoinLockSeats,
    totalPowLockWeight: 0,
    totalPoolWeight: eligibleCoinLockSeats,
    mnSharePct: 0,
    coinLockSharePct: eligibleCoinLockSeats > 0 ? 100 : 0,
    powLockSharePct: 0,
    perMnSeatPct: 0,
    perCoinLockSeatPct: eligibleCoinLockSeats > 0 ? Math.round(10000 / eligibleCoinLockSeats) / 100 : 0,
    perPowLockSeatPct: 0,
    mnFloorApplied: false
  }
}

export type DetectedQueryType =
  | 'empty'
  | 'height'
  | 'hash'
  | 'taproot'
  | 'address'
  | 'pubkey'
  | 'bls_pubkey'
  | 'unknown'

export const NODE_P2P_V2_SERVICE_BIT = 0x800n // 1 << 11 (BIP324 v2 encrypted transport)

export function hasBip324ServiceFlag(services: string | number | null | undefined): boolean {
  if (services === null || services === undefined) return false
  try {
    let bits = 0n
    if (typeof services === 'number') {
      if (!Number.isFinite(services) || services < 0) return false
      bits = BigInt(Math.floor(services))
    } else {
      const cleaned = String(services).trim().replace(/^0x/i, '')
      if (!/^[0-9a-fA-F]+$/.test(cleaned)) return false
      bits = BigInt(`0x${cleaned}`)
    }
    return (bits & NODE_P2P_V2_SERVICE_BIT) !== 0n
  } catch (_) {
    return false
  }
}

export function detectSearchQueryType(raw: string): DetectedQueryType {
  const q = (raw || '').trim()
  if (!q) return 'empty'
  if (/^\d{1,9}$/.test(q)) return 'height'
  if (/^[0-9a-fA-F]{64}$/.test(q)) return 'hash'
  if (/^(02|03)[0-9a-fA-F]{64}$/.test(q)) return 'pubkey'
  if (/^[0-9a-fA-F]{96}$/.test(q)) return 'bls_pubkey'
  if (isTaprootAddress(q)) return 'taproot'
  if (isSegwitAddress(q) || /^[1-9A-HJ-NP-Za-km-z]{33,36}$/.test(q)) return 'address'
  return 'unknown'
}

/**
 * Privacy-masks peer socket endpoints before exposing them in public telemetry.
 * Example: "168.119.227.178:27999" -> "168.119.xxx.xxx:27999"
 */
export function maskPeerAddr(addr: string | null | undefined): string {
  const raw = (addr || '').trim()
  if (!raw) return 'masked'

  // IPv4 with optional port
  const v4 = raw.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}(:\d+)?$/)
  if (v4) {
    return `${v4[1]}.${v4[2]}.xxx.xxx${v4[3] || ''}`
  }

  // Bracketed IPv6 with optional port
  const v6b = raw.match(/^\[([0-9a-fA-F:]+)\](:\d+)?$/)
  if (v6b && v6b[1]) {
    const segs = v6b[1].split(':').filter(Boolean)
    const head = segs.slice(0, 2).join(':') || 'ipv6'
    return `[${head}:xxxx:xxxx]${v6b[2] || ''}`
  }

  // Bare IPv6
  if (raw.includes(':')) {
    const segs = raw.split(':').filter(Boolean)
    return `${segs.slice(0, 2).join(':') || 'ipv6'}:xxxx:xxxx`
  }

  return 'peer.masked'
}

export interface RewardOutputClassificationInput {
  n: number
  address: string
  amount: number
  scriptType?: string | null
  scriptAsm?: string | null
  scriptHex?: string | null
}

export interface RewardOutputClassificationContext {
  height: number
  isProofOfStake: boolean
  adamCoordinator?: string | null
  solvedCommitteeAddrs?: Set<string>
  solvedSeatCount?: number
  prevLlmqSignerAddrs?: Set<string>
  activeMnCount?: number
  rewardLedgerActive?: boolean
  treasuryAddress: string
  isBurnAddress: (addr: string) => boolean
}

/**
 * Classifies coinbase/coinstake vout entries according to C++ FillBlockPayee order, KTIP-0015 rewarddb flushes, and KTIP-0016 splits.
 */
export function classifyBlockRewardOutputs(
  outputs: RewardOutputClassificationInput[],
  ctx: RewardOutputClassificationContext
): Array<RewardOutputClassificationInput & { role: string }> {
  const positive = (outputs || []).filter((o) => (o.amount || 0) > 0)
  if (positive.length === 0) return []

  const splits = calculateModelDSplits(ctx.height, undefined, ctx.activeMnCount ?? 0)
  const subsidySats = toSatoshi(splits.subsidy)
  const passiveMnSats = toSatoshi(splits.passiveMn)
  const llmqSignerSats = toSatoshi(splits.llmqPerSigner)
  const committeeSeatSats = toSatoshi(splits.committeeSeatEach)
  const posCoordSats = toSatoshi(splits.posCoordinator)
  const ledgerActive = ctx.rewardLedgerActive !== undefined ? ctx.rewardLedgerActive : ctx.height >= 1

  const near = (sats: number, target: number, tol = 25) =>
    target > 0 && Math.abs(sats - target) <= tol

  const stakerBaseOut = ctx.isProofOfStake ? positive.find((o) => o.n === 1) : undefined
  const stakerAddr = stakerBaseOut?.address || ''
  let stakerSplitEnded = false

  // Count how many non-treasury, non-burn payouts exist after producer/staker in Model D
  const solvedCountHint = ctx.solvedSeatCount ?? (ctx.solvedCommitteeAddrs?.size || 0)
  let remainingCommitteeSlots = solvedCountHint
  let assignedPassiveMn = false
  let assignedPosCoord = false

  // Find last consensus payee index (before trailing Treasury & Protocol Burn outputs)
  let lastConsensusIdx = -1
  for (let i = positive.length - 1; i >= 0; i--) {
    const out = positive[i]!
    const addr = out.address || ''
    if (addr !== ctx.treasuryAddress && !ctx.isBurnAddress(addr) && !isProtocolBurnScript(out.scriptHex, out.scriptAsm)) {
      lastConsensusIdx = i
      break
    }
  }

  return positive.map((out, idx) => {
    const addr = out.address || ''
    const sats = toSatoshi(out.amount)
    let role = 'miner_reward'

    if (ctx.isBurnAddress(addr) || isProtocolBurnScript(out.scriptHex, out.scriptAsm)) {
      return { ...out, role: 'protocol_burn' }
    }
    if (addr === ctx.treasuryAddress) {
      return { ...out, role: 'treasury' }
    }

    if (ctx.height >= MODEL_D_ACTIVATION_HEIGHT) {
      if (!ctx.isProofOfStake && out.n === 0) {
        return { ...out, role: 'producer' }
      }
      if (ctx.isProofOfStake && out.n === 1) {
        return { ...out, role: 'staker' }
      }
      if (ctx.isProofOfStake && out.n > 1) {
        if (!stakerSplitEnded && Boolean(stakerAddr) && addr === stakerAddr && sats > subsidySats) {
          return { ...out, role: 'staker' }
        }
        stakerSplitEnded = true
      }

      if (ledgerActive) {
        return { ...out, role: 'reward_flush' }
      }

      if (
        ctx.isProofOfStake &&
        !assignedPosCoord &&
        idx === lastConsensusIdx &&
        (near(sats, posCoordSats, 5) || (Boolean(ctx.adamCoordinator) && addr === ctx.adamCoordinator))
      ) {
        assignedPosCoord = true
        return { ...out, role: 'coordinator' }
      }
      if (!assignedPassiveMn && near(sats, passiveMnSats, 50)) {
        assignedPassiveMn = true
        return { ...out, role: 'masternode' }
      }
      if (
        (ctx.prevLlmqSignerAddrs?.has(addr) && near(sats, llmqSignerSats, 50)) ||
        (remainingCommitteeSlots === 0 && near(sats, llmqSignerSats, 50))
      ) {
        return { ...out, role: 'llmq' }
      }
      if (remainingCommitteeSlots > 0 && (near(sats, committeeSeatSats, 50) || ctx.solvedCommitteeAddrs?.has(addr))) {
        remainingCommitteeSlots = Math.max(0, remainingCommitteeSlots - 1)
        return { ...out, role: 'committee' }
      }
      if (ctx.prevLlmqSignerAddrs?.has(addr)) {
        return { ...out, role: 'llmq' }
      }
      if (ctx.solvedCommitteeAddrs?.has(addr)) {
        return { ...out, role: 'committee' }
      }
      if (ctx.isProofOfStake && !assignedPosCoord && near(sats, posCoordSats, 5)) {
        assignedPosCoord = true
        return { ...out, role: 'coordinator' }
      }
      role = !assignedPassiveMn ? 'masternode' : 'committee'
      if (!assignedPassiveMn) assignedPassiveMn = true
      return { ...out, role }
    }

    if (ledgerActive && ((!ctx.isProofOfStake && out.n > 0) || (ctx.isProofOfStake && out.n > 1 && !(Boolean(stakerAddr) && addr === stakerAddr && sats > subsidySats)))) {
      return { ...out, role: 'reward_flush' }
    }

    return { ...out, role }
  })
}
