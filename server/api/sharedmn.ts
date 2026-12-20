import { callRpc } from '../utils/rpc'
import { BoundedTtlCache, apiError, isValidTxid, setCacheControl } from '../utils/api'
import { buildSharedMnOverview, isSharedMnRpcUnavailableError } from '../utils/sharedmn'
import { PROTOCOL_VERSION_CURRENT } from '../../app/utils/protocol'

const SHAREDMN_CACHE_TTL_MS = 8_000
const sharedMnCache = new BoundedTtlCache<any>(SHAREDMN_CACHE_TTL_MS, 16)

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const rawOfferId = typeof query?.offerId === 'string' ? query.offerId.trim() : ''

  if (rawOfferId && !isValidTxid(rawOfferId)) {
    return apiError(event, 400, 'Invalid offerId format (expected 64-hex ID)', 'INVALID_OFFER_ID')
  }

  const cacheKey = rawOfferId ? `offer:${rawOfferId.toLowerCase()}` : 'all'

  try {
    setCacheControl(event, 8, 10)
    return await sharedMnCache.getOrLoad(cacheKey, async () => {
      let rawOffers: unknown = []
      try {
        rawOffers = await callRpc('sharedmn', ['listoffers'])
      } catch (err) {
        if (isSharedMnRpcUnavailableError(err)) {
          return {
            success: true,
            available: false,
            protocolVersion: PROTOCOL_VERSION_CURRENT,
            summary: {
              offerCount: 0,
              totalSlots: 0,
              totalOpenSlots: 0,
              joinRequestCount: 0,
              totalCollateralKrista: 0
            },
            offers: [],
            joinRequests: []
          }
        }
        throw err
      }

      let rawJoinRequests: unknown = []
      try {
        rawJoinRequests = await callRpc(
          'sharedmn',
          rawOfferId ? ['listjoinrequests', rawOfferId] : ['listjoinrequests']
        )
      } catch (err) {
        if (isSharedMnRpcUnavailableError(err)) {
          rawJoinRequests = []
        } else {
          throw err
        }
      }

      return {
        success: true,
        available: true,
        protocolVersion: PROTOCOL_VERSION_CURRENT,
        ...buildSharedMnOverview(rawOffers, rawJoinRequests, rawOfferId || undefined)
      }
    })
  } catch (err: any) {
    console.error('[API /sharedmn] Error:', err?.message || err)
    return apiError(event, 500, 'Failed to fetch Shared MN marketplace offers', 'SHAREDMN_FETCH_FAILED')
  }
})
