import Boom from '@hapi/boom'

import * as requestContext from '../request-context.js'
import { createServiceClient } from '../service-client/index.js'
import { JWT_ASSERTION_HEADER } from '../spoke.js'
import { createSubmissionPaths } from './paths.js'

/** @import { ServiceCall, ServiceClientOptions } from '../service-client/index.js' */

const NOT_FOUND = 404

// The status of a submission that has been sent
export const SUBMITTED_STATUS = 'SUBMITTED'

/**
 * @typedef {object} SubmissionKey
 * @property {string} cph - the holding, as 12/345/6789
 * @property {string} submissionId - the BE4FE's submission id
 */

/**
 * @typedef {object} AnimalKey
 * @property {string} cph - the holding, as 12/345/6789
 * @property {string} submissionId - the BE4FE's submission id
 * @property {string} animalId - the animal's id in the submission
 */

/**
 * @typedef {object} DataItem - one of an animal's answers, as the BE4FE holds it
 * @property {string} key - the answer's name
 * @property {string | null} value - null for an answer given as nothing
 * @property {string} type - STRING, DATE, INT, NUMBER or BOOL
 */

/**
 * @typedef {object} SubmissionAnimal - an animal as its submission lists it
 * @property {string} animalId
 * @property {string} status
 */

/**
 * @typedef {object} Submission
 * @property {string} submissionId
 * @property {string} status
 * @property {string} createdDate
 * @property {SubmissionAnimal[]} animals - in the order they were last saved
 */

/**
 * @typedef {object} Animal - an animal's answers, as the BE4FE holds them
 * @property {string} animalId
 * @property {string} status
 * @property {DataItem[]} data
 */

/**
 * @typedef {object} AnimalSave
 * @property {string} cph - the holding, as 12/345/6789
 * @property {string} submissionId - the BE4FE's submission id
 * @property {string} animalId - the id to save the animal under
 * @property {string} [previousAnimalId] - the id the animal was saved under
 *   before, when it has had one
 * @property {string} status - the animal's status once saved
 * @property {DataItem[]} data - the animal's answers, replacing those held
 */

/**
 * @typedef {object} SubmissionClient - a service client for a BE4FE, with
 *   its submission endpoints as functions
 * @property {ServiceCall} get
 * @property {ServiceCall} post
 * @property {ServiceCall} put
 * @property {ServiceCall} patch
 * @property {ServiceCall} delete
 * @property {(holding: { cph: string }) => Promise<Submission>} startSubmission
 *   starts the holding's submission, or continues the one it has not sent.
 *   Deprecated: use getDraft and replaceDraft; removed when the BE4FEs stop
 *   serving start
 * @property {(holding: { cph: string }) => Promise<Submission | null>} getDraft
 *   the user's open draft on the holding, with its createdDate, or null when
 *   there is none; never creates one
 * @property {(holding: { cph: string }) => Promise<Submission>} replaceDraft
 *   deletes every draft the user has on the holding and answers a new empty
 *   one
 * @property {(key: SubmissionKey) => Promise<Submission>} getSubmission
 * @property {(key: SubmissionKey) => Promise<void>} submit - sends the
 *   submission; the BE4FE keeps it unsent if it cannot
 * @property {(key: AnimalKey) => Promise<Animal>} getAnimal
 * @property {(animal: AnimalSave) => Promise<void>} saveAnimal - replaces
 *   the animal, adding it to the submission on its first save; an animal
 *   saved under another id than before is taken out from under the old one
 * @property {(key: AnimalKey) => Promise<void>} removeAnimal - takes the
 *   animal out of the submission; one already gone is left gone
 */

// The request-context key the signed-in user's hub token is kept under
const USER_TOKEN = 'user_token'

/**
 * Something the BE4FE does not hold is something that does not exist.
 * @template T
 * @param {Promise<T>} call - a call to the BE4FE
 * @returns {Promise<T>} its answer
 * @throws {Boom.Boom} not found, for a call the BE4FE answers not found
 */
async function notFoundAsBoom(call) {
  try {
    return await call
  } catch (error) {
    if (error.statusCode === NOT_FOUND) {
      throw Object.assign(Boom.notFound(), { cause: error })
    }

    throw error
  }
}

/**
 * @returns {object} the signed-in user's hub token as a header, when the
 *   request context holds one, so the BE4FE can tell users apart. Read on
 *   each call.
 */
function userTokenHeader() {
  const token = requestContext.get(USER_TOKEN)

  return token ? { [JWT_ASSERTION_HEADER]: token } : {}
}

/**
 * @param {object} payload - a submission as the BE4FE answers it
 * @returns {Submission}
 */
function toSubmission(payload) {
  return {
    submissionId: payload['submission-id'],
    status: payload.status,
    createdDate: payload['created-date'],
    animals: (payload.animals ?? []).map((animal) => ({
      animalId: animal['animal-id'],
      status: animal.status
    }))
  }
}

/**
 * @typedef {Omit<ServiceClientOptions, 'defaultHeaders'> & { pathPrefix?: string }} SubmissionClientOptions
 *   The client sends its own default headers, so it takes none.
 *   pathPrefix: one path segment put before submission/ in the path of every
 *   submission function, for a BE4FE that serves more than one set of
 *   submission endpoints (off gives off/submission/...). The plain verbs are
 *   not prefixed.
 */

/**
 * The submission endpoints every BE4FE built on the shared submissions SDK
 * serves: a holding's unsent submission and the animals in it. The BE4FE
 * stores whatever it is given, so validate before a save. A submission or
 * animal the BE4FE does not hold under the holding is thrown as a Boom not
 * found; the BE4FE answers the two alike.
 *
 * It is a service client for the BE4FE, taking the same options but for
 * defaultHeaders, so the BE4FE's other endpoints are called through the
 * same client:
 *
 *   const be4fe = createSubmissionClient({ environment, serviceName })
 *   const { submissionId } = await be4fe.replaceDraft({ cph })
 *   const { payload } = await be4fe.get(`data/${cph}/ear-tags/unallocated`)
 *
 * The functions do not depend on `this`, so they can be passed around
 * freely.
 *
 * Every call, the plain verbs included, sends the signed-in user's hub token
 * from the request context in x-lis-jwt-assertion.
 * @param {SubmissionClientOptions} options - as createServiceClient takes
 *   them, and the path prefix if any
 * @returns {SubmissionClient}
 */
export function createSubmissionClient({ pathPrefix, ...options }) {
  const paths = createSubmissionPaths(pathPrefix)
  const service = createServiceClient({
    ...options,
    defaultHeaders: userTokenHeader
  })

  /** @type {SubmissionClient['removeAnimal']} */
  async function removeAnimal(key) {
    try {
      await notFoundAsBoom(service.delete(paths.animal(key)))
    } catch (error) {
      if (!Boom.isBoom(error, NOT_FOUND)) {
        throw error
      }
    }
  }

  return Object.freeze({
    ...service,

    async startSubmission({ cph }) {
      const { payload } = await notFoundAsBoom(service.get(paths.start(cph)))

      return toSubmission(payload)
    },

    async getDraft({ cph }) {
      const path = paths.draft(cph)

      try {
        const { payload } = await service.get(path)

        return toSubmission(payload)
      } catch (error) {
        if (error.statusCode === NOT_FOUND) {
          return null
        }

        throw error
      }
    },

    async replaceDraft({ cph }) {
      const { payload } = await service.post(paths.draft(cph), {})

      return toSubmission(payload)
    },

    async getSubmission(key) {
      const { payload } = await notFoundAsBoom(
        service.get(paths.submission(key))
      )

      return toSubmission(payload)
    },

    async submit(key) {
      await notFoundAsBoom(service.post(paths.submission(key), {}))
    },

    async getAnimal(key) {
      const { payload } = await notFoundAsBoom(service.get(paths.animal(key)))

      return {
        animalId: payload['animal-id'],
        status: payload.status,
        data: payload.data ?? []
      }
    },

    async saveAnimal({
      cph,
      submissionId,
      animalId,
      previousAnimalId,
      status,
      data
    }) {
      await notFoundAsBoom(
        service.post(paths.animal({ cph, submissionId, animalId }), {
          payload: { status, data }
        })
      )

      // One after the other: the BE4FE turns away a second write to a
      // submission that overlaps the first
      if (previousAnimalId && previousAnimalId !== animalId) {
        await removeAnimal({ cph, submissionId, animalId: previousAnimalId })
      }
    },

    removeAnimal
  })
}
