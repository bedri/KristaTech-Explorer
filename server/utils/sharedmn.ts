export interface SharedMnSlot {
  slot: number
  role: string
  shareBps: number
  sharePct: string
  amountSat: number
  amount: number
}

export interface SharedMnJoinRequest {
  joinId: string
  offerId: string
  slotIndex: number
  shareBps: number
  slotAmountSat: number
  slotAmount: number
  fundsTxid: string
  fundsVout: number
  fundsAmountSat: number
  fundsAmount: number
  fundsPubKey: string
  participantPubKey: string
  payoutAddress: string
  contact: string
  createdTime: number
  expiresAt: number
  expiresInSecs: number
  source: string
}

export interface SharedMnOffer {
  offerId: string
  version: number
  source: string
  coordinatorPubKey: string
  mode: string
  csvLock: number
  csvLockType: string
  csvLockDays: number
  adminM: number
  collateralAmountSat: number
  collateralAmount: number
  refundFeeSat: number
  totalSlots: number
  openSlots: number
  joinRequestCount: number
  slots: SharedMnSlot[]
  createdTime: number
  expiresAt: number
  expiresInSecs: number
  fundsTxid: string
  fundsVout: number
  fundsAmountSat: number
  fundsAmount: number
  contact: string
  firstSeen: number
  package?: string
  joinRequests?: SharedMnJoinRequest[]
}

export interface SharedMnSummary {
  offerCount: number
  totalSlots: number
  totalOpenSlots: number
  joinRequestCount: number
  totalCollateralKrista: number
}

export interface SharedMnOverview {
  summary: SharedMnSummary
  offers: SharedMnOffer[]
  joinRequests: SharedMnJoinRequest[]
}

export function sanitizeContact(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120)
}

function toFiniteNumber(val: unknown, fallback = 0): number {
  const n = Number(val)
  return Number.isFinite(n) ? n : fallback
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(val * factor) / factor
}

export function sanitizeSharedMnJoinRequest(raw: any): SharedMnJoinRequest | null {
  if (!raw || typeof raw !== 'object') return null
  const joinId = typeof raw.joinId === 'string' ? raw.joinId.trim() : ''
  const offerId = typeof raw.offerId === 'string' ? raw.offerId.trim() : ''
  if (!joinId || !offerId) return null

  return {
    joinId,
    offerId,
    slotIndex: Math.max(0, Math.floor(toFiniteNumber(raw.slotIndex, 0))),
    shareBps: Math.max(0, Math.floor(toFiniteNumber(raw.shareBps, 0))),
    slotAmountSat: Math.max(0, Math.floor(toFiniteNumber(raw.slotAmountSat, 0))),
    slotAmount: roundTo(toFiniteNumber(raw.slotAmount, 0), 8),
    fundsTxid: typeof raw.fundsTxid === 'string' ? raw.fundsTxid.trim() : '',
    fundsVout: Math.max(0, Math.floor(toFiniteNumber(raw.fundsVout, 0))),
    fundsAmountSat: Math.max(0, Math.floor(toFiniteNumber(raw.fundsAmountSat, 0))),
    fundsAmount: roundTo(toFiniteNumber(raw.fundsAmount, 0), 8),
    fundsPubKey: typeof raw.fundsPubKey === 'string' ? raw.fundsPubKey.trim() : '',
    participantPubKey: typeof raw.participantPubKey === 'string' ? raw.participantPubKey.trim() : '',
    payoutAddress: typeof raw.payoutAddress === 'string' ? raw.payoutAddress.trim() : '',
    contact: sanitizeContact(raw.contact),
    createdTime: Math.max(0, Math.floor(toFiniteNumber(raw.createdTime, 0))),
    expiresAt: Math.max(0, Math.floor(toFiniteNumber(raw.expiresAt, 0))),
    expiresInSecs: Math.max(0, Math.floor(toFiniteNumber(raw.expiresInSecs, 0))),
    source: typeof raw.source === 'string' ? raw.source.trim() : 'p2p'
  }
}

export function sanitizeSharedMnOffer(raw: any): SharedMnOffer | null {
  if (!raw || typeof raw !== 'object') return null
  const offerId = typeof raw.offerId === 'string' ? raw.offerId.trim() : ''
  if (!offerId) return null

  const slots: SharedMnSlot[] = Array.isArray(raw.slots)
    ? raw.slots.map((s: any, idx: number) => ({
        slot: Math.max(0, Math.floor(toFiniteNumber(s?.slot, idx))),
        role: typeof s?.role === 'string' && s.role.trim() ? s.role.trim() : idx === 0 ? 'coordinator' : 'co-owner',
        shareBps: Math.max(0, Math.floor(toFiniteNumber(s?.shareBps, 0))),
        sharePct:
          typeof s?.sharePct === 'string' && s.sharePct.trim()
            ? s.sharePct.trim()
            : `${(toFiniteNumber(s?.shareBps, 0) / 100).toFixed(2)}%`,
        amountSat: Math.max(0, Math.floor(toFiniteNumber(s?.amountSat, 0))),
        amount: roundTo(toFiniteNumber(s?.amount, 0), 8)
      }))
    : []

  const offer: SharedMnOffer = {
    offerId,
    version: Math.max(0, Math.floor(toFiniteNumber(raw.version, 1))),
    source: typeof raw.source === 'string' ? raw.source.trim() : 'p2p',
    coordinatorPubKey: typeof raw.coordinatorPubKey === 'string' ? raw.coordinatorPubKey.trim() : '',
    mode: typeof raw.mode === 'string' && raw.mode.trim() ? raw.mode.trim() : 'trustless',
    csvLock: Math.max(0, Math.floor(toFiniteNumber(raw.csvLock, 0))),
    csvLockType: typeof raw.csvLockType === 'string' && raw.csvLockType.trim() ? raw.csvLockType.trim() : 'blocks',
    csvLockDays: roundTo(Math.max(0, toFiniteNumber(raw.csvLockDays, 0)), 2),
    adminM: Math.max(0, Math.floor(toFiniteNumber(raw.adminM, 0))),
    collateralAmountSat: Math.max(0, Math.floor(toFiniteNumber(raw.collateralAmountSat, 0))),
    collateralAmount: roundTo(toFiniteNumber(raw.collateralAmount, 0), 8),
    refundFeeSat: Math.max(0, Math.floor(toFiniteNumber(raw.refundFeeSat, 0))),
    totalSlots: Math.max(0, Math.floor(toFiniteNumber(raw.totalSlots, slots.length))),
    openSlots: Math.max(0, Math.floor(toFiniteNumber(raw.openSlots, 0))),
    joinRequestCount: Math.max(0, Math.floor(toFiniteNumber(raw.joinRequestCount, 0))),
    slots,
    createdTime: Math.max(0, Math.floor(toFiniteNumber(raw.createdTime, 0))),
    expiresAt: Math.max(0, Math.floor(toFiniteNumber(raw.expiresAt, 0))),
    expiresInSecs: Math.max(0, Math.floor(toFiniteNumber(raw.expiresInSecs, 0))),
    fundsTxid: typeof raw.fundsTxid === 'string' ? raw.fundsTxid.trim() : '',
    fundsVout: Math.max(0, Math.floor(toFiniteNumber(raw.fundsVout, 0))),
    fundsAmountSat: Math.max(0, Math.floor(toFiniteNumber(raw.fundsAmountSat, 0))),
    fundsAmount: roundTo(toFiniteNumber(raw.fundsAmount, 0), 8),
    contact: sanitizeContact(raw.contact),
    firstSeen: Math.max(0, Math.floor(toFiniteNumber(raw.firstSeen, 0)))
  }

  if (typeof raw.package === 'string' && raw.package.trim()) {
    offer.package = raw.package.trim()
  }

  return offer
}

export function buildSharedMnOverview(
  rawOffers: unknown,
  rawJoinRequests: unknown,
  filterOfferId?: string
): SharedMnOverview {
  const filterNorm = (filterOfferId || '').trim().toLowerCase()

  const offersList: SharedMnOffer[] = Array.isArray(rawOffers)
    ? rawOffers
        .map((item) => sanitizeSharedMnOffer(item))
        .filter((item): item is SharedMnOffer => item !== null)
        .filter((item) => (!filterNorm ? true : item.offerId.toLowerCase() === filterNorm))
    : []

  const joinRequests: SharedMnJoinRequest[] = Array.isArray(rawJoinRequests)
    ? rawJoinRequests
        .map((item) => sanitizeSharedMnJoinRequest(item))
        .filter((item): item is SharedMnJoinRequest => item !== null)
        .filter((item) => (!filterNorm ? true : item.offerId.toLowerCase() === filterNorm))
    : []

  const grouped = new Map<string, SharedMnJoinRequest[]>()
  for (const jr of joinRequests) {
    const key = jr.offerId.toLowerCase()
    const list = grouped.get(key) || []
    list.push(jr)
    grouped.set(key, list)
  }

  const offers = offersList
    .map((offer) => {
      const matching = grouped.get(offer.offerId.toLowerCase()) || []
      return {
        ...offer,
        joinRequestCount: Math.max(offer.joinRequestCount, matching.length),
        joinRequests: matching
      }
    })
    .sort((a, b) => b.createdTime - a.createdTime || b.expiresInSecs - a.expiresInSecs)

  const summary: SharedMnSummary = {
    offerCount: offers.length,
    totalSlots: offers.reduce((acc, o) => acc + o.totalSlots, 0),
    totalOpenSlots: offers.reduce((acc, o) => acc + o.openSlots, 0),
    joinRequestCount: joinRequests.length,
    totalCollateralKrista: roundTo(
      offers.reduce((acc, o) => acc + o.collateralAmount, 0),
      8
    )
  }

  return {
    summary,
    offers,
    joinRequests
  }
}

export function isSharedMnRpcUnavailableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '')
  return (
    msg.includes('-32601') ||
    /method not found/i.test(msg) ||
    /unknown sharedmn command/i.test(msg)
  )
}
