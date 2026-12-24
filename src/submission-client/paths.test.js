import { describe, expect, test } from 'vitest'

import { createSubmissionPaths } from './paths.js'

describe('createSubmissionPaths()', () => {
  test('start() is the start path under the holding', () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    const result = paths.start('12/345/6789')

    // Assert
    expect(result).toBe('submission/12/345/6789/start')
  })

  test('submission() is the submission id under the holding', () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    const result = paths.submission({
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D'
    })

    // Assert
    expect(result).toBe('submission/12/345/6789/7ZK-M3Q-A9D')
  })

  test('animal() is the animal id under the submission', () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    const result = paths.animal({
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    })

    // Assert
    expect(result).toBe('submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550')
  })

  test('every path is under the path prefix when one is given', () => {
    // Arrange
    const paths = createSubmissionPaths('off-movement')
    const key = {
      cph: '12/345/6789',
      submissionId: '7ZK-M3Q-A9D',
      animalId: 'UK123456301550'
    }

    // Act
    const start = paths.start('12/345/6789')
    const submission = paths.submission(key)
    const animal = paths.animal(key)

    // Assert
    expect(start).toBe('off-movement/submission/12/345/6789/start')
    expect(submission).toBe('off-movement/submission/12/345/6789/7ZK-M3Q-A9D')
    expect(animal).toBe(
      'off-movement/submission/12/345/6789/7ZK-M3Q-A9D/UK123456301550'
    )
  })

  test("draft() gives the path of the holding's draft", () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    const result = paths.draft('22/001/0001')

    // Assert
    expect(result).toBe('submission/22/001/0001/draft')
  })

  test('draft() puts the path prefix first', () => {
    // Arrange
    const paths = createSubmissionPaths('off')

    // Act
    const result = paths.draft('22/001/0001')

    // Assert
    expect(result).toBe('off/submission/22/001/0001/draft')
  })

  test('draft() throws not found for a CPH that is not three parts', () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    let error
    try {
      paths.draft('22/001')
    } catch (thrown) {
      error = thrown
    }

    // Assert
    expect(error.isBoom).toBe(true)
    expect(error.output.statusCode).toBe(404)
  })

  test('submission() throws not found for the id draft', () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    let error
    try {
      paths.submission({ cph: '22/001/0001', submissionId: 'draft' })
    } catch (thrown) {
      error = thrown
    }

    // Assert
    expect(error.isBoom).toBe(true)
    expect(error.output.statusCode).toBe(404)
  })

  test('animal() throws not found for the submission id draft', () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    let error
    try {
      paths.animal({
        cph: '22/001/0001',
        submissionId: 'draft',
        animalId: 'UK123456301550'
      })
    } catch (thrown) {
      error = thrown
    }

    // Assert
    expect(error.isBoom).toBe(true)
    expect(error.output.statusCode).toBe(404)
  })

  test('each part of a path is encoded', () => {
    // Arrange
    const paths = createSubmissionPaths()

    // Act
    const result = paths.animal({
      cph: '1 2/34?5/67#89',
      submissionId: 'a/b',
      animalId: 'UK 123'
    })

    // Assert
    expect(result).toBe('submission/1%202/34%3F5/67%2389/a%2Fb/UK%20123')
  })

  test.each([['12/345'], ['12/345/6789/0'], [''], [undefined], [123456789]])(
    'throws not found for a CPH that is not three parts (%j)',
    (cph) => {
      // Arrange
      const paths = createSubmissionPaths()

      // Act
      let error
      try {
        paths.start(cph)
      } catch (thrown) {
        error = thrown
      }

      // Assert
      expect(error.isBoom).toBe(true)
      expect(error.output.statusCode).toBe(404)
    }
  )

  test.each([['12//6789'], ['12/../6789'], ['./345/6789']])(
    'throws not found for a CPH with a part no path can hold (%j)',
    (cph) => {
      // Arrange
      const paths = createSubmissionPaths()

      // Act
      let error
      try {
        paths.start(cph)
      } catch (thrown) {
        error = thrown
      }

      // Assert
      expect(error.isBoom).toBe(true)
      expect(error.output.statusCode).toBe(404)
    }
  )

  test.each([['start'], [''], ['.'], ['..'], [undefined], [42]])(
    'throws not found for a submission id no path can hold (%j)',
    (submissionId) => {
      // Arrange
      const paths = createSubmissionPaths()

      // Act
      let error
      try {
        paths.submission({ cph: '12/345/6789', submissionId })
      } catch (thrown) {
        error = thrown
      }

      // Assert
      expect(error.isBoom).toBe(true)
      expect(error.output.statusCode).toBe(404)
    }
  )

  test.each([[''], ['.'], ['..'], [undefined], [42]])(
    'throws not found for an animal id no path can hold (%j)',
    (animalId) => {
      // Arrange
      const paths = createSubmissionPaths()

      // Act
      let error
      try {
        paths.animal({
          cph: '12/345/6789',
          submissionId: '7ZK-M3Q-A9D',
          animalId
        })
      } catch (thrown) {
        error = thrown
      }

      // Assert
      expect(error.isBoom).toBe(true)
      expect(error.output.statusCode).toBe(404)
    }
  )

  test.each([[''], ['off/'], ['/off'], ['..'], ['a/b'], ['Off'], [42], [null]])(
    'throws for a path prefix that is not one path segment (%j)',
    (pathPrefix) => {
      // Arrange
      // Act
      let error
      try {
        createSubmissionPaths(pathPrefix)
      } catch (thrown) {
        error = thrown
      }

      // Assert
      expect(error).toBeInstanceOf(TypeError)
      expect(error.message).toBe(
        'pathPrefix must be one path segment of lower-case letters, digits and hyphens'
      )
    }
  )
})
