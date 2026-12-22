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
  const withToken = { headers: { 'x-lis-jwt-assertion': TOKEN } }
  const submissionKey = { cph: '12/345/6789', submissionId: '7ZK-M3Q-A9D' }
  const animalKey = { ...submissionKey, animalId: 'UK123456301550' }
  const submissionPayload = {
    payload: { 'submission-id': '7ZK-M3Q-A9D', status: 'DRAFT' }
  }
  const animalPayload = {
    payload: { 'animal-id': 'UK123456301550', status: 'DRAFT' }
  }

  beforeEach(() => {
    mocks.createServiceClient.mockReturnValue(service)
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  test('startSubmission() sends the user token', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    service.get.mockResolvedValueOnce(submissionPayload)

    // Act
    await createSubmissionClient(options).startSubmission({
      cph: '12/345/6789'
    })

    // Assert
    expect(service.get).toHaveBeenCalledWith(
      'submission/12/345/6789/start',
      withToken
    )
  })

  test('getSubmission() sends the user token', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    service.get.mockResolvedValueOnce(submissionPayload)

    // Act
    await createSubmissionClient(options).getSubmission(submissionKey)

    // Assert
    expect(service.get).toHaveBeenCalledWith(
      'submission/12/345/6789/7ZK-M3Q-A9D',
      withToken
    )
  })

  test('submit() sends the user token', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    service.post.mockResolvedValueOnce({ payload: {} })

    // Act
    await createSubmissionClient(options).submit(submissionKey)

    // Assert
    expect(service.post).toHaveBeenCalledWith(
      'submission/12/345/6789/7ZK-M3Q-A9D',
      withToken
    )
  })

  test('getAnimal() sends the user token', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    service.get.mockResolvedValueOnce(animalPayload)

    // Act
    await createSubmissionClient(options).getAnimal(animalKey)

    // Assert
    expect(service.get).toHaveBeenCalledWith(
      'submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550',
      withToken
    )
  })

  test('saveAnimal() sends the user token', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    service.post.mockResolvedValueOnce({ payload: {} })

    // Act
    await createSubmissionClient(options).saveAnimal({
      ...animalKey,
      status: 'DRAFT',
      data: []
    })

    // Assert
    expect(service.post).toHaveBeenCalledWith(
      'submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550',
      { payload: { status: 'DRAFT', data: [] }, ...withToken }
    )
  })

  test('saveAnimal() sends the user token when taking the animal out from under its old id', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    service.post.mockResolvedValueOnce({ payload: {} })
    service.delete.mockResolvedValueOnce({ payload: {} })

    // Act
    await createSubmissionClient(options).saveAnimal({
      ...animalKey,
      animalId: 'UK123456301551',
      previousAnimalId: 'UK123456301550',
      status: 'DRAFT',
      data: []
    })

    // Assert
    expect(service.delete).toHaveBeenCalledWith(
      'submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550',
      withToken
    )
  })

  test('removeAnimal() sends the user token', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    service.delete.mockResolvedValueOnce({ payload: {} })

    // Act
    await createSubmissionClient(options).removeAnimal(animalKey)

    // Assert
    expect(service.delete).toHaveBeenCalledWith(
      'submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550',
      withToken
    )
  })

  test('its functions send no user token header when the request has none', async () => {
    // Arrange
    mocks.get.mockReturnValue(null)
    service.get
      .mockResolvedValueOnce(submissionPayload)
      .mockResolvedValueOnce(submissionPayload)
      .mockResolvedValueOnce(animalPayload)
    service.post.mockResolvedValue({ payload: {} })
    service.delete.mockResolvedValue({ payload: {} })
    const client = createSubmissionClient(options)

    // Act
    await client.startSubmission({ cph: '12/345/6789' })
    await client.getSubmission(submissionKey)
    await client.getAnimal(animalKey)
    await client.submit(submissionKey)
    await client.saveAnimal({
      ...animalKey,
      animalId: 'UK123456301551',
      previousAnimalId: 'UK123456301550',
      status: 'DRAFT',
      data: []
    })
    await client.removeAnimal(animalKey)

    // Assert
    expect(service.get.mock.calls).toEqual([
      ['submission/12/345/6789/start'],
      ['submission/12/345/6789/7ZK-M3Q-A9D'],
      ['submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550']
    ])
    expect(service.post.mock.calls).toEqual([
      ['submission/12/345/6789/7ZK-M3Q-A9D', {}],
      [
        'submission/12/345/6789/7ZK-M3Q-A9D/UK123456301551',
        { payload: { status: 'DRAFT', data: [] } }
      ]
    ])
    expect(service.delete.mock.calls).toEqual([
      ['submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550'],
      ['submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550']
    ])
  })

  test('the plain verbs send the user token', async () => {
    // Arrange
    mocks.get.mockReturnValue(TOKEN)
    const client = createSubmissionClient(options)

    // Act
    await client.get('data/ear-tags')
    await client.post('data/ear-tags', { payload: {} })
    await client.put('data/ear-tags', { headers: { 'x-other': 'kept' } })
    await client.patch('data/ear-tags')
    await client.delete('data/ear-tags')

    // Assert
    const headers = { 'x-lis-jwt-assertion': TOKEN }
    expect(service.get).toHaveBeenCalledWith('data/ear-tags', { headers })
    expect(service.post).toHaveBeenCalledWith('data/ear-tags', {
      payload: {},
      headers
    })
    expect(service.put).toHaveBeenCalledWith('data/ear-tags', {
      headers: { 'x-other': 'kept', ...headers }
    })
    expect(service.patch).toHaveBeenCalledWith('data/ear-tags', { headers })
    expect(service.delete).toHaveBeenCalledWith('data/ear-tags', { headers })
  })

  test('the plain verbs send no user token header when the request has none', async () => {
    // Arrange
    mocks.get.mockReturnValue(undefined)
    const client = createSubmissionClient(options)

    // Act
    await client.get('data/ear-tags')
    await client.post('data/ear-tags', { payload: {} })

    // Assert
    expect(service.get).toHaveBeenCalledWith('data/ear-tags')
    expect(service.post).toHaveBeenCalledWith('data/ear-tags', {
      payload: {}
    })
  })

  test('it reads the user token on each call, not when the client is built', async () => {
    // Arrange
    const client = createSubmissionClient(options)
    mocks.get
      .mockReturnValueOnce('first.jwt.token')
      .mockReturnValueOnce('second.jwt.token')
    service.get
      .mockResolvedValueOnce(submissionPayload)
      .mockResolvedValueOnce(submissionPayload)

    // Act
    await client.getSubmission(submissionKey)
    await client.getSubmission(submissionKey)

    // Assert
    expect(service.get.mock.calls).toEqual([
      [
        'submission/12/345/6789/7ZK-M3Q-A9D',
        { headers: { 'x-lis-jwt-assertion': 'first.jwt.token' } }
      ],
      [
        'submission/12/345/6789/7ZK-M3Q-A9D',
        { headers: { 'x-lis-jwt-assertion': 'second.jwt.token' } }
      ]
    ])
  })
})
