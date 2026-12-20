import { callRpc } from '../../utils/rpc'
import { apiError, isValidTxid, setCacheControl } from '../../utils/api'
import {
  isSharedMnRpcUnavailableError,
  sanitizeSharedMnJoinRequest,
  sanitizeSharedMnOffer
} from '../../utils/sharedmn'
import { PROTOCOL_VERSION_CURRENT } from '../../../app/utils/protocol'

export default defineEventHandler(async (event) => {
  const id = (getRouterParam(event, 'id') || '').trim()
  if (!isValidTxid(id)) {
    return apiError(event, 400, 'Invalid offerId format (expected 64-hex ID)', 'INVALID_OFFER_ID')
  }

  try {
    setCacheControl(event, 8, 10)
    const rawOffer = await callRpc('sharedmn', ['getoffer', id])
    const offer = sanitizeSharedMnOffer(rawOffer)
    if (!offer) {
      return apiError(event, 404, 'Shared MN offer not found (expired, cancelled, or unknown)', 'OFFER_NOT_FOUND')
    }

    let rawJoinRequests: unknown = []
    try {
      rawJoinRequests = await callRpc('sharedmn', ['listjoinrequests', id])
    } catch (err) {
      if (isSharedMnRpcUnavailableError(err)) {
        rawJoinRequests = []
      } else {
        throw err
      }
    }

    const joinRequests = Array.isArray(rawJoinRequests)
      ? rawJoinRequests
          .map((item) => sanitizeSharedMnJoinRequest(item))
          .filter((item): item is NonNullable<typeof item> => item !== null)
      : []

    return {
      success: true,
      protocolVersion: PROTOCOL_VERSION_CURRENT,
      offer: {
        ...offer,
        joinRequestCount: Math.max(offer.joinRequestCount, joinRequests.length)
      },
      joinRequests
    }
  } catch (err: any) {
    const msg = String(err?.message || err || '')
    if (isSharedMnRpcUnavailableError(err)) {
      return apiError(event, 503, 'Shared MN RPC is not supported by connected node', 'SHAREDMN_UNAVAILABLE')
    }
    if (/offer not found/i.test(msg) || msg.includes('-5')) {
      return apiError(event, 404, 'Shared MN offer not found (expired, cancelled, or unknown)', 'OFFER_NOT_FOUND')
    }
    console.error(`[API /sharedmn/${id}] Error:`, msg)
    return apiError(event, 500, 'Failed to fetch Shared MN offer', 'SHAREDMN_OFFER_FAILED')
  }
})
