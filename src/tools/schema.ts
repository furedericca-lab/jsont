import { Validator, type Schema } from '@cfworker/json-schema'
import meta from './vendor/draft-07.json'
import { preflightNumeric, requireJson } from '../json/syntax'
const metaValidator = new Validator(meta as Schema, '7', true)
const dialect = 'http://json-schema.org/draft-07/schema#'
function validateShape(s: unknown) {
  if (typeof s === 'boolean') return
  if (!s || typeof s !== 'object' || Array.isArray(s))
    throw Error('Invalid schema: expected an object or boolean.')
  const o = s as Record<string, unknown>
  if (Object.hasOwn(o, '$schema') && o.$schema !== dialect)
    throw Error('Invalid schema: only draft-07 is supported.')
  if (Object.hasOwn(o, '$id'))
    throw Error('Invalid schema: $id is not supported in this local validator.')
  if (
    Object.hasOwn(o, '$ref') &&
    (typeof o.$ref !== 'string' || !/^#(?:\/|$)/.test(o.$ref))
  )
    throw Error('Invalid schema: references must be local JSON pointers.')
  for (const k of [
    'properties',
    'patternProperties',
    'definitions',
    'dependencies',
  ]) {
    if (!Object.hasOwn(o, k)) continue
    const v = o[k]
    if (!v || typeof v !== 'object' || Array.isArray(v))
      throw Error('Invalid schema: ' + k + ' must be an object.')
    for (const p of Object.values(v)) {
      if (k === 'dependencies' && Array.isArray(p)) {
        if (p.some((x) => typeof x !== 'string'))
          throw Error('Invalid schema: invalid dependency.')
      } else validateShape(p)
    }
  }
  for (const k of [
    'additionalProperties',
    'additionalItems',
    'propertyNames',
    'contains',
    'not',
    'if',
    'then',
    'else',
  ]) {
    if (Object.hasOwn(o, k)) validateShape(o[k])
  }
  if (Object.hasOwn(o, 'items')) {
    const v = o.items
    if (Array.isArray(v)) {
      if (!v.length) throw Error('Invalid schema: items tuple cannot be empty.')
      v.forEach(validateShape)
    } else validateShape(v)
  }
  for (const k of ['allOf', 'anyOf', 'oneOf']) {
    if (!Object.hasOwn(o, k)) continue
    const v = o[k]
    if (!Array.isArray(v) || !v.length)
      throw Error('Invalid schema: invalid ' + k + '.')
    v.forEach(validateShape)
  }
  const validTypes = [
    'object',
    'array',
    'string',
    'integer',
    'number',
    'boolean',
    'null',
  ]
  if (Object.hasOwn(o, 'type')) {
    const a = Array.isArray(o.type) ? o.type : [o.type]
    if (
      !a.length ||
      a.some((t) => !validTypes.includes(t)) ||
      new Set(a).size !== a.length
    )
      throw Error('Invalid schema: invalid type.')
  }
  for (const k of [
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'multipleOf',
  ])
    if (
      Object.hasOwn(o, k) &&
      (typeof o[k] !== 'number' || (k === 'multipleOf' && o[k] <= 0))
    )
      throw Error('Invalid schema: invalid ' + k + '.')
  for (const k of [
    'minItems',
    'maxItems',
    'minLength',
    'maxLength',
    'minProperties',
    'maxProperties',
  ])
    if (
      Object.hasOwn(o, k) &&
      (typeof o[k] !== 'number' || !Number.isInteger(o[k]) || o[k] < 0)
    )
      throw Error('Invalid schema: invalid ' + k + '.')
  if (
    Object.hasOwn(o, 'required') &&
    (!Array.isArray(o.required) ||
      o.required.some((v) => typeof v !== 'string') ||
      new Set(o.required).size !== o.required.length)
  )
    throw Error('Invalid schema: invalid required.')
  if (Object.hasOwn(o, 'enum') && (!Array.isArray(o.enum) || !o.enum.length))
    throw Error('Invalid schema: invalid enum.')
  for (const k of ['pattern', 'format'])
    if (Object.hasOwn(o, k) && typeof o[k] !== 'string')
      throw Error('Invalid schema: invalid ' + k + '.')
  if (typeof o.pattern === 'string') {
    try {
      new RegExp(o.pattern, 'u')
    } catch {
      throw Error('Invalid schema: malformed pattern.')
    }
  }
}
const safe = (text: string) =>
  JSON.parse(text, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.assign(Object.create(null), v)
      : v,
  )
export function validateSchema(source: string, schemaText: string) {
  let schema: Schema | boolean
  try {
    preflightNumeric(schemaText, requireJson(schemaText))
    schema = safe(schemaText)
    validateShape(schema)
    const shape = metaValidator.validate(schema)
    if (!shape.valid) {
      const loc = shape.errors[0]?.instanceLocation
      throw Error(
        'Invalid schema: malformed draft-07 keyword' +
          (loc ? ' at ' + loc : '.'),
      )
    }
  } catch (e) {
    const m = (e as Error).message
    throw Error(m.startsWith('Invalid schema') ? m : 'Invalid schema: ' + m)
  }
  preflightNumeric(source, requireJson(source))
  try {
    const r = new Validator(schema, '7', false).validate(safe(source))
    return JSON.stringify(
      {
        valid: r.valid,
        errors: r.errors.map(
          ({ instanceLocation, keyword, keywordLocation }) => ({
            instanceLocation,
            keyword,
            keywordLocation,
          }),
        ),
      },
      null,
      2,
    )
  } catch {
    throw Error(
      'Invalid schema: reference cannot be resolved or a keyword is malformed.',
    )
  }
}
