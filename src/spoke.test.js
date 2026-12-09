import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import Boom from '@hapi/boom'

import { getServiceToken } from './service-token/issuer.js'
import { logger } from './logging/index.js'
import { CircuitBreaker } from './circuit-breaker.js'
import { ServiceTokenError } from './service-token/service-token-error.js'
import { Spoke } from './spoke.js'
import { GTM_ID_HEADER, JWT_ASSERTION_HEADER } from './spoke.js'

vi.mock('./service-token/issuer.js')
vi.mock('./circuit-breaker.js')

const mocks = {
  getServiceToken: vi.mocked(getServiceToken),
  CircuitBreaker: vi.mocked(CircuitBreaker),
  assertCallAllowed: vi.mocked(CircuitBreaker.prototype.assertCallAllowed),
  recordSuccess: vi.mocked(CircuitBreaker.prototype.recordSuccess),
  recordFailure: vi.mocked(CircuitBreaker.prototype.recordFailure)
}

function createSpoke(options = {}) {
  return new Spoke({
    moduleName: 'cattle-home',
    serviceName: 'lis-apps-cattle-home',
    mounts: ['/holdings/{cph*3}/cattle', '/animals/cattle'],
    port: 3222,
    environment: 'local',
    timeout: 30000,
    getUserToken: () => 'hub.jwt.value',
    ...options
  })
}

function createRequest({
  path = 'animals',
  search = '',
  headers = {},
  prefix = '/holdings/12/345/0001/cattle'
} = {}) {
  const subPath = path ? `/${path}` : ''
  const url = new URL(`http://hub.test${prefix}${subPath}${search}`)
  return {
    params: path ? { path } : {},
    path: url.pathname,
    url,
    headers
  }
}

function createToolkit() {
  return {
    response: vi.fn().mockReturnValue({
      code: vi.fn().mockReturnThis(),
      passThrough: vi.fn().mockReturnValue('passed through')
    })
  }
}

describe('Spoke', () => {
  beforeEach(() => {
    mocks.getServiceToken.mockResolvedValue('service-token')
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  test('it names the service after the module', () => {
    // Act
    const spoke = createSpoke()

    // Assert
    expect(spoke.serviceName).toBe('lis-apps-cattle-home')
    expect(spoke.mounts).toEqual([
      '/holdings/{cph*3}/cattle',
      '/animals/cattle'
    ])
  })

  test('takes its host, token audience and circuit breaker name from serviceName', async () => {
    // Arrange
    const spoke = createSpoke({
      serviceName: 'livestock-reports',
      environment: 'dev'
    })

    // Act
    const mapped = await spoke.mapUri(createRequest({ path: '' }))

    // Assert
    expect(spoke.serviceName).toBe('livestock-reports')
    expect(new URL(mapped.uri).host).toBe(
      'livestock-reports.dev.cdp-int.defra.cloud'
    )
    expect(mocks.getServiceToken).toHaveBeenCalledWith('livestock-reports')
    expect(mocks.CircuitBreaker).toHaveBeenCalledWith({
      name: 'livestock-reports'
    })
  })

  test.each([[undefined], ['']])(
    'throws when serviceName is missing or empty (%j)',
    (serviceName) => {
      // Act
      let error
      try {
        createSpoke({ serviceName })
      } catch (e) {
        error = e
      }

      // Assert
      expect(error.message).toBe('Spoke cattle-home has no serviceName')
    }
  )

  test.each([[[]], [undefined]])(
    'it rejects a module whose mounts are %j',
    (mounts) => {
      // Act
      let error
      try {
        createSpoke({ mounts })
      } catch (e) {
        error = e
      }

      // Assert
      expect(error.message).toBe('Spoke cattle-home has no mounts')
    }
  )

  test('it rejects an unsupported environment', () => {
    // Act
    let error
    try {
      createSpoke({ environment: 'unknown' })
    } catch (e) {
      error = e
    }

    // Assert
    expect(error.message).toBe('Unsupported environment: unknown')
  })

  test('it holds a breaker named after the service, with the given settings', () => {
    // Act
    const spoke = createSpoke({ circuitBreaker: { failureThreshold: 1 } })

    // Assert
    expect(mocks.CircuitBreaker).toHaveBeenCalledWith({
      name: 'lis-apps-cattle-home',
      failureThreshold: 1
    })
    expect(spoke.circuitBreaker).toBe(mocks.CircuitBreaker.mock.instances[0])
  })

  test('it proxies every method under each mount with the timeout', () => {
    // Act
    const { routes } = createSpoke({ timeout: 5000 })

    // Assert
    expect(routes.map(({ method, path }) => ({ method, path }))).toEqual([
      { method: '*', path: '/holdings/{cph*3}/cattle/{path*}' },
      { method: '*', path: '/animals/cattle/{path*}' }
    ])
    for (const route of routes) {
      expect(route.handler.proxy).toMatchObject({
        passThrough: true,
        xforward: true,
        timeout: 5000
      })
      expect(route.handler.proxy.mapUri).toBeTypeOf('function')
      expect(route.handler.proxy.onResponse).toBeTypeOf('function')
    }
  })

  describe('mapUri()', () => {
    test('it forwards the request path unchanged', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest({ path: 'animals', search: '?page=2' })

      // Act
      const mapped = await spoke.routes[0].handler.proxy.mapUri(request)

      // Assert
      expect(mapped.uri).toBe(
        'http://localhost:3222/holdings/12/345/0001/cattle/animals?page=2'
      )
    })

    test('it forwards the bare mount', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest({ path: '' })

      // Act
      const mapped = await spoke.routes[0].handler.proxy.mapUri(request)

      // Assert
      expect(mapped.uri).toBe(
        'http://localhost:3222/holdings/12/345/0001/cattle'
      )
    })

    test('it forwards a request under a mount without parameters', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest({
        prefix: '/animals/cattle',
        path: 'UK123456700001'
      })

      // Act
      const mapped = await spoke.routes[1].handler.proxy.mapUri(request)

      // Assert
      expect(mapped.uri).toBe(
        'http://localhost:3222/animals/cattle/UK123456700001'
      )
    })

    const composeServiceName = 'lis-apps-cattle-home'

    test.each([
      // Local proxying intentionally uses HTTP because the services run locally.
      ['local', 'http://localhost:3222'],
      // docker_compose reaches every service container directly by its compose
      // service name, on the port it also publishes to the host.
      ['docker_compose', `http://${composeServiceName}:3222`],
      ['test', 'https://lis-apps-cattle-home.test.cdp-int.defra.cloud'],
      ['prod', 'https://lis-apps-cattle-home.prod.cdp-int.defra.cloud']
    ])('it targets the %s spoke', async (environment, expectedBaseUri) => {
      // Arrange
      const spoke = createSpoke({ environment })

      // Act
      const withPath = await spoke.mapUri(
        createRequest({ path: 'summary-data' })
      )
      const withoutPath = await spoke.mapUri(createRequest({ path: '' }))

      // Assert
      expect(withPath.uri).toBe(
        `${expectedBaseUri}/holdings/12/345/0001/cattle/summary-data`
      )
      expect(withoutPath.uri).toBe(
        `${expectedBaseUri}/holdings/12/345/0001/cattle`
      )
    })

    test('it forwards the incoming query string', async () => {
      // Arrange
      const spoke = createSpoke()

      // Act
      const mapped = await spoke.mapUri(
        createRequest({ search: '?sort=sex&direction=asc&page=1' })
      )

      // Assert
      expect(mapped.uri).toBe(
        'http://localhost:3222/holdings/12/345/0001/cattle/animals?sort=sex&direction=asc&page=1'
      )
    })

    test('it sends a service token for the spoke in place of the inbound authorization, which passThrough must not see', async () => {
      // Arrange
      const spoke = createSpoke({ getUserToken: () => undefined })
      const request = createRequest({
        headers: { authorization: 'Bearer browser-token', accept: 'text/html' }
      })

      // Act
      const mapped = await spoke.routes[0].handler.proxy.mapUri(request)

      // Assert
      expect(mocks.getServiceToken).toHaveBeenCalledWith('lis-apps-cattle-home')
      expect(mapped.headers).toEqual({
        authorization: 'Bearer service-token'
      })
      expect(request.headers).toEqual({ accept: 'text/html' })
    })

    test('it sends the session token in the header and withholds the session cookie', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest({
        headers: { cookie: 'front-office-session=abc' }
      })

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers).toEqual({
        authorization: 'Bearer service-token',
        [JWT_ASSERTION_HEADER]: 'hub.jwt.value'
      })
      expect(request.headers).toEqual({})
    })

    test('it forwards only the consent cookie with its raw value, dropping the session and other cookies on either side of it', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest({
        headers: {
          cookie:
            'a=1; front-office-session=abc; cookies_policy=%7B%22analytics%22%3Afalse%7D; b=2'
        }
      })

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers.cookie).toBe(
        'cookies_policy=%7B%22analytics%22%3Afalse%7D'
      )
      expect(mapped.headers.cookie).not.toContain('front-office-session')
      expect(mapped.headers.cookie).not.toContain('hub.jwt.value')
      expect(mapped.headers[JWT_ASSERTION_HEADER]).toBe('hub.jwt.value')
      expect(request.headers).toEqual({})
    })

    test('it passes the request to getUserToken', async () => {
      // Arrange
      const getUserToken = vi.fn().mockReturnValue('hub.jwt.value')
      const spoke = createSpoke({ getUserToken })
      const request = createRequest()

      // Act
      await spoke.mapUri(request)

      // Assert
      expect(getUserToken).toHaveBeenCalledWith(request)
    })

    test.each([[undefined], [null], ['']])(
      'it sends no header and still forwards the consent cookie when the session token is %j',
      async (token) => {
        // Arrange
        const spoke = createSpoke({
          getUserToken: () => token
        })
        const request = createRequest({
          headers: { cookie: 'front-office-session=abc; cookies_policy=x' }
        })

        // Act
        const mapped = await spoke.mapUri(request)

        // Assert
        expect(mapped.headers).toEqual({
          authorization: 'Bearer service-token',
          cookie: 'cookies_policy=x'
        })
      }
    )

    test('it sends no cookie when the consent cookie is absent', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest({
        headers: { cookie: 'front-office-session=abc' }
      })

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers).toEqual({
        authorization: 'Bearer service-token',
        [JWT_ASSERTION_HEADER]: 'hub.jwt.value'
      })
      expect(request.headers).toEqual({})
    })

    test('it sends no cookie when the browser sent none', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest()

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers).toEqual({
        authorization: 'Bearer service-token',
        [JWT_ASSERTION_HEADER]: 'hub.jwt.value'
      })
      expect(request.headers).toEqual({})
    })

    test('it drops a user token header sent by the browser and uses the session token', async () => {
      // Arrange
      const spoke = createSpoke()
      const request = createRequest({
        headers: { [JWT_ASSERTION_HEADER]: 'evil', accept: 'text/html' }
      })

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers[JWT_ASSERTION_HEADER]).toBe('hub.jwt.value')
      expect(request.headers).toEqual({ accept: 'text/html' })
    })

    test('it sends no user token header when the token is not a string', async () => {
      // Arrange
      const spoke = createSpoke({
        getUserToken: () => Promise.resolve('session-jwt')
      })
      const request = createRequest({ headers: {} })

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers).toEqual({
        authorization: 'Bearer service-token'
      })
    })

    test('it drops a user token header sent by the browser when there is no session token', async () => {
      // Arrange
      const spoke = createSpoke({ getUserToken: () => undefined })
      const request = createRequest({
        headers: { [JWT_ASSERTION_HEADER]: 'evil' }
      })

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers).toEqual({
        authorization: 'Bearer service-token'
      })
      expect(request.headers).toEqual({})
    })

    test("it sends the hub's Google Tag Manager container id in the header", async () => {
      // Arrange
      const spoke = createSpoke({ gtmId: 'GTM-ABC1234' })
      const request = createRequest()

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers[GTM_ID_HEADER]).toBe('GTM-ABC1234')
    })

    test("it drops a container id header sent by the browser and uses the hub's", async () => {
      // Arrange
      const spoke = createSpoke({ gtmId: 'GTM-ABC1234' })
      const request = createRequest({
        headers: { [GTM_ID_HEADER]: 'GTM-EVIL', accept: 'text/html' }
      })

      // Act
      const mapped = await spoke.mapUri(request)

      // Assert
      expect(mapped.headers[GTM_ID_HEADER]).toBe('GTM-ABC1234')
      expect(request.headers).toEqual({ accept: 'text/html' })
    })

    test.each([undefined, null, '', 123])(
      "it sends no container id header, dropping one sent by the browser, when the hub's is %j",
      async (gtmId) => {
        // Arrange
        const spoke = createSpoke({ gtmId })
        const request = createRequest({
          headers: { [GTM_ID_HEADER]: 'GTM-EVIL' }
        })

        // Act
        const mapped = await spoke.mapUri(request)

        // Assert
        expect(mapped.headers).not.toHaveProperty(GTM_ID_HEADER)
        expect(request.headers).toEqual({})
      }
    )

    test('it consults the breaker after the token fetch', async () => {
      // Arrange
      const spoke = createSpoke()

      // Act
      await spoke.mapUri(createRequest())

      // Assert
      expect(mocks.assertCallAllowed).toHaveBeenCalledTimes(1)
      expect(mocks.getServiceToken.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.assertCallAllowed.mock.invocationCallOrder[0]
      )
    })

    test('it fails when the breaker refuses the call', async () => {
      // Arrange
      const spoke = createSpoke()
      const openError = new Error('Circuit open for lis-apps-cattle-home')
      mocks.assertCallAllowed.mockImplementationOnce(() => {
        throw openError
      })

      // Act
      let error
      try {
        await spoke.mapUri(createRequest())
      } catch (e) {
        error = e
      }

      // Assert
      expect(error).toBe(openError)
    })

    test('it rejects with an error naming the spoke, without consulting the breaker or logging, when the service token cannot be obtained', async () => {
      // Arrange
      const spoke = createSpoke()
      const stsError = new Error('sts down')
      mocks.getServiceToken.mockRejectedValueOnce(stsError)
      const errorSpy = vi.fn()
      vi.spyOn(logger, 'error', 'get').mockReturnValue(errorSpy)

      // Act
      let error
      try {
        await spoke.mapUri(createRequest())
      } catch (e) {
        error = e
      }

      // Assert
      expect(error).toBeInstanceOf(ServiceTokenError)
      expect(error.message).toBe(
        'Service token unavailable for spoke lis-apps-cattle-home'
      )
      expect(error.statusCode).toBe(503)
      expect(error.cause).toBe(stsError)
      expect(mocks.assertCallAllowed).not.toHaveBeenCalled()
      expect(errorSpy).not.toHaveBeenCalled()
    })
  })

  describe('onResponse()', () => {
    test.each([
      [502, 'Bad Gateway'],
      [504, 'Gateway Time-out']
    ])(
      'it turns a failed spoke request into a %i Boom error naming the spoke, with a generic body and without logging, and records a failure',
      (statusCode, errorName) => {
        // Arrange
        const spoke = createSpoke()
        const errorSpy = vi.fn()
        vi.spyOn(logger, 'error', 'get').mockReturnValue(errorSpy)
        const upstreamError = Boom.boomify(new Error('Client request error'), {
          statusCode
        })

        // Act
        const result = spoke.routes[0].handler.proxy.onResponse(
          upstreamError,
          undefined,
          { method: 'get', path: '/holdings/12/345/0001/cattle/animals' },
          {}
        )

        // Assert
        expect(Boom.isBoom(result)).toBe(true)
        expect(result.output.statusCode).toBe(statusCode)
        expect(result.message).toBe(
          'Spoke lis-apps-cattle-home request failed: Client request error'
        )
        expect(result.cause).toBe(upstreamError)
        expect(result.output.payload).toEqual({
          statusCode,
          error: errorName,
          message: 'An internal server error occurred'
        })
        expect(errorSpy).not.toHaveBeenCalled()
        expect(mocks.recordFailure).toHaveBeenCalledTimes(1)
        expect(mocks.recordSuccess).not.toHaveBeenCalled()
      }
    )

    test('it defaults a failed spoke request without a status to 502 and records a failure', () => {
      // Arrange
      const spoke = createSpoke()
      const upstreamError = new Error('socket hang up')

      // Act
      const result = spoke.onResponse(upstreamError, undefined, {}, {})

      // Assert
      expect(result.output.statusCode).toBe(502)
      expect(result.cause).toBe(upstreamError)
      expect(mocks.recordFailure).toHaveBeenCalledTimes(1)
    })

    test('it records nothing on a failure on the browser side of the proxy', () => {
      // Arrange
      const spoke = createSpoke()
      const clientError = Boom.boomify(new Error('Request aborted'), {
        statusCode: 400
      })

      // Act
      const result = spoke.onResponse(clientError, undefined, {}, {})

      // Assert
      expect(result.output.statusCode).toBe(400)
      expect(result.output.payload.message).toBe(
        'An internal server error occurred'
      )
      expect(mocks.recordFailure).not.toHaveBeenCalled()
      expect(mocks.recordSuccess).not.toHaveBeenCalled()
    })

    test.each([200, 302, 404, 500])(
      'it passes a %i response through and records a success',
      (statusCode) => {
        // Arrange
        const spoke = createSpoke()
        const h = createToolkit()
        const response = { statusCode }

        // Act
        const result = spoke.onResponse(null, response, {}, h)

        // Assert
        expect(h.response).toHaveBeenCalledWith(response)
        expect(h.response.mock.results[0].value.code).toHaveBeenCalledWith(
          statusCode
        )
        expect(
          h.response.mock.results[0].value.passThrough
        ).toHaveBeenCalledWith(true)
        expect(result).toBe('passed through')
        expect(mocks.recordSuccess).toHaveBeenCalledTimes(1)
        expect(mocks.recordFailure).not.toHaveBeenCalled()
      }
    )
  })
})
