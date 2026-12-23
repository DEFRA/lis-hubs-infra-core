import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'

import { get } from '../request-context.js'
import { createServiceClient } from '../service-client/index.js'
import { createSubmissionClient } from './index.js'
import { createSubmissionPaths } from './paths.js'

vi.mock('../request-context.js')
vi.mock('../service-client/index.js')
vi.mock('./paths.js')

const mocks = {
  createServiceClient: vi.mocked(createServiceClient),
  createSubmissionPaths: vi.mocked(createSubmissionPaths),
  requestContextGet: vi.mocked(get)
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

const paths = {
  start: vi.fn(),
  submission: vi.fn(),
  animal: vi.fn()
}

/**
 * @param {number} statusCode
 * @returns {Error} a failed call, as the service client throws it
 */
function failure(statusCode) {
  return Object.assign(new Error('Request failed'), { statusCode })
}

describe('createSubmissionClient()', () => {
  beforeAll(() => {
    mocks.createServiceClient.mockReturnValue(service)
    mocks.createSubmissionPaths.mockReturnValue(paths)
    paths.start.mockReturnValue('path/of/start')
    paths.submission.mockReturnValue('path/of/submission')
    paths.animal.mockImplementation(
      ({ animalId }) => `path/of/animal/${animalId}`
    )
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  test('startSubmission() starts the submission of the holding', async () => {
    // Arrange
    const holding = { cph: '12/345/6789' }
    service.get.mockResolvedValueOnce({
      payload: {
        'submission-id': '7ZK-M3Q-A9D',
        status: 'DRAFT',
        'created-date': '2026-11-04T09:00:00Z',
        'animal-count': 1,
        animals: [{ 'animal-id': 'UK123456301550', status: 'COMPLETE' }]
      }
    })

    // Act
    const result =
      await createSubmissionClient(options).startSubmission(holding)

    // Assert
    expect(paths.start).toHaveBeenCalledWith('12/345/6789')
    expect(service.get).toHaveBeenCalledWith('path/of/start')
    expect(result).toEqual({
      submissionId: '7ZK-M3Q-A9D',
      status: 'DRAFT',
      createdDate: '2026-11-04T09:00:00Z',
      animals: [{ animalId: 'UK123456301550', status: 'COMPLETE' }]
    })
  })

  test('startSubmission() gives a submission answered without animals none', async () => {
    // Arrange
    const holding = { cph: '12/345/6789' }
    service.get.mockResolvedValueOnce({
      payload: {
        'submission-id': '7ZK-M3Q-A9D',
        status: 'DRAFT',
        'created-date': '2026-11-04T09:00:00Z'
      }
    })

    // Act
    const result =
      await createSubmissionClient(options).startSubmission(holding)

    // Assert
    expect(result.animals).toEqual([])
  })

  test('getSubmission() gets the submission', async () => {
    // Arrange
    const key = { cph: '12/345/6789', submissionId: '7ZK-M3Q-A9D' }
    service.get.mockResolvedValueOnce({
      payload: {
        'submission-id': '7ZK-M3Q-A9D',
        status: 'SUBMITTED',
        'created-date': '2026-11-04T09:00:00Z',
        animals: []
      }
    })

    // Act
    const result = await createSubmissionClient(options).getSubmission(key)

    // Assert
    expect(paths.submission).toHaveBeenCalledWith(key)
    expect(service.get).toHaveBeenCalledWith('path/of/submission')
    expect(result).toEqual({
      submissionId: '7ZK-M3Q-A9D',
      status: 'SUBMITTED',
      createdDate: '2026-11-04T09:00:00Z',
      animals: []
    })
  })

  test('getSubmission() throws not found for a submission the BE4FE does not hold', async () => {
    // Arrange
    const key = { cph: '12/345/6789', submissionId: '7ZK-M3Q-A9D' }
    service.get.mockRejectedValueOnce(failure(404))

    // Act
    let error
    try {
      await createSubmissionClient(options).getSubmission(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error.isBoom).toBe(true)
    expect(error.output.statusCode).toBe(404)
  })

  test('getSubmission() throws any other failure as it is', async () => {
    // Arrange
    const key = { cph: '12/345/6789', submissionId: '7ZK-M3Q-A9D' }
    const unavailable = failure(503)
    service.get.mockRejectedValueOnce(unavailable)

    // Act
    let error
    try {
      await createSubmissionClient(options).getSubmission(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(unavailable)
  })

  test('submit() sends the submission', async () => {
    // Arrange
    const key = { cph: '12/345/6789', submissionId: '7ZK-M3Q-A9D' }
    service.post.mockResolvedValueOnce({ payload: {} })

    // Act
    const result = await createSubmissionClient(options).submit(key)

    // Assert
    expect(service.post).toHaveBeenCalledWith('path/of/submission', {})
    expect(result).toBeUndefined()
  })

  test('submit() throws a submission that cannot be sent as it is', async () => {
    // Arrange
    const key = { cph: '12/345/6789', submissionId: '7ZK-M3Q-A9D' }
    const unavailable = failure(503)
    service.post.mockRejectedValueOnce(unavailable)

    // Act
    let error
    try {
      await createSubmissionClient(options).submit(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(unavailable)
  })

  test('getAnimal() gets the answers of the animal', async () => {
    // Arrange
    const key = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    }
    const data = [{ key: 'dateOfDeath', value: '2026-11-01', type: 'DATE' }]
    service.get.mockResolvedValueOnce({
      payload: { 'animal-id': 'UK123456301550', status: 'COMPLETE', data }
    })

    // Act
    const result = await createSubmissionClient(options).getAnimal(key)

    // Assert
    expect(service.get).toHaveBeenCalledWith('path/of/animal/UK123456301550')
    expect(result).toEqual({
      animalId: 'UK123456301550',
      status: 'COMPLETE',
      data
    })
  })

  test('getAnimal() gives an animal answered without answers none', async () => {
    // Arrange
    const key = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    }
    service.get.mockResolvedValueOnce({
      payload: { 'animal-id': 'UK123456301550', status: 'DRAFT' }
    })

    // Act
    const result = await createSubmissionClient(options).getAnimal(key)

    // Assert
    expect(result.data).toEqual([])
  })

  test('getAnimal() throws not found for an animal the BE4FE does not hold', async () => {
    // Arrange
    const key = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    }
    service.get.mockRejectedValueOnce(failure(404))

    // Act
    let error
    try {
      await createSubmissionClient(options).getAnimal(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error.isBoom).toBe(true)
    expect(error.output.statusCode).toBe(404)
  })

  test('saveAnimal() saves a new animal under its id', async () => {
    // Arrange
    const data = [{ key: 'dateOfDeath', value: '2026-11-01', type: 'DATE' }]
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550',
      status: 'COMPLETE',
      data
    }
    service.post.mockResolvedValueOnce({ payload: {} })

    // Act
    const result = await createSubmissionClient(options).saveAnimal(animal)

    // Assert
    expect(service.post).toHaveBeenCalledWith('path/of/animal/UK123456301550', {
      payload: { status: 'COMPLETE', data }
    })
    expect(service.delete).not.toHaveBeenCalled()
    expect(result).toBeUndefined()
  })

  test('saveAnimal() leaves an animal saved under the id it had where it is', async () => {
    // Arrange
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550',
      previousAnimalId: 'UK123456301550',
      status: 'DRAFT',
      data: []
    }
    service.post.mockResolvedValueOnce({ payload: {} })

    // Act
    await createSubmissionClient(options).saveAnimal(animal)

    // Assert
    expect(service.delete).not.toHaveBeenCalled()
  })

  test('saveAnimal() takes an animal saved under another id out from under the old one', async () => {
    // Arrange
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301551',
      previousAnimalId: 'UK123456301550',
      status: 'DRAFT',
      data: []
    }
    service.post.mockResolvedValueOnce({ payload: {} })
    service.delete.mockResolvedValueOnce({ payload: {} })

    // Act
    await createSubmissionClient(options).saveAnimal(animal)

    // Assert
    expect(service.post).toHaveBeenCalledWith('path/of/animal/UK123456301551', {
      payload: { status: 'DRAFT', data: [] }
    })
    expect(service.delete).toHaveBeenCalledWith('path/of/animal/UK123456301550')
  })

  test('saveAnimal() throws not found for a submission the BE4FE does not hold, removing nothing', async () => {
    // Arrange
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301551',
      previousAnimalId: 'UK123456301550',
      status: 'DRAFT',
      data: []
    }
    service.post.mockRejectedValueOnce(failure(404))

    // Act
    let error
    try {
      await createSubmissionClient(options).saveAnimal(animal)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error.output.statusCode).toBe(404)
    expect(service.delete).not.toHaveBeenCalled()
  })

  test('removeAnimal() takes the animal out of the submission', async () => {
    // Arrange
    const key = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    }
    service.delete.mockResolvedValueOnce({ payload: {} })

    // Act
    const result = await createSubmissionClient(options).removeAnimal(key)

    // Assert
    expect(service.delete).toHaveBeenCalledWith('path/of/animal/UK123456301550')
    expect(result).toBeUndefined()
  })

  test('removeAnimal() leaves an animal already gone gone', async () => {
    // Arrange
    const key = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    }
    service.delete.mockRejectedValueOnce(failure(404))

    // Act
    let error
    try {
      await createSubmissionClient(options).removeAnimal(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBeUndefined()
  })

  test('removeAnimal() throws any other failure as it is', async () => {
    // Arrange
    const key = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    }
    const unavailable = failure(503)
    service.delete.mockRejectedValueOnce(unavailable)

    // Act
    let error
    try {
      await createSubmissionClient(options).removeAnimal(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(unavailable)
  })

  test('it is a service client built from the options it is given', () => {
    // Arrange
    // Act
    const client = createSubmissionClient(options)

    // Assert
    expect(mocks.createSubmissionPaths).toHaveBeenCalledWith(undefined)
    expect(mocks.createServiceClient).toHaveBeenCalledWith({
      ...options,
      defaultHeaders: expect.any(Function)
    })
    expect(client).toEqual(expect.objectContaining(service))
    expect(Object.isFrozen(client)).toBe(true)
  })

  test('startSubmission() throws not found for a holding the BE4FE does not know', async () => {
    // Arrange
    const holding = { cph: '12/345/6789' }
    const missing = failure(404)
    service.get.mockRejectedValueOnce(missing)

    // Act
    let error
    try {
      await createSubmissionClient(options).startSubmission(holding)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error.output.statusCode).toBe(404)
    expect(error.cause).toBe(missing)
  })

  test('startSubmission() throws what the start path throws, calling nothing', async () => {
    // Arrange
    const holding = { cph: '12/345' }
    const notFound = new Error('Not Found')
    paths.start.mockImplementationOnce(() => {
      throw notFound
    })

    // Act
    let error
    try {
      await createSubmissionClient(options).startSubmission(holding)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(notFound)
    expect(service.get).not.toHaveBeenCalled()
  })

  test('getSubmission() throws what the submission path throws, calling nothing', async () => {
    // Arrange
    const key = { cph: '12/345/6789', submissionId: 'start' }
    const notFound = new Error('Not Found')
    paths.submission.mockImplementationOnce(() => {
      throw notFound
    })

    // Act
    let error
    try {
      await createSubmissionClient(options).getSubmission(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(notFound)
    expect(service.get).not.toHaveBeenCalled()
  })

  test('submit() throws not found for a submission the BE4FE does not hold', async () => {
    // Arrange
    const key = { cph: '12/345/6789', submissionId: '7ZK-M3Q-A9D' }
    service.post.mockRejectedValueOnce(failure(404))

    // Act
    let error
    try {
      await createSubmissionClient(options).submit(key)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error.output.statusCode).toBe(404)
  })

  test('saveAnimal() throws what the animal path throws, saving nothing', async () => {
    // Arrange
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: '',
      status: 'DRAFT',
      data: []
    }
    const notFound = new Error('Not Found')
    paths.animal.mockImplementationOnce(() => {
      throw notFound
    })

    // Act
    let error
    try {
      await createSubmissionClient(options).saveAnimal(animal)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(notFound)
    expect(service.post).not.toHaveBeenCalled()
  })

  test('saveAnimal() leaves an animal no longer under its old id saved', async () => {
    // Arrange
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301551',
      previousAnimalId: 'UK123456301550',
      status: 'DRAFT',
      data: []
    }
    service.post.mockResolvedValueOnce({ payload: {} })
    service.delete.mockRejectedValueOnce(failure(404))

    // Act
    let error
    try {
      await createSubmissionClient(options).saveAnimal(animal)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBeUndefined()
  })

  test('saveAnimal() throws a failure to take the animal out from under its old id', async () => {
    // Arrange
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301551',
      previousAnimalId: 'UK123456301550',
      status: 'DRAFT',
      data: []
    }
    const unavailable = failure(503)
    service.post.mockResolvedValueOnce({ payload: {} })
    service.delete.mockRejectedValueOnce(unavailable)

    // Act
    let error
    try {
      await createSubmissionClient(options).saveAnimal(animal)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(unavailable)
    expect(service.post).toHaveBeenCalledTimes(1)
  })

  test('saveAnimal() removes nothing for an animal with no old id given as null', async () => {
    // Arrange
    const animal = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301551',
      previousAnimalId: null,
      status: 'DRAFT',
      data: []
    }
    service.post.mockResolvedValueOnce({ payload: {} })

    // Act
    await createSubmissionClient(options).saveAnimal(animal)

    // Assert
    expect(service.delete).not.toHaveBeenCalled()
  })

  test('its functions work apart from the client', async () => {
    // Arrange
    const { getSubmission } = createSubmissionClient(options)
    service.get.mockResolvedValueOnce({
      payload: { 'submission-id': '7ZK-M3Q-A9D', status: 'DRAFT' }
    })

    // Act
    const result = await getSubmission({
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D'
    })

    // Assert
    expect(result.submissionId).toBe('7ZK-M3Q-A9D')
  })

  test('it gives its service client the user token as a default header', () => {
    // Arrange
    mocks.requestContextGet.mockReturnValueOnce('hub.jwt.token')

    // Act
    createSubmissionClient(options)
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]
    const result = defaultHeaders()

    // Assert
    expect(result).toEqual({ 'x-lis-jwt-assertion': 'hub.jwt.token' })
    expect(mocks.requestContextGet).toHaveBeenCalledWith('user_token')
  })

  test('it sends no user token header when the request has none', () => {
    // Arrange
    mocks.requestContextGet.mockReturnValueOnce(undefined)

    // Act
    createSubmissionClient(options)
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]
    const result = defaultHeaders()

    // Assert
    expect(result).toEqual({})
  })

  test('it reads the user token on each call, not when the client is built', () => {
    // Arrange
    createSubmissionClient(options)
    const { defaultHeaders } = mocks.createServiceClient.mock.calls[0][0]
    mocks.requestContextGet
      .mockReturnValueOnce('first.token')
      .mockReturnValueOnce('second.token')

    // Act
    const first = defaultHeaders()
    const second = defaultHeaders()

    // Assert
    expect(first).toEqual({ 'x-lis-jwt-assertion': 'first.token' })
    expect(second).toEqual({ 'x-lis-jwt-assertion': 'second.token' })
  })

  test('it makes its paths with the path prefix it is given, which the service client is not given', () => {
    // Arrange
    // Act
    createSubmissionClient({ ...options, pathPrefix: 'off' })

    // Assert
    expect(mocks.createSubmissionPaths).toHaveBeenCalledWith('off')
    expect(mocks.createServiceClient).toHaveBeenCalledWith({
      ...options,
      defaultHeaders: expect.any(Function)
    })
  })

  test('it throws what making its paths throws, making no service client', () => {
    // Arrange
    const invalid = new TypeError('pathPrefix must be one path segment')
    mocks.createSubmissionPaths.mockImplementationOnce(() => {
      throw invalid
    })

    // Act
    let error
    try {
      createSubmissionClient({ ...options, pathPrefix: 'a/b' })
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(invalid)
    expect(mocks.createServiceClient).not.toHaveBeenCalled()
  })
})
