import { callRpc } from '../utils/rpc'
import { dbQuery } from '../utils/db'
import { setCacheControl } from '../utils/api'
import { getCachedStatusData } from './status'
import {
  ADAM_EMERGENCY_LIVENESS_HEIGHT,
  LLMQ_MID_EPOCH_TURNOVER_HEIGHT,
  MODEL_D_ACTIVATION_HEIGHT,
  PROTOCOL_VERSION_CURRENT,
  SHMN_JOIN_PROTO_VERSION,
  calculateBlockSubsidy,
  calculateModelDSplits,
  hasBip324ServiceFlag,
  maskPeerAddr,
  TARGET_BLOCK_TIME_SECONDS
} from '../../app/utils/protocol'

const NETWORK_CACHE_TTL_MS = 5000
let cachedNetwork: any = null
let cachedNetworkTime = 0

export default defineEventHandler(async (event) => {
  setCacheControl(event, 5, 10)
  const now = Date.now()
  if (cachedNetwork && now - cachedNetworkTime < NETWORK_CACHE_TTL_MS) {
    return cachedNetwork
  }

  try {
    const status = await getCachedStatusData()
    const currentHeight = status.height || 0

    // Fetch last 61 blocks to compute 60 block intervals & volume points in chronological order
    const blockRowsDesc = await dbQuery(
      `SELECT height, time, tx_count, size, difficulty, is_pos, reward, solved_seats, version
       FROM blocks
       ORDER BY height DESC
       LIMIT 61`
    )

    const blockSeries: any[] = []
    for (let i = Math.min(blockRowsDesc.length - 1, 59); i >= 0; i--) {
      const b = blockRowsDesc[i]
      const prev = blockRowsDesc[i + 1]
      if (!b) continue
      const dt =
        prev && b.height === prev.height + 1 && prev.height > 0
          ? Math.max(0, (b.time || 0) - (prev.time || 0))
          : b.height === 0
            ? 0
            : TARGET_BLOCK_TIME_SECONDS
      blockSeries.push({
        height: b.height,
        time: b.time,
        deltaTime: dt,
        txCount: b.tx_count || 0,
        size: b.size || 0,
        difficulty: b.difficulty || 0,
        isPos: Boolean(b.is_pos),
        reward: b.reward || calculateBlockSubsidy(b.height),
        solvedSeats: b.solved_seats || 0,
        version: b.version || 1
      })
    }

    const txBreakdownRows = await dbQuery(
      'SELECT tx_type, COUNT(*) as count FROM transactions GROUP BY tx_type'
    )
    const txBreakdown = (txBreakdownRows || []).map((r: any) => ({
      type: r.tx_type || 'standard',
      count: r.count || 0
    }))

    // Fetch peers and strictly mask IP endpoints for privacy
    let peers: any[] = []
    try {
      const rawPeers = await callRpc('getpeerinfo')
      if (Array.isArray(rawPeers)) {
        peers = rawPeers.map((p: any, idx: number) => ({
          id: p.id ?? idx + 1,
          addrMasked: maskPeerAddr(p.addr),
          version: p.version ?? 0,
          subver: p.subver || '',
          services: p.services || '0',
          bip324: hasBip324ServiceFlag(p.services),
          inbound: Boolean(p.inbound),
          syncedHeaders: p.synced_headers ?? -1,
          syncedBlocks: p.synced_blocks ?? -1,
          pingMs: typeof p.pingtime === 'number' ? Math.round(p.pingtime * 1000 * 10) / 10 : null,
          conntime: p.conntime || 0
        }))
      }
    } catch (_) {
      peers = []
    }
    const bip324PeersCount = peers.filter((p) => p.bip324).length
    const proto71013PeersCount = peers.filter((p) => (p.version || 0) >= SHMN_JOIN_PROTO_VERSION).length

    // Fetch live protocol upgrade activations from getblockchaininfo
    let upgrades: any[] = []
    try {
      const bcInfo = await callRpc('getblockchaininfo')
      const rawUpgrades = bcInfo?.upgrades
      if (rawUpgrades && typeof rawUpgrades === 'object') {
        upgrades = Object.entries(rawUpgrades)
          .map(([name, entry]: [string, any]) => ({
            name,
            activationHeight: Number(entry?.activationheight ?? entry?.activationHeight ?? 0),
            status: String(entry?.status || 'pending'),
            active: String(entry?.status || '').toLowerCase() === 'active',
            info: String(entry?.info || '')
          }))
          .sort((a, b) => a.activationHeight - b.activationHeight || a.name.localeCompare(b.name))
      }
    } catch (_) {
      upgrades = []
    }

    // Consensus upgrade roadmap milestones
    const roadmap = [
      {
        id: 'bootstrap',
        height: 1,
        title: 'BASE_NETWORK: Fair Launch, KTDIP3, BIP324, Adaptive PoW & KTIP-0015',
        titleTr: 'BASE_NETWORK: Adil Başlangıç, KTDIP3, BIP324, Uyarlanabilir PoW ve KTIP-0015',
        desc: '0 premine, deterministic KTDIP3 v2 BLS PoP, BIP324 P2P v2, permanent 0-KRISTA Free Entry (15–19 bit Adaptive PoW), OP_RETURN <"KTBRN"> zero-UTXO protocol burns, KTIP-0015 rewarddb accrued ledger (4.20 KRISTA auto-flush), and 2/3 BFT LLMQ.',
        descTr: '0 ön madencilik, deterministik KTDIP3 v2 BLS PoP, BIP324 P2P v2, kalıcı 0-KRISTA Ücretsiz Katılım (15–19 bit Uyarlanabilir PoW), OP_RETURN <"KTBRN"> zero-UTXO protokol yakımları, KTIP-0015 rewarddb birikimli ödül defteri (4,20 KRISTA otomatik ödeme) ve 2/3 BFT LLMQ.'
      },
      {
        id: 'model_d',
        height: 200,
        title: 'KTIP-0016 Role Separation & Model D (45/35/20 • PoMBL v12 • PoBLS)',
        titleTr: 'KTIP-0016 Rol Ayrımı ve Model D (45/35/20 • PoMBL v12 • PoBLS)',
        desc: '10-seat miner committee (5 Coin-Lock + 5 Free Entry; MNs excluded; thr 5→3), Equal-Pay 35%/10 (3.50%/seat steady-state), 45% MN share (35% lag-1 KTLQ Signer LLMQ with M/25 early-MN ramp-in when M < 25 + 10% Passive MN), 20% Producer (PoS 17%+3% Coord), ADAM_MN_COORD_V6, 240-blk epoch treasury, and 3-index consolidated upgrades.',
        descTr: '10 koltuklu madenci komitesi (5 Coin-Lock + 5 Ücretsiz Katılım; MN hariç; eşik 5→3), Eşit Ücret %35/10 (%3,50/koltuk denge durumu), %45 MN payı (%35 gecikmeli KTLQ İmzalayıcı LLMQ [M < 25 iken M/25 kademeli geçiş] + %10 Pasif MN), %20 Üretici (PoS %17+%3 Koord), ADAM_MN_COORD_V6, 240-blok dönem hazinesi ve 3 çekirdek yükseltme indeksi.'
      },
      {
        id: 'stake_maturity_v2',
        height: 601,
        title: 'PoS 600-Confirmation Staking Maturity',
        titleTr: 'PoS 600-Onay Staking Olgunluğu',
        desc: 'First PoS coinstakes meeting 600-block minimum stake maturity (enabled inside UPGRADE_MODELD @ #200), activating full PoS/PoW hybrid block alternation.',
        descTr: '#200. bloktaki UPGRADE_MODELD kapsamında devreye alınan 600-blok minimum stake olgunluğuna ulaşan ilk çıktılarla tam PoS/PoW hibrit blok üretimi başlar.'
      },
      {
        id: 'bootstrap_limit',
        height: 2500,
        title: 'ADAM Bootstrap Window Completion',
        titleTr: 'ADAM Başlangıç Penceresi Tamamlanması',
        desc: 'nAdamBootstrapLimit (2,500) concludes initial bootstrap allowances while 15–19 bit Adaptive Zero-Coin PoW (150-miner cap) and 250-KRISTA Coin-Lock governance continue.',
        descTr: 'nAdamBootstrapLimit (2.500) ilk başlangıç toleransını tamamlar; 15–19 bit Uyarlanabilir Zero-Coin PoW (150 madenci kapasitesi) ve 250-KRISTA Coin-Lock yönetişimi sürer.'
      },
      {
        id: 'adam_emergency_liveness',
        height: ADAM_EMERGENCY_LIVENESS_HEIGHT,
        title: 'ADAM Emergency Liveness & PoS Best-Kernel Auction (v2.4.1)',
        titleTr: 'ADAM Acil Canlılık ve PoS En İyi Çekirdek Açık Artırması (v2.4.1)',
        desc: 'Height-gated ADAM emergency liveness fallback (#12,165), KTIP-0016 auto-registration fixes, best-kernel UTXO selection, and unified coordinator PoS auction.',
        descTr: 'Yükseklik kapılı ADAM acil canlılık yedeği (#12.165), KTIP-0016 otomatik kayıt düzeltmeleri, en iyi çekirdek (best-kernel) UTXO seçimi ve birleşik koordinatör PoS açık artırması.'
      },
      {
        id: 'llmq_turnover_hardening',
        height: LLMQ_MID_EPOCH_TURNOVER_HEIGHT,
        title: 'LLMQ Mid-Epoch Turnover, Privacy & Shared MN Marketplace (Proto 71013)',
        titleTr: 'LLMQ Dönem İçi Devir, Gizlilik ve Ortak MN Pazaryeri (Proto 71013)',
        desc: 'Height-gated LLMQ mid-epoch turnover fallback and PoSe-banned MN exclusion (#16,600), followed by BIP-330 Erlay, BIP-352 Silent Payments, and KTIP-0013 Shared MN P2P offers/join relay (Proto 71013).',
        descTr: 'Yükseklik kapılı LLMQ dönem içi devir yedeği ve PoSe yasaklı MN hariç tutma (#16.600); ardından BIP-330 Erlay, BIP-352 Silent Payments ve KTIP-0013 Ortak MN P2P teklif/katılım aktarımı (Proto 71013).'
      },
      {
        id: 'phase_d',
        height: 259202,
        title: 'Quarterly Decay Epoch #2',
        titleTr: 'Çeyreklik Azaltım Dönemi #2',
        desc: '17 KRISTA Block 2+ base subsidy with smooth -2.15% decay every 259,200 blocks (~90 days).',
        descTr: 'Blok 2 itibarıyla 17 KRISTA blok ödülü ve her 259.200 blokta (~90 gün) yumuşak -%2,15 azaltım.'
      }
    ].map((item) => ({
      ...item,
      activated: currentHeight >= item.height,
      progressPct:
        item.height === 0
          ? 100
          : Math.min(100, Math.round((currentHeight / item.height) * 1000) / 10),
      blocksRemaining: Math.max(0, item.height - currentHeight)
    }))

    const activeMnCount = status.masternodes?.enabled || 0
    const payload = {
      success: true,
      height: currentHeight,
      avgBlockTime: status.avgBlockTime,
      hashrate: status.hashrate,
      difficulty: status.difficulty,
      posBlocksRecent: status.posBlocksRecent,
      powBlocksRecent: status.powBlocksRecent,
      activeMnCount,
      protocolVersion: PROTOCOL_VERSION_CURRENT,
      bip324PeersCount,
      proto71013PeersCount,
      rewardLedger: status.rewardLedger || null,
      pendingEpochTreasury: status.pendingEpochTreasury || 0,
      modelDSplitsCurrent: calculateModelDSplits(currentHeight, undefined, activeMnCount),
      modelDSplitsFull: calculateModelDSplits(Math.max(MODEL_D_ACTIVATION_HEIGHT, currentHeight), undefined, activeMnCount),
      blockSeries,
      txBreakdown,
      roadmap,
      peers,
      upgrades
    }

    cachedNetwork = payload
    cachedNetworkTime = now
    return payload
  } catch (err: any) {
    console.error('[API /network] Error:', err?.message || err)
    setResponseStatus(event, 500)
    return {
      success: false,
      code: 'NETWORK_ANALYTICS_FAILED',
      error: 'Failed to load network analytics'
    }
  }
})
