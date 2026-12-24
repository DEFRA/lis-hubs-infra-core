import Boom from '@hapi/boom'

/** @import { AnimalKey, SubmissionKey } from './index.js' */

/**
 * @typedef {object} SubmissionPaths - the paths of a BE4FE's submission
 *   endpoints, under the path prefix if there is one
 * @property {(cph: string) => string} start - the path that starts the
 *   holding's submission
 * @property {(cph: string) => string} draft - the path of the user's open
 *   draft on the holding
 * @property {(key: SubmissionKey) => string} submission - the path of the
 *   submission, under its holding
 * @property {(key: AnimalKey) => string} animal - the path of the animal in
 *   its submission
 */

const CPH_PARTS = 3
// A segment a URL would resolve away, leaving the path of something else
const RELATIVE_SEGMENTS = new Set(['.', '..'])
// The segment after a holding that starts its submission
const START = 'start'
// The segment after a holding that is the user's open draft on it
const DRAFT = 'draft'
// The BE4FE routes these ahead of a submission id, so an id that is one of
// them would reach the other endpoint
const RESERVED_SEGMENTS = new Set([START, DRAFT])
// One path segment, as a path prefix must be
const PATH_PREFIX = /^[a-z0-9-]+$/

/**
 * @param {unknown} pathPrefix - the path prefix the client was given, if any
 * @returns {string} what goes before submission/ in the path of every
 *   submission function: nothing, or the prefix and a slash
 * @throws {TypeError} for a prefix that is not one path segment
 */
function prefixRoot(pathPrefix) {
  if (pathPrefix === undefined) {
    return ''
  }

  if (typeof pathPrefix !== 'string' || !PATH_PREFIX.test(pathPrefix)) {
    throw new TypeError(
      'pathPrefix must be one path segment of lower-case letters, digits and hyphens'
    )
  }

  return `${pathPrefix}/`
}

/**
 * @param {unknown} value - one part of a path
 * @returns {string} the part, encoded for a path
 * @throws {Boom.Boom} not found, for a part no path can hold: one that is
 *   not text, is empty, or would resolve to another path
 */
function segment(value) {
  if (
    typeof value !== 'string' ||
    value === '' ||
    RELATIVE_SEGMENTS.has(value)
  ) {
    throw Boom.notFound()
  }

  return encodeURIComponent(value)
}

/**
 * @param {string} cph - as 12/345/6789
 * @returns {string} the path of the holding's submissions, each part of the
 *   CPH encoded
 * @throws {Boom.Boom} not found, for a CPH that is not three parts
 */
function holdingPath(cph) {
  const parts = typeof cph === 'string' ? cph.split('/') : []

  if (parts.length !== CPH_PARTS) {
    throw Boom.notFound()
  }

  return `submission/${parts.map(segment).join('/')}`
}

/**
 * @param {SubmissionKey} key
 * @returns {string} the path of the submission, under its holding
 * @throws {Boom.Boom} not found, for an id that is the start or draft
 *   endpoint's own segment
 */
function submissionPath({ cph, submissionId }) {
  if (RESERVED_SEGMENTS.has(submissionId)) {
    throw Boom.notFound()
  }

  return `${holdingPath(cph)}/${segment(submissionId)}`
}

/**
 * @param {AnimalKey} key
 * @returns {string} the path of the animal in its submission
 */
function animalPath({ cph, submissionId, animalId }) {
  return `${submissionPath({ cph, submissionId })}/${segment(animalId)}`
}

/**
 * Each path throws a Boom not found for a CPH, submission id or animal id no
 * path can hold, since such a path would resolve to another endpoint.
 * @param {unknown} [pathPrefix] - one path segment put before submission/ in
 *   every path, for a BE4FE that serves more than one set of submission
 *   endpoints (off gives off/submission/...)
 * @returns {SubmissionPaths}
 * @throws {TypeError} for a prefix that is not one path segment
 */
export function createSubmissionPaths(pathPrefix) {
  const root = prefixRoot(pathPrefix)

  return Object.freeze({
    start: (cph) => `${root}${holdingPath(cph)}/${START}`,
    draft: (cph) => `${root}${holdingPath(cph)}/${DRAFT}`,
    submission: (key) => `${root}${submissionPath(key)}`,
    animal: (key) => `${root}${animalPath(key)}`
  })
}
