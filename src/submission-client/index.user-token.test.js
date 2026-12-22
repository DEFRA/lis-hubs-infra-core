import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { createServiceClient } from '../service-client/index.js'
import { get } from '../request-context.js'
import { createSubmissionClient } from './index.js'

vi.mock('../service-client/index.js')
vi.mock('../request-context.js')

const mocks = {
  createServiceClient: vi.mocked(createServiceClient),
  get: vi.mocked(get)
}

const options = {
  environment: 'local',
  serviceName: 'lis-be4fe-cattle-death',
  port: 8086
}

const service = {
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn()
}

describe('createSubmissionClient() and the user token', () => {
  const TOKEN = 'hub.jwt.token'

  beforeEach(() => {
    mocks.createServiceClient.mockReturnValue(service)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  test('it gives its service client the user token as a default header', () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)

    // Act
    createSubmissionClient(options)
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]

    // Assert
    expect(defaultHeaders()).toEqual({ 'x-lis-jwt-assertion': TOKEN })
    expect(mocks.get).toHaveBeenCalledWith('user_token')
  })

  test('it sends no user token header when the request has none', () => {
    // Arrange
    mocks.get.mockReturnValue(undefined)

    // Act
    createSubmissionClient(options)
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]

    // Assert
    expect(defaultHeaders()).toEqual({})
  })

  test('it reads the user token on each call, not when the client is built', () => {
    // Arrange
    createSubmissionClient(options)
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]

    // Act
    mocks.get.mockReturnValue('first.token')
    const first = defaultHeaders()
    mocks.get.mockReturnValue('second.token')
    const second = defaultHeaders()

    // Assert
    expect(first).toEqual({ 'x-lis-jwt-assertion': 'first.token' })
    expect(second).toEqual({ 'x-lis-jwt-assertion': 'second.token' })
  })

  test('it keeps default headers it is given as an object', () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)

    // Act
    createSubmissionClient({ ...options, defaultHeaders: { 'x-other': 'a' } })
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]

    // Assert
    expect(defaultHeaders()).toEqual({
      'x-other': 'a',
      'x-lis-jwt-assertion': TOKEN
    })
  })

  test('it keeps default headers it is given as a function', () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)

    // Act
    const given = vi.fn().mockReturnValue({ 'x-other': 'b' })
    createSubmissionClient({ ...options, defaultHeaders: given })
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]

    // Assert
    expect(defaultHeaders('GET', 'data/ear-tags')).toEqual({
      'x-other': 'b',
      'x-lis-jwt-assertion': TOKEN
    })
    expect(given).toHaveBeenCalledWith('GET', 'data/ear-tags')
  })
})
