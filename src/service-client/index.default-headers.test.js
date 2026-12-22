import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import Wreck from '@hapi/wreck'

import * as requestContext from '../request-context.js'
import { getServiceBaseUrl } from '../get-service-base-url.js'
import { getServiceToken } from '../service-token/issuer.js'
import { createServiceClient } from './index.js'

vi.mock('../request-context.js')
vi.mock('../get-service-base-url.js')
vi.mock('../service-token/issuer.js')
vi.mock('../circuit-breaker.js')

const mocks = {
  requestContextGetHeaders: vi.mocked(requestContext.getHeaders),
  getServiceBaseUrl: vi.mocked(getServiceBaseUrl),
  getServiceToken: vi.mocked(getServiceToken)
}

function createClient(options = {}) {
  return createServiceClient({
    environment: 'local',
    serviceName: 'lis-be4fe-cattle-home',
    port: 8085,
    ...options
  })
}

beforeEach(() => {
  mocks.requestContextGetHeaders.mockReturnValue({
    'x-correlation-id': 'correlation-1',
    'x-cdp-request-id': 'correlation-1'
  })
  mocks.getServiceBaseUrl.mockReturnValue(new URL('http://localhost:8085'))
  mocks.getServiceToken.mockResolvedValue('service-token')
})

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('createServiceClient() and default headers', () => {
  test('it sends default headers given as an object on every call', async () => {
    // Arrange
    const client = createClient({ defaultHeaders: { 'x-default': 'a' } })
    vi.spyOn(Wreck, 'request').mockResolvedValue({ statusCode: 200 })
    vi.spyOn(Wreck, 'read').mockResolvedValue({})

    // Act
    await client.get('api/cattle/UK123')
    await client.post('api/cattle', { payload: {} })

    // Assert
    expect(Wreck.request.mock.calls[0][2].headers['x-default']).toBe('a')
    expect(Wreck.request.mock.calls[1][2].headers['x-default']).toBe('a')
  })

  test('it calls default headers given as a function on each call', async () => {
    // Arrange
    const defaultHeaders = vi
      .fn()
      .mockReturnValueOnce({ 'x-default': 'first' })
      .mockReturnValueOnce({ 'x-default': 'second' })
    const client = createClient({ defaultHeaders })
    vi.spyOn(Wreck, 'request').mockResolvedValue({ statusCode: 200 })
    vi.spyOn(Wreck, 'read').mockResolvedValue({})

    // Act
    await client.get('api/cattle/UK123')
    await client.post('api/cattle', { payload: {} })

    // Assert
    expect(defaultHeaders).toHaveBeenNthCalledWith(1, 'GET', 'api/cattle/UK123')
    expect(defaultHeaders).toHaveBeenNthCalledWith(2, 'POST', 'api/cattle')
    expect(Wreck.request.mock.calls[0][2].headers['x-default']).toBe('first')
    expect(Wreck.request.mock.calls[1][2].headers['x-default']).toBe('second')
  })

  test('it applies default headers over correlation and under per-call headers', async () => {
    // Arrange
    const client = createClient({
      defaultHeaders: { 'x-correlation-id': 'default-id', 'x-default': 'a' }
    })
    vi.spyOn(Wreck, 'request').mockResolvedValue({ statusCode: 200 })
    vi.spyOn(Wreck, 'read').mockResolvedValue({})

    // Act
    await client.get('api/cattle/UK123')
    await client.get('api/cattle/UK123', { headers: { 'x-default': 'b' } })

    // Assert
    const [first, second] = Wreck.request.mock.calls.map(
      ([, , options]) => options.headers
    )
    expect(first['x-correlation-id']).toBe('default-id')
    expect(first['x-default']).toBe('a')
    expect(second['x-default']).toBe('b')
  })

  test('it never sends a default authorization or x-api-key header', async () => {
    // Arrange
    const client = createClient({
      apiKey: 'test-api-key',
      defaultHeaders: () => ({
        Authorization: 'Bearer default',
        'X-Api-Key': 'default-key'
      })
    })
    vi.spyOn(Wreck, 'request').mockResolvedValue({ statusCode: 200 })
    vi.spyOn(Wreck, 'read').mockResolvedValue({})

    // Act
    await client.get('api/cattle/UK123')

    // Assert
    const { headers } = Wreck.request.mock.calls[0][2]
    expect(headers.Authorization).toBeUndefined()
    expect(headers['X-Api-Key']).toBeUndefined()
    expect(headers['x-api-key']).toBe('test-api-key')
    expect(headers.authorization).not.toBe('Bearer default')
  })
})
