import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest'

import { createServiceClient } from '../service-client/index.js'
import { createSubmissionClient } from './index.js'
import { createSubmissionPaths } from './paths.js'

vi.mock('../service-client/index.js')
vi.mock('./paths.js')

const mocks = {
  createServiceClient: vi.mocked(createServiceClient),
  createSubmissionPaths: vi.mocked(createSubmissionPaths)
}

const options = {
  environment: 'local',
  serviceName: 'lis-be4fe-cattle-death',
  port: 8086
}

const service = {
  get: vi.fn(),
  post: vi.fn()
}

const paths = {
  draft: vi.fn()
}

/**
 * @param {number} statusCode
 * @returns {Error} a failed call, as the service client throws it
 */
function failure(statusCode) {
  return Object.assign(new Error('Request failed'), { statusCode })
}

describe('createSubmissionClient() drafts', () => {
  beforeAll(() => {
    mocks.createServiceClient.mockReturnValue(service)
    mocks.createSubmissionPaths.mockReturnValue(paths)
    paths.draft.mockReturnValue('submission/22/001/0001/draft')
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  test('getDraft() gets the draft of the holding', async () => {
    // Arrange
    const holding = { cph: '22/001/0001' }
    service.get.mockResolvedValueOnce({
      payload: {
        'submission-id': '7ZK-M3Q-A9D',
        status: 'DRAFT',
        'created-date': '2026-11-04T09:00:00Z',
        animals: [{ 'animal-id': 'UK123456301550', status: 'COMPLETE' }]
      }
    })

    // Act
    const result = await createSubmissionClient(options).getDraft(holding)

    // Assert
    expect(paths.draft).toHaveBeenCalledWith('22/001/0001')
    expect(service.get).toHaveBeenCalledWith('submission/22/001/0001/draft')
    expect(service.post).not.toHaveBeenCalled()
    expect(result).toEqual({
      submissionId: '7ZK-M3Q-A9D',
      status: 'DRAFT',
      createdDate: '2026-11-04T09:00:00Z',
      animals: [{ animalId: 'UK123456301550', status: 'COMPLETE' }]
    })
  })

  test('getDraft() gives a draft answered without animals none', async () => {
    // Arrange
    const holding = { cph: '22/001/0001' }
    service.get.mockResolvedValueOnce({
      payload: {
        'submission-id': '7ZK-M3Q-A9D',
        status: 'DRAFT',
        'created-date': '2026-11-04T09:00:00Z'
      }
    })

    // Act
    const result = await createSubmissionClient(options).getDraft(holding)

    // Assert
    expect(result.animals).toEqual([])
  })

  test('getDraft() gives null for a holding with no draft', async () => {
    // Arrange
    const holding = { cph: '22/001/0001' }
    service.get.mockRejectedValueOnce(failure(404))

    // Act
    const result = await createSubmissionClient(options).getDraft(holding)

    // Assert
    expect(result).toBeNull()
  })

  test('getDraft() throws any other failure as it is', async () => {
    // Arrange
    const holding = { cph: '22/001/0001' }
    const unavailable = failure(503)
    service.get.mockRejectedValueOnce(unavailable)

    // Act
    let error
    try {
      await createSubmissionClient(options).getDraft(holding)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(unavailable)
  })

  test('getDraft() throws what the draft path throws, calling nothing', async () => {
    // Arrange
    const holding = { cph: '22/001' }
    const notFound = new Error('Not Found')
    paths.draft.mockImplementationOnce(() => {
      throw notFound
    })

    // Act
    let error
    try {
      await createSubmissionClient(options).getDraft(holding)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(notFound)
    expect(service.get).not.toHaveBeenCalled()
  })

  test('replaceDraft() replaces the draft of the holding and gives the new one', async () => {
    // Arrange
    const holding = { cph: '22/001/0001' }
    service.post.mockResolvedValueOnce({
      payload: {
        'submission-id': '7ZK-M3Q-A9D',
        status: 'DRAFT',
        'created-date': '2026-11-04T09:00:00Z',
        animals: []
      }
    })

    // Act
    const result = await createSubmissionClient(options).replaceDraft(holding)

    // Assert
    expect(paths.draft).toHaveBeenCalledWith('22/001/0001')
    expect(service.post).toHaveBeenCalledWith(
      'submission/22/001/0001/draft',
      {}
    )
    expect(result).toEqual({
      submissionId: '7ZK-M3Q-A9D',
      status: 'DRAFT',
      createdDate: '2026-11-04T09:00:00Z',
      animals: []
    })
  })

  test('replaceDraft() throws a conflict as it is', async () => {
    // Arrange
    const holding = { cph: '22/001/0001' }
    const conflict = failure(409)
    service.post.mockRejectedValueOnce(conflict)

    // Act
    let error
    try {
      await createSubmissionClient(options).replaceDraft(holding)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(conflict)
  })

  test('replaceDraft() throws what the draft path throws, calling nothing', async () => {
    // Arrange
    const holding = { cph: '22/001' }
    const notFound = new Error('Not Found')
    paths.draft.mockImplementationOnce(() => {
      throw notFound
    })

    // Act
    let error
    try {
      await createSubmissionClient(options).replaceDraft(holding)
    } catch (e) {
      error = e
    }

    // Assert
    expect(error).toBe(notFound)
    expect(service.post).not.toHaveBeenCalled()
  })

  test('getDraft() and replaceDraft() work apart from the client', async () => {
    // Arrange
    const { getDraft, replaceDraft } = createSubmissionClient(options)
    service.get.mockResolvedValueOnce({
      payload: { 'submission-id': '7ZK-M3Q-A9D', status: 'DRAFT' }
    })
    service.post.mockResolvedValueOnce({
      payload: { 'submission-id': '8AL-N4R-B2E', status: 'DRAFT' }
    })

    // Act
    const draft = await getDraft({ cph: '22/001/0001' })
    const replacement = await replaceDraft({ cph: '22/001/0001' })

    // Assert
    expect(draft.submissionId).toBe('7ZK-M3Q-A9D')
    expect(replacement.submissionId).toBe('8AL-N4R-B2E')
  })

  test('getDraft() and replaceDraft() call the path under the path prefix the client is given', async () => {
    // Arrange
    const holding = { cph: '22/001/0001' }
    const answer = {
      payload: { 'submission-id': '7ZK-M3Q-A9D', status: 'DRAFT' }
    }
    paths.draft
      .mockReturnValueOnce('off/submission/22/001/0001/draft')
      .mockReturnValueOnce('off/submission/22/001/0001/draft')
    service.get.mockResolvedValueOnce(answer)
    service.post.mockResolvedValueOnce(answer)

    // Act
    const client = createSubmissionClient({ ...options, pathPrefix: 'off' })
    await client.getDraft(holding)
    await client.replaceDraft(holding)

    // Assert
    expect(mocks.createSubmissionPaths).toHaveBeenCalledWith('off')
    expect(service.get).toHaveBeenCalledWith('off/submission/22/001/0001/draft')
    expect(service.post).toHaveBeenCalledWith(
      'off/submission/22/001/0001/draft',
      {}
    )
  })
})
