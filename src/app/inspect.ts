import { MAX_BYTES, parse, utf8, type Parsed } from '../json/syntax'

export type Inspection = Parsed | { kind: 'text' }

// Avoid running the JSON parser over ordinary prose or large logs. Check JSON
// scalar roots too: a standalone false, 42 or quoted string is valid JSON.
export function inspect(source: string, textHint = false): Inspection {
  if (!source.length) return { kind: 'empty' }
  if (source.length > MAX_BYTES / 3 && utf8(source) > MAX_BYTES)
    return { kind: 'invalid', error: 'Document exceeds 5 MiB.', offset: 0 }
  const structural = /^\s*[\[{"]/.test(source)
  const scalar =
    /^\s*(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*$/.test(source)
  if (!structural && !scalar) return { kind: 'text' }
  const parsed = parse(source)
  if (parsed.kind === 'valid' || !textHint) return parsed
  return { kind: 'text' }
}
