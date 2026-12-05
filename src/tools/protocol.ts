export const engines = [
  'JS Function',
  'JMESPath',
  'JSONPath',
  'JQ Cmd',
] as const
export type Engine = (typeof engines)[number]
export type Job = {
  id: string
  revision: number
  source: string
  query: string
  engine: Engine | 'Schema'
}
export type Reply =
  | { id: string; revision: number; ok: true; text: string }
  | { id: string; revision: number; ok: false; error: string }
export type QueryRequest = { job: Job } | { execute: true }
export type QueryResponse = { id: string; revision: number; ready: true } | Reply
export const examples: Record<Engine, string> = {
  'JS Function': 'data.rows.map(r => r.n)',
  JMESPath: 'rows[].n',
  JSONPath: '$.rows[*].n',
  'JQ Cmd': '[.rows[].n]',
}
export const MAX_RESULT = 1024 * 1024,
  MAX_ROWS = 10000
