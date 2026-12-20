<script setup>
import { ref, computed } from 'vue'
import { useI18n } from '~/composables/useI18n'
import { calculateRewardFlushThreshold } from '~/utils/protocol'
import { formatDurationSeconds, formatNumber, shortenHash } from '~/utils/formatters'

const { locale, t } = useI18n()
const { data: valData, refresh } = await useFetch('/api/validators')
const { data: sharedMnData, refresh: refreshSharedMn } = await useFetch('/api/sharedmn')

async function refreshAll() {
  await Promise.all([refresh(), refreshSharedMn()])
}

const activeTab = ref('pool')
const tabKeys = ['pool', 'llmq', 'masternodes', 'sharedmn']

const copiedOfferId = ref('')
let copiedTimer = null
async function copyOfferId(id) {
  if (!id || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return
  try {
    await navigator.clipboard.writeText(id)
    copiedOfferId.value = id
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      if (copiedOfferId.value === id) copiedOfferId.value = ''
    }, 2000)
  } catch (_) {}
}

function onTabKeydown(e) {
  const idx = tabKeys.indexOf(activeTab.value)
  if (idx === -1) return
  let nextIdx = -1
  if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabKeys.length
  else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabKeys.length) % tabKeys.length
  else if (e.key === 'Home') nextIdx = 0
  else if (e.key === 'End') nextIdx = tabKeys.length - 1
  if (nextIdx !== -1) {
    e.preventDefault()
    activeTab.value = tabKeys[nextIdx]
    const btn = document.getElementById(`val-tab-${tabKeys[nextIdx]}`)
    btn?.focus()
  }
}

const trackFilter = ref('all')
const sortKey = ref('vrfTickets')
const sortDir = ref('descending')
const sortAnnouncement = ref('')

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function toggleSort(col, label) {
  if (sortKey.value === col) {
    sortDir.value = sortDir.value === 'ascending' ? 'descending' : 'ascending'
  } else {
    sortKey.value = col
    sortDir.value = 'ascending'
  }
  sortAnnouncement.value = `${t('sortStatusTemplate')} ${label}, ${sortDir.value}, ${sortedValidators.value.length} rows`
}

const sortedValidators = computed(() => {
  const all = valData.value?.validators || []
  const filtered = trackFilter.value === 'all' ? [...all] : all.filter((v) => v.track === trackFilter.value)
  const factor = sortDir.value === 'ascending' ? 1 : -1

  return filtered.sort((a, b) => {
    if (sortKey.value === 'address' || sortKey.value === 'track') {
      return factor * collator.compare(String(a[sortKey.value] || ''), String(b[sortKey.value] || ''))
    }
    return factor * (Number(a[sortKey.value] ?? 0) - Number(b[sortKey.value] ?? 0))
  })
})

function trackBadgeClass(track) {
  switch (track) {
    case 'masternode':
      return 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30'
    case 'coin_lock':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
    case 'pow_lock':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30'
    case 'zerocoin_pow':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
    default:
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30'
  }
}

function trackLabel(track) {
  switch (track) {
    case 'masternode':
      return `🛡️ ${t('trackMasternode')} (4,200)`
    case 'coin_lock':
      return `🔒 ${t('trackCoinLock')}`
    case 'pow_lock':
      return `⚡ ${t('trackPowLock')}`
    case 'zerocoin_pow':
      return `🌱 ${t('trackZeroCoin')}`
    default:
      return t('trackBootstrap')
  }
}
</script>

<template>
  <div class="space-y-6">
    <AppBreadcrumbs :items="[{ label: t('navDashboard'), to: '/' }, { label: t('navValidators'), to: '/validators' }]" />

    <!-- Title Banner -->
    <div class="glass-card rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div class="space-y-1">
        <h1 class="text-2xl font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
          <UIcon name="i-heroicons-shield-check" class="w-6 h-6 text-purple-500" aria-hidden="true" />
          {{ t('validatorsTitle') }}
        </h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          {{ t('validatorsDesc') }}
        </p>
      </div>
      <button
        type="button"
        @click="refreshAll()"
        class="self-start lg:self-center h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
      >
        <UIcon name="i-heroicons-arrow-path" class="w-4 h-4" aria-hidden="true" />
        <span>#{{ formatNumber(valData?.height || 0, 0) }}</span>
      </button>
    </div>

    <!-- Active Consensus Phase Notice (Bootstrap < #200 only) -->
    <div
      v-if="valData?.quotas && !valData.quotas.isModelD"
      class="glass-card rounded-xl px-4 py-3 border-l-4 border-l-brand-blue flex items-start gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200"
    >
      <UIcon name="i-heroicons-information-circle" class="w-5 h-5 text-brand-blue shrink-0 mt-0.5" aria-hidden="true" />
      <span>
        {{ t('validatorsPhaseBootstrap') }}
      </span>
    </div>

    <!-- KTIP-0016 3-Tier Role Separation Cards (10-Seat Committee: 5 Coin-Lock + 5 Free Entry @ #200+) -->
    <div v-if="valData?.quotas" class="grid grid-cols-1 md:grid-cols-3 gap-5">
      <div class="glass-card rounded-xl p-5 space-y-3 border-t-4 border-t-purple-500">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold uppercase tracking-wider text-purple-600 dark:text-purple-300">
            Masternode Role • KTDIP3
          </span>
          <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
            Coord + 2/3 BFT LLMQ
          </span>
        </div>
        <div class="text-2xl font-extrabold text-slate-800 dark:text-white">
          {{ valData.summary?.masternode || 0 }} <span class="text-sm font-medium text-slate-500">Active (4,200 KRISTA)</span>
        </div>
        <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            class="h-full bg-purple-500 rounded-full"
            :style="{ width: (valData.summary?.masternode || 0) > 0 ? '100%' : '0%' }"
          ></div>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          Model D {{ valData.quotas.isModelD ? 'Net Pool' : '(#200+)' }}: <strong>{{ valData.quotas.masternode.rewardShareNetPct }}%</strong> ({{ valData.quotas.masternode.llmqPoolNetPct }}% LLMQ{{ valData.quotas.llmqRampActive ? ` [M/${valData.quotas.llmqRampTargetMns} ramp]` : '' }} + 10% Passive + 3% PoS Coord) • Excluded from 10-seat miner committee
        </p>
      </div>

      <div class="glass-card rounded-xl p-5 space-y-3 border-t-4 border-t-amber-500">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
            Tier 1 • Coin-Lock Committee
          </span>
          <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
            {{ valData.quotas.coinLock.used }} / {{ valData.quotas.coinLock.max }} seats
          </span>
        </div>
        <div class="text-2xl font-extrabold text-slate-800 dark:text-white">
          {{ valData.summary?.coin_lock || 0 }} <span class="text-sm font-medium text-slate-500">Registered (250 KRISTA)</span>
        </div>
        <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            class="h-full bg-amber-500 rounded-full"
            :style="{ width: `${Math.min(100, (valData.quotas.coinLock.used / Math.max(1, valData.quotas.coinLock.max)) * 100)}%` }"
          ></div>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          Model D {{ valData.quotas.isModelD ? 'Net Pool' : '(#200+)' }}: <strong>{{ valData.quotas.coinLock.rewardShareNetPct }}%</strong> (Equal {{ valData.quotas.coinLock.perSeatNetPct }}% / seat; 5/10)
          <span v-if="valData.miningInfo?.tracks?.coin_lock" class="block mt-1 font-mono text-[11px] text-amber-700 dark:text-amber-300">
            ~{{ valData.miningInfo.tracks.coin_lock.est_selection_pct }}% / blk • ~{{ formatNumber(valData.miningInfo.tracks.coin_lock.est_daily_krista, 2) }} KRISTA/day
          </span>
        </p>
      </div>

      <div class="glass-card rounded-xl p-5 space-y-3 border-t-4 border-t-emerald-500">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
            Tier 2 • Free Entry (0 KRISTA)
          </span>
          <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">
            {{ valData.quotas.openPow.used }} / {{ valData.quotas.openPow.max }} seats
          </span>
        </div>
        <div class="text-2xl font-extrabold text-slate-800 dark:text-white">
          {{ valData.summary?.zerocoin_pow || 0 }} <span class="text-sm font-medium text-slate-500">Active (Adaptive {{ valData.miningInfo?.adaptive_pow?.zerocoin?.bits ?? 15 }}-bit PoW)</span>
        </div>
        <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            class="h-full bg-emerald-500 rounded-full"
            :style="{ width: `${Math.min(100, (valData.quotas.openPow.used / Math.max(1, valData.quotas.openPow.max)) * 100)}%` }"
          ></div>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          Model D {{ valData.quotas.isModelD ? 'Net Pool' : '(#200+)' }}: <strong>{{ valData.quotas.openPow.rewardShareNetPct }}%</strong> ({{ valData.quotas.openPow.perSeatNetPct }}% / seat; thr {{ valData.quotas.threshold }}→{{ valData.quotas.minRelaxedThreshold ?? 3 }})
          <span v-if="valData.miningInfo?.tracks?.zerocoin_pow" class="block mt-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
            ~{{ valData.miningInfo.tracks.zerocoin_pow.est_selection_pct }}% / blk • ~{{ formatNumber(valData.miningInfo.tracks.zerocoin_pow.est_daily_krista, 2) }} KRISTA/day
          </span>
        </p>
      </div>
    </div>

    <!-- ADAM_MN_COORD_V6 Coordinator, Adaptive PoW & KTIP-0015 Live Telemetry -->
    <div v-if="valData?.coordinatorVrf" class="glass-card rounded-2xl p-6 space-y-4">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-bold text-slate-800 dark:text-white flex flex-wrap items-center gap-2">
            <span>{{ t('coordVrfTitle') }}</span>
            <span class="px-2 py-0.5 rounded bg-brand-blue/15 text-brand-blue text-[11px] font-bold">
              {{ valData.coordinatorVrf.vrfVersion }} ({{ valData.coordinatorVrf.mode === 'mn_uniform' ? 'Uniform Active MN' : 'Cold-Start Fallback' }})
            </span>
            <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
              {{ valData.coordinatorVrf.vrfKeyMaturityBlocks }}-Blk Maturity
            </span>
          </h2>
          <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            {{ t('coordVrfDesc') }}
          </p>
        </div>
        <span class="text-xs font-mono px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-white/10 font-semibold">
          {{ valData.coordinatorVrf.activeMnCount > 0 ? `Coordinator Pool: ${formatNumber(valData.coordinatorVrf.totalPoolWeight, 0)} MNs` : `Fallback Pool: ${formatNumber(valData.coordinatorVrf.totalPoolWeight, 0)} Coin-Lock` }}
        </span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div class="p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/20 flex justify-between items-center gap-2">
          <div>
            <div class="font-bold text-purple-700 dark:text-purple-300">PoBLS Coordinator (MN Uniform)</div>
            <div class="text-slate-600 dark:text-slate-300 mt-0.5">{{ valData.coordinatorVrf.perMnSeatPct }}% / Active MN • {{ valData.coordinatorVrf.fallbackTimeoutSecs }}s fallback</div>
          </div>
          <div class="text-lg font-extrabold text-purple-700 dark:text-purple-300">{{ valData.coordinatorVrf.mnSharePct }}%</div>
        </div>
        <div class="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex justify-between items-center gap-2">
          <div>
            <div class="font-bold text-emerald-700 dark:text-emerald-300">Adaptive Zero-Coin PoW</div>
            <div class="text-slate-600 dark:text-slate-300 mt-0.5">
              Base {{ valData.miningInfo?.adaptive_pow?.zerocoin?.base_bits ?? 15 }} + {{ valData.miningInfo?.adaptive_pow?.zerocoin?.extra_bits ?? 0 }} extra • Pool {{ valData.miningInfo?.adaptive_pow?.zerocoin?.active_pool ?? (valData.summary?.zerocoin_pow || 0) }}/{{ valData.miningInfo?.adaptive_pow?.zerocoin?.pool_cap ?? 150 }}
            </div>
          </div>
          <div class="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">{{ valData.miningInfo?.adaptive_pow?.zerocoin?.bits ?? 15 }}-bit</div>
        </div>
        <div class="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/20 flex justify-between items-center gap-2">
          <div>
            <div class="font-bold text-sky-700 dark:text-sky-300">KTIP-0015 &amp; Quorum Policy</div>
            <div class="text-slate-600 dark:text-slate-300 mt-0.5">240-blk Treasury • Lag-1 KTLQ • 2/3 BFT LLMQ</div>
          </div>
          <div class="text-base font-extrabold text-sky-700 dark:text-sky-300 font-mono">
            {{ formatNumber(calculateRewardFlushThreshold(valData?.height || 200), 2) }} KRISTA
          </div>
        </div>
      </div>
    </div>

    <!-- Accessible Tabs: Validator Pool | LLMQ Quorum | Masternodes -->
    <div class="space-y-4">
      <div role="tablist" aria-label="Validator sections" class="explorer-tablist" @keydown="onTabKeydown">
        <button
          id="val-tab-pool"
          role="tab"
          type="button"
          :aria-selected="activeTab === 'pool' ? 'true' : 'false'"
          :tabindex="activeTab === 'pool' ? 0 : -1"
          @click="activeTab = 'pool'"
        >
          {{ t('tabValidatorPool') }} ({{ valData?.summary?.total || 0 }})
        </button>
        <button
          id="val-tab-llmq"
          role="tab"
          type="button"
          :aria-selected="activeTab === 'llmq' ? 'true' : 'false'"
          :tabindex="activeTab === 'llmq' ? 0 : -1"
          @click="activeTab = 'llmq'"
        >
          {{ t('tabLlmqQuorum') }} ({{ valData?.quorum?.members?.length || 0 }})
        </button>
        <button
          id="val-tab-masternodes"
          role="tab"
          type="button"
          :aria-selected="activeTab === 'masternodes' ? 'true' : 'false'"
          :tabindex="activeTab === 'masternodes' ? 0 : -1"
          @click="activeTab = 'masternodes'"
        >
          {{ t('tabMasternodes') }} ({{ valData?.masternodes?.length || 0 }})
        </button>
        <button
          id="val-tab-sharedmn"
          role="tab"
          type="button"
          :aria-selected="activeTab === 'sharedmn' ? 'true' : 'false'"
          :tabindex="activeTab === 'sharedmn' ? 0 : -1"
          @click="activeTab = 'sharedmn'"
        >
          {{ t('tabSharedMn') }} ({{ sharedMnData?.summary?.offerCount || 0 }})
        </button>
      </div>

      <!-- TAB 1: ADAM Validator Pool -->
      <div role="tabpanel" aria-labelledby="val-tab-pool" :hidden="activeTab !== 'pool' ? true : undefined">
        <div class="glass-card rounded-2xl overflow-hidden space-y-3 p-4 sm:p-6 data-panel-contain">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 id="validator-pool-caption" class="text-base font-bold text-slate-800 dark:text-white">
              {{ t('tabValidatorPool') }}
            </h3>
            <div class="flex flex-wrap gap-1.5 text-xs">
              <button
                v-for="tf in [
                  { key: 'all', label: t('allFilter') },
                  { key: 'masternode', label: t('trackMasternode') },
                  { key: 'coin_lock', label: t('trackCoinLock') },
                  { key: 'zerocoin_pow', label: t('trackZeroCoin') },
                  { key: 'bootstrap', label: t('trackBootstrap') }
                ]"
                :key="tf.key"
                type="button"
                @click="trackFilter = tf.key"
                class="px-2.5 py-1 rounded-lg font-semibold border transition-colors cursor-pointer"
                :class="trackFilter === tf.key ? 'bg-brand-blue text-white border-brand-blue' : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'"
              >
                {{ tf.label }}
              </button>
            </div>
          </div>

          <div role="status" class="sr-status">{{ sortAnnouncement }}</div>

          <div tabindex="0" role="region" aria-labelledby="validator-pool-caption" class="table-wrapper">
            <table class="text-left text-sm">
              <thead class="bg-slate-100 dark:bg-slate-900/95 text-slate-700 dark:text-gray-300 font-semibold uppercase text-xs">
                <tr>
                  <th scope="col" :aria-sort="sortKey === 'index' ? sortDir : undefined">
                    <button type="button" class="sort-btn" @click="toggleSort('index', '#')">
                      <span>#</span>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" class="sort-icon w-3.5 h-3.5 shrink-0">
                        <path d="M8 11.5L3.5 6.5h9L8 11.5z" />
                      </svg>
                    </button>
                  </th>
                  <th scope="col" :aria-sort="sortKey === 'address' ? sortDir : undefined">
                    <button type="button" class="sort-btn" @click="toggleSort('address', t('holderAddress'))">
                      <span>{{ t('holderAddress') }}</span>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" class="sort-icon w-3.5 h-3.5 shrink-0">
                        <path d="M8 11.5L3.5 6.5h9L8 11.5z" />
                      </svg>
                    </button>
                  </th>
                  <th scope="col" :aria-sort="sortKey === 'track' ? sortDir : undefined">
                    <button type="button" class="sort-btn" @click="toggleSort('track', t('type'))">
                      <span>{{ t('type') }}</span>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" class="sort-icon w-3.5 h-3.5 shrink-0">
                        <path d="M8 11.5L3.5 6.5h9L8 11.5z" />
                      </svg>
                    </button>
                  </th>
                  <th scope="col" class="p-3.5">PubKey</th>
                  <th scope="col" :aria-sort="sortKey === 'vrfTickets' ? sortDir : undefined">
                    <button type="button" class="sort-btn" @click="toggleSort('vrfTickets', t('vrfTickets'))">
                      <span>{{ t('vrfTickets') }}</span>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" class="sort-icon w-3.5 h-3.5 shrink-0">
                        <path d="M8 11.5L3.5 6.5h9L8 11.5z" />
                      </svg>
                    </button>
                  </th>
                  <th scope="col" :aria-sort="sortKey === 'vrfSeatPct' ? sortDir : undefined">
                    <button type="button" class="sort-btn" @click="toggleSort('vrfSeatPct', t('vrfSeatProb'))">
                      <span>{{ t('vrfSeatProb') }}</span>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" class="sort-icon w-3.5 h-3.5 shrink-0">
                        <path d="M8 11.5L3.5 6.5h9L8 11.5z" />
                      </svg>
                    </button>
                  </th>
                  <th scope="col" :aria-sort="sortKey === 'unlock_height' ? sortDir : undefined">
                    <button type="button" class="sort-btn justify-end" @click="toggleSort('unlock_height', t('unlockCountdown'))">
                      <span>{{ t('unlockCountdown') }}</span>
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" class="sort-icon w-3.5 h-3.5 shrink-0">
                        <path d="M8 11.5L3.5 6.5h9L8 11.5z" />
                      </svg>
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/60 dark:divide-white/5">
                <tr v-for="v in sortedValidators" :key="`${v.index}-${v.pubkey}`" class="hover:bg-slate-100/50 dark:hover:bg-white/5">
                  <td class="p-3.5 font-mono text-xs text-slate-500">{{ v.index + 1 }}</td>
                  <td class="p-3.5 font-mono text-xs sm:text-sm whitespace-nowrap">
                    <NuxtLink :to="`/address/${v.address}`" class="text-brand-salmon font-semibold hover:underline">
                      {{ v.address }}
                    </NuxtLink>
                  </td>
                  <td class="p-3.5 whitespace-nowrap">
                    <span class="px-2 py-0.5 rounded border text-[11px] font-semibold" :class="trackBadgeClass(v.track)">
                      {{ trackLabel(v.track) }}
                    </span>
                  </td>
                  <td class="p-3.5 font-mono text-xs text-slate-500 whitespace-nowrap" :title="v.pubkey">
                    {{ shortenHash(v.pubkey, 8) }}
                  </td>
                  <td class="p-3.5 font-mono font-bold text-slate-800 dark:text-white whitespace-nowrap">
                    {{ v.vrfTickets }}
                  </td>
                  <td class="p-3.5 font-mono text-xs font-semibold text-brand-blue whitespace-nowrap">
                    {{ v.vrfSeatPct }}%
                  </td>
                  <td class="p-3.5 text-right text-xs whitespace-nowrap">
                    <div v-if="v.unlock_height > 0">
                      <span class="font-mono font-semibold text-slate-800 dark:text-slate-200">#{{ v.unlock_height }}</span>
                      <span v-if="v.blocksRemaining > 0" class="ml-1 text-slate-500">
                        ({{ formatDurationSeconds(v.blocksRemaining * 30, locale) }})
                      </span>
                    </div>
                    <span v-else class="text-slate-400">{{ t('permanentBootstrap') }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB 2: LLMQ Active Quorum -->
      <div role="tabpanel" aria-labelledby="val-tab-llmq" :hidden="activeTab !== 'llmq' ? true : undefined">
        <div class="glass-card rounded-2xl p-6 space-y-5">
          <div v-if="valData?.quorum" class="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div class="p-3.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
              <div class="text-slate-500">BFT Threshold</div>
              <div class="text-base font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {{ valData.quorum.threshold }} / {{ valData.quorum.members?.length || 5 }} BLS
              </div>
            </div>
            <div class="p-3.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
              <div class="text-slate-500">DKG Anchor Height</div>
              <div class="text-base font-extrabold text-slate-800 dark:text-white mt-0.5">#{{ valData.quorum.dkgHeight }}</div>
            </div>
            <div class="p-3.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 md:col-span-2">
              <div class="text-slate-500">Quorum Hash</div>
              <div class="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 truncate mt-1" :title="valData.quorum.quorumHash">
                {{ valData.quorum.quorumHash }}
              </div>
            </div>
          </div>

          <div tabindex="0" role="region" aria-label="LLMQ Quorum Members" class="table-wrapper">
            <table class="text-left text-sm">
              <thead class="bg-slate-100 dark:bg-slate-900/95 text-slate-700 dark:text-gray-300 font-semibold uppercase text-xs">
                <tr>
                  <th scope="col" class="p-3.5">{{ t('rank') }}</th>
                  <th scope="col" class="p-3.5">{{ t('holderAddress') }}</th>
                  <th scope="col" class="p-3.5">PubKey</th>
                  <th scope="col" class="p-3.5">Collateral OutPoint</th>
                  <th scope="col" class="p-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/60 dark:divide-white/5">
                <tr v-for="m in valData?.quorum?.members || []" :key="`${m.rank}-${m.pubkey}`">
                  <td class="p-3.5 font-mono font-bold">#{{ m.rank }}</td>
                  <td class="p-3.5 font-mono text-xs sm:text-sm">
                    <NuxtLink :to="`/address/${m.addr}`" class="text-brand-salmon font-semibold hover:underline">{{ m.addr }}</NuxtLink>
                  </td>
                  <td class="p-3.5 font-mono text-xs text-slate-500">{{ shortenHash(m.pubkey, 10) }}</td>
                  <td class="p-3.5 font-mono text-xs text-slate-500">{{ shortenHash(m.txhash, 8) }}:{{ m.outidx }}</td>
                  <td class="p-3.5 text-right">
                    <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                      {{ m.status }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB 3: Masternode Registry -->
      <div role="tabpanel" aria-labelledby="val-tab-masternodes" :hidden="activeTab !== 'masternodes' ? true : undefined">
        <div class="glass-card rounded-2xl p-6 space-y-4">
          <div v-if="valData?.masternodeStats" class="flex flex-wrap items-center gap-3 text-xs">
            <span class="px-2.5 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 font-semibold">
              Total: {{ valData.masternodeStats.total }}
            </span>
            <span class="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
              Enabled: {{ valData.masternodeStats.enabled }}
            </span>
            <span class="px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold">
              KTDIP3: {{ valData.masternodeStats.dip3 }}
            </span>
            <span
              v-if="valData.masternodeStats.poseBanned > 0"
              class="px-2.5 py-1 rounded-lg bg-red-500/10 text-red-700 dark:text-red-300 font-semibold"
            >
              PoSe Banned: {{ valData.masternodeStats.poseBanned }}
            </span>
          </div>

          <div v-if="valData?.masternodes?.length" tabindex="0" role="region" aria-label="Masternode Registry" class="table-wrapper">
            <table class="text-left text-sm">
              <thead class="bg-slate-100 dark:bg-slate-900/95 text-slate-700 dark:text-gray-300 font-semibold uppercase text-xs">
                <tr>
                  <th scope="col" class="p-3.5">{{ t('rank') }}</th>
                  <th scope="col" class="p-3.5">{{ t('ownerAddressLabel') }} / {{ t('payoutAddressLabel') }}</th>
                  <th scope="col" class="p-3.5">ProTx / Collateral</th>
                  <th scope="col" class="p-3.5">{{ t('operatorPubKeyLabel') }}</th>
                  <th scope="col" class="p-3.5">Reg / {{ t('posePenaltyLabel') }}</th>
                  <th scope="col" class="p-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/60 dark:divide-white/5">
                <tr v-for="mn in valData.masternodes" :key="`${mn.proTxHash || mn.txhash}-${mn.outidx}`">
                  <td class="p-3.5 font-mono">#{{ mn.rank }}</td>
                  <td class="p-3.5 font-mono text-xs sm:text-sm space-y-0.5">
                    <div>
                      <NuxtLink :to="`/address/${mn.ownerAddress || mn.addr}`" class="text-brand-salmon font-semibold hover:underline">
                        {{ mn.ownerAddress || mn.addr }}
                      </NuxtLink>
                    </div>
                    <div v-if="mn.payoutAddress && mn.payoutAddress !== (mn.ownerAddress || mn.addr)" class="text-[11px] text-slate-500">
                      → Pay:
                      <NuxtLink :to="`/address/${mn.payoutAddress}`" class="text-brand-blue hover:underline">
                        {{ shortenHash(mn.payoutAddress, 8) }}
                      </NuxtLink>
                    </div>
                  </td>
                  <td class="p-3.5 font-mono text-xs space-y-0.5">
                    <div v-if="mn.proTxHash">
                      <NuxtLink :to="`/tx/${mn.proTxHash}`" class="text-cyan-600 dark:text-cyan-300 hover:underline font-semibold">
                        ProTx: {{ shortenHash(mn.proTxHash, 8) }}
                      </NuxtLink>
                    </div>
                    <div v-if="mn.txhash">
                      <NuxtLink :to="`/tx/${mn.txhash}`" class="text-brand-blue hover:underline">
                        Col: {{ shortenHash(mn.txhash, 6) }}:{{ mn.outidx }}
                      </NuxtLink>
                    </div>
                  </td>
                  <td class="p-3.5 font-mono text-xs space-y-0.5">
                    <div class="text-slate-600 dark:text-slate-300" :title="mn.operatorPubKey || mn.pubkey">
                      {{ shortenHash(mn.operatorPubKey || mn.pubkey, 8) }}
                    </div>
                    <div v-if="mn.serviceMasked" class="text-[11px] text-slate-400">
                      {{ mn.serviceMasked }}
                    </div>
                  </td>
                  <td class="p-3.5 font-mono text-xs whitespace-nowrap">
                    <div>#{{ mn.registeredHeight || 0 }}</div>
                    <div class="text-[11px]" :class="(mn.posePenalty || 0) > 0 ? 'text-amber-600 dark:text-amber-300 font-semibold' : 'text-slate-400'">
                      PoSe {{ mn.posePenalty ?? 0 }}/100
                    </div>
                  </td>
                  <td class="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                    <span
                      v-if="mn.dip3"
                      class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-semibold"
                    >
                      KTDIP3
                    </span>
                    <span
                      class="px-2 py-0.5 rounded text-xs font-semibold"
                      :class="mn.status === 'POSE_BANNED' ? 'bg-red-500/15 text-red-700 dark:text-red-300' : 'bg-purple-500/15 text-purple-700 dark:text-purple-300'"
                    >
                      {{ mn.status }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="py-10 text-center text-slate-500 dark:text-slate-400 text-sm">
            {{ t('noMasternodes') }}
          </div>
        </div>
      </div>

      <!-- TAB 4: KTIP-0013 Shared MN Marketplace -->
      <div role="tabpanel" aria-labelledby="val-tab-sharedmn" :hidden="activeTab !== 'sharedmn' ? true : undefined">
        <div class="glass-card rounded-2xl p-6 space-y-5">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div class="space-y-1">
              <h3 class="text-base font-bold text-slate-800 dark:text-white">{{ t('sharedMnTitle') }}</h3>
              <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{{ t('sharedMnDesc') }}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs shrink-0">
              <span class="px-2.5 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 font-semibold">
                {{ t('sharedMnActiveOffers') }}: {{ sharedMnData?.summary?.offerCount || 0 }}
              </span>
              <span class="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
                {{ t('sharedMnOpenSlots') }}: {{ sharedMnData?.summary?.totalOpenSlots || 0 }}
              </span>
              <span class="px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold">
                {{ t('sharedMnJoinRequests') }}: {{ sharedMnData?.summary?.joinRequestCount || 0 }}
              </span>
              <span class="px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-white/5 text-slate-600 dark:text-slate-300 font-mono font-semibold">
                KTIP-0013 • Proto 71013
              </span>
            </div>
          </div>

          <div
            v-if="sharedMnData?.available === false"
            class="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs sm:text-sm text-amber-800 dark:text-amber-200"
          >
            {{ t('sharedMnUnavailable') }}
          </div>

          <div v-else-if="sharedMnData?.offers?.length" class="space-y-4">
            <div
              v-for="offer in sharedMnData.offers"
              :key="offer.offerId"
              class="rounded-xl p-4 sm:p-5 bg-slate-100/70 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-4"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2 min-w-0">
                  <code class="font-mono text-xs sm:text-sm font-bold text-slate-800 dark:text-white" :title="offer.offerId">
                    {{ shortenHash(offer.offerId, 10) }}
                  </code>
                  <button
                    type="button"
                    @click="copyOfferId(offer.offerId)"
                    class="px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 dark:bg-white/10 dark:hover:bg-white/15 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {{ copiedOfferId === offer.offerId ? t('copied') : t('sharedMnCopyOfferId') }}
                  </button>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 capitalize">
                    {{ offer.mode }}
                  </span>
                  <span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 uppercase">
                    {{ offer.source }}
                  </span>
                </div>
              </div>

              <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
                <div class="p-2.5 rounded-lg bg-white/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/5">
                  <div class="text-slate-500">Collateral</div>
                  <div class="font-mono font-bold text-slate-800 dark:text-white mt-0.5">
                    {{ formatNumber(offer.collateralAmount, 2) }} KRISTA
                  </div>
                </div>
                <div class="p-2.5 rounded-lg bg-white/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/5">
                  <div class="text-slate-500">{{ t('sharedMnOpenSlots') }}</div>
                  <div class="font-mono font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                    {{ offer.openSlots }} / {{ offer.totalSlots }}
                  </div>
                </div>
                <div class="p-2.5 rounded-lg bg-white/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/5">
                  <div class="text-slate-500">{{ t('sharedMnCsvLock') }}</div>
                  <div class="font-mono font-bold text-slate-800 dark:text-white mt-0.5">
                    ~{{ formatNumber(offer.csvLockDays, 1) }}d
                  </div>
                </div>
                <div class="p-2.5 rounded-lg bg-white/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/5">
                  <div class="text-slate-500">{{ t('sharedMnAdminThreshold') }}</div>
                  <div class="font-mono font-bold text-slate-800 dark:text-white mt-0.5">
                    {{ offer.adminM }} / {{ offer.totalSlots }}
                  </div>
                </div>
                <div class="p-2.5 rounded-lg bg-white/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/5">
                  <div class="text-slate-500">{{ t('sharedMnExpiresIn') }}</div>
                  <div class="font-mono font-bold text-amber-700 dark:text-amber-300 mt-0.5">
                    {{ formatDurationSeconds(offer.expiresInSecs, locale) }}
                  </div>
                </div>
                <div class="p-2.5 rounded-lg bg-white/70 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/5">
                  <div class="text-slate-500">{{ t('sharedMnProofOfFunds') }}</div>
                  <div class="font-mono mt-0.5 truncate">
                    <NuxtLink
                      v-if="offer.fundsTxid"
                      :to="`/tx/${offer.fundsTxid}`"
                      class="text-brand-blue font-semibold hover:underline"
                      :title="`${offer.fundsTxid}:${offer.fundsVout}`"
                    >
                      {{ shortenHash(offer.fundsTxid, 6) }}:{{ offer.fundsVout }}
                    </NuxtLink>
                    <span v-else class="text-slate-400">—</span>
                  </div>
                  <div v-if="offer.fundsAmount > 0" class="text-[11px] font-mono text-slate-500">
                    {{ formatNumber(offer.fundsAmount, 2) }} KRISTA
                  </div>
                </div>
              </div>

              <div v-if="offer.contact" class="text-xs text-slate-600 dark:text-slate-300">
                <span class="font-semibold text-slate-700 dark:text-slate-200">{{ t('sharedMnContact') }}:</span>
                <span class="ml-1.5 font-mono">{{ offer.contact }}</span>
              </div>

              <div v-if="offer.slots?.length" class="space-y-1.5">
                <div class="text-xs font-semibold text-slate-600 dark:text-slate-300">{{ t('sharedMnSlotsLabel') }}</div>
                <div class="flex flex-wrap gap-2 text-xs">
                  <span
                    v-for="s in offer.slots"
                    :key="`${offer.offerId}-slot-${s.slot}`"
                    class="px-2.5 py-1 rounded-lg border font-mono"
                    :class="s.role === 'coordinator'
                      ? 'bg-purple-500/10 border-purple-500/30 text-purple-700 dark:text-purple-300'
                      : 'bg-slate-200/60 dark:bg-white/5 border-slate-300/60 dark:border-white/10 text-slate-700 dark:text-slate-200'"
                  >
                    #{{ s.slot }} {{ s.role }} • {{ s.sharePct }} ({{ formatNumber(s.amount, 2) }} KRISTA)
                  </span>
                </div>
              </div>

              <div class="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2">
                <div class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {{ t('sharedMnJoinRequests') }} ({{ offer.joinRequests?.length || 0 }})
                </div>
                <div v-if="offer.joinRequests?.length" tabindex="0" role="region" :aria-label="`${t('sharedMnJoinRequests')} ${shortenHash(offer.offerId, 6)}`" class="table-wrapper">
                  <table class="text-left text-xs">
                    <thead class="bg-slate-200/60 dark:bg-slate-900/80 text-slate-700 dark:text-gray-300 font-semibold uppercase">
                      <tr>
                        <th scope="col" class="p-2.5">Slot</th>
                        <th scope="col" class="p-2.5">{{ t('payoutAddressLabel') }}</th>
                        <th scope="col" class="p-2.5">{{ t('sharedMnProofOfFunds') }}</th>
                        <th scope="col" class="p-2.5">{{ t('sharedMnContact') }}</th>
                        <th scope="col" class="p-2.5 text-right">{{ t('sharedMnExpiresIn') }}</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-200/60 dark:divide-white/5">
                      <tr v-for="jr in offer.joinRequests" :key="jr.joinId">
                        <td class="p-2.5 font-mono font-bold">#{{ jr.slotIndex }}</td>
                        <td class="p-2.5 font-mono">
                          <NuxtLink
                            v-if="jr.payoutAddress"
                            :to="`/address/${jr.payoutAddress}`"
                            class="text-brand-salmon font-semibold hover:underline"
                          >
                            {{ shortenHash(jr.payoutAddress, 8) }}
                          </NuxtLink>
                          <span v-else class="text-slate-400">—</span>
                        </td>
                        <td class="p-2.5 font-mono whitespace-nowrap">
                          <NuxtLink
                            v-if="jr.fundsTxid"
                            :to="`/tx/${jr.fundsTxid}`"
                            class="text-brand-blue hover:underline"
                          >
                            {{ shortenHash(jr.fundsTxid, 6) }}:{{ jr.fundsVout }}
                          </NuxtLink>
                          <span v-if="jr.fundsAmount > 0" class="ml-1 text-slate-500">
                            ({{ formatNumber(jr.fundsAmount, 2) }} KRISTA)
                          </span>
                        </td>
                        <td class="p-2.5 font-mono text-slate-600 dark:text-slate-300">{{ jr.contact || '—' }}</td>
                        <td class="p-2.5 text-right font-mono text-amber-700 dark:text-amber-300">
                          {{ formatDurationSeconds(jr.expiresInSecs, locale) }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p v-else class="text-xs text-slate-500 dark:text-slate-400">
                  {{ t('sharedMnNoJoinRequests') }}
                </p>
              </div>
            </div>
          </div>

          <div v-else class="py-10 px-4 text-center rounded-xl bg-slate-100/60 dark:bg-white/5 border border-dashed border-slate-300 dark:border-white/15 space-y-2">
            <p class="text-sm font-bold text-slate-700 dark:text-slate-200">{{ t('sharedMnEmptyTitle') }}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400 max-w-2xl mx-auto">{{ t('sharedMnEmptyDesc') }}</p>
            <p class="text-[11px] font-mono text-slate-400 pt-1">sharedmn listoffers • GET /api/sharedmn</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
