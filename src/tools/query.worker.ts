import { preflightNumeric, requireJson, utf8 } from '../json/syntax'
import { format } from '../json/format'
import { MAX_RESULT, MAX_ROWS, type Job, type Reply } from './protocol'
function checkResult(text: string) {
  if (typeof text !== 'string' || utf8(text) > MAX_RESULT)
    throw Error('Query output exceeds 1 MiB.')
  const data: unknown = JSON.parse(text)
  const stack = [data]
  let n = 0
  while (stack.length) {
    const v = stack.pop()
    if (v && typeof v === 'object') {
      for (const child of Object.values(v)) {
        if (++n > MAX_ROWS) throw Error('Query output exceeds 10,000 entries.')
        stack.push(child)
      }
    }
  }
  const output = format(text, '  ')
  if (utf8(output) > MAX_RESULT) throw Error('Query output exceeds 1 MiB.')
  return output
}
const replacer = (_k: string, value: unknown) => {
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value)) ||
      Object.is(value, -0))
  )
    throw Error('Result contains an unrepresentable number.')
  if (value === undefined) throw Error('Result is not JSON.')
  return value
}
async function compute({ source, query, engine }: Job) {
  if (engine === 'Schema')
    return checkResult(
      await import('./schema').then((m) => m.validateSchema(source, query)),
    )
  if (utf8(query) > 64 * 1024) throw Error('Query exceeds 64 KiB.')
  preflightNumeric(source, requireJson(source))
  if (engine === 'JS Function') {
    const [
      { newQuickJSWASMModuleFromVariant, newVariant },
      { default: release },
      { default: wasmLocation },
    ] = await Promise.all([
      import('quickjs-emscripten-core'),
      import('@jitl/quickjs-wasmfile-release-sync'),
      import('@jitl/quickjs-wasmfile-release-sync/wasm?url'),
    ])
    const vm = (
      await newQuickJSWASMModuleFromVariant(
        newVariant(release, { wasmLocation }),
      )
    ).newContext()
    vm.runtime.setMemoryLimit(48 * 1024 * 1024)
    vm.runtime.setMaxStackSize(512 * 1024)
    const deadline = Date.now() + 1350
    vm.runtime.setInterruptHandler(() => Date.now() > deadline)
    try {
      const js =
        '(function(){ "use strict"; const parse=JSON.parse,stringify=JSON.stringify,finite=Number.isFinite,integer=Number.isInteger,safe=Number.isSafeInteger,is=Object.is; const data=parse(' +
        JSON.stringify(source) +
        '); const r=(' +
        query +
        '\n); return stringify(typeof r==="function"?r(data):r,(k,v)=>{if(v===undefined||typeof v==="function"||typeof v==="symbol"||(typeof v==="number"&&(!finite(v)||(integer(v)&&!safe(v))||is(v,-0))))throw Error("Non-JSON result");return v})})()'
      const result = vm.evalCode(js, 'query.js', { type: 'global' })
      if (result.error) {
        const e = vm.dump(result.error) as { message?: string }
        result.error.dispose()
        throw Error(
          e.message === 'interrupted'
            ? 'Query timed out.'
            : 'Invalid, interrupted, or non-JSON JS query.',
        )
      }
      const value =
        vm.typeof(result.value) === 'string'
          ? vm.getString(result.value)
          : undefined
      result.value.dispose()
      if (value === undefined) throw Error('Result is not JSON.')
      return checkResult(value)
    } finally {
      vm.dispose()
    }
  }
  if (engine === 'JQ Cmd') {
    const [{ loadJq }, { default: wasmURL }] = await Promise.all([
      import('jq-wasm'),
      import('jq-wasm/jq.wasm?url'),
    ])
    const jq = await loadJq({ wasmURL })
    const result = jq.raw(source, query, ['-c'])
    if (result.exitCode !== 0)
      throw Error('Invalid jq filter or unsupported jq operation.')
    if (utf8(result.stdout) > MAX_RESULT)
      throw Error('Query output exceeds 1 MiB.')
    const rows = result.stdout.trim().split('\n').filter(Boolean)
    if (rows.length > MAX_ROWS) throw Error('Query output exceeds 10,000 rows.')
    return checkResult(rows.length === 1 ? rows[0] : '[' + rows.join(',') + ']')
  }
  const data = JSON.parse(source, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.assign(Object.create(null), v)
      : v,
  )
  let value: unknown
  try {
    if (engine === 'JMESPath') {
      const { search } = await import('@jmespath-community/jmespath')
      value = search(data, query)
    } else {
      const { JSONPath } = await import('jsonpath-plus')
      value = JSONPath({ path: query, json: data, eval: false })
    }
  } catch {
    throw Error(
      engine === 'JSONPath'
        ? 'Invalid JSONPath or disabled script filter.'
        : 'Invalid JMESPath selector.',
    )
  }
  return checkResult(JSON.stringify(value, replacer))
}
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  let reply: Reply
  const { id, revision } = data
  try {
    reply = { id, revision, ok: true, text: await compute(data) }
  } catch (e) {
    reply = {
      id,
      revision,
      ok: false,
      error: e instanceof Error ? e.message.slice(0, 260) : 'Tool failed.',
    }
  }
  self.postMessage(reply)
}
