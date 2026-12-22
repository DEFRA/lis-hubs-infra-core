import * as requestContext from '../request-context.js'
import { getServiceToken } from '../service-token/issuer.js'
import { ServiceTokenError } from '../service-token/service-token-error.js'

/** @import { Service } from './request.js' */

// The service token and API key are the client's to set, never the caller's
const RESERVED_HEADERS = new Set(['authorization', 'x-api-key'])

/**
 * @param {object} headers - headers supplied for the client or on a call
 * @returns {object} those the caller may set
 */
function withoutReserved(headers) {
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([key]) => !RESERVED_HEADERS.has(key.toLowerCase())
    )
  )
}

/**
 * @param {Service} service
 * @param {{ method: string, path: string }} call
 * @param {object} [callerHeaders]
 * @returns {Promise<object>} correlation, then the client's default headers,
 *   then caller headers, with the service token and API key taking precedence
 */
export async function buildHeaders(
  { serviceName, apiKey, defaultHeaders = {} },
  { method, path },
  callerHeaders = {}
) {
  let token

  try {
    token = await getServiceToken(serviceName)
  } catch (cause) {
    throw new ServiceTokenError(
      `Failed to get a service token for ${serviceName}`,
      { cause }
    )
  }

  return {
    ...requestContext.getHeaders(),
    ...withoutReserved(
      typeof defaultHeaders === 'function'
        ? defaultHeaders(method, path)
        : defaultHeaders
    ),
    ...withoutReserved(callerHeaders),
    authorization: `Bearer ${token}`,
    ...(apiKey && { 'x-api-key': apiKey })
  }
}
