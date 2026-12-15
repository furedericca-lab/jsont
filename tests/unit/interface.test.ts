import { expect, test } from 'vitest'
import { inspect } from '../../src/app/inspect'
import { translator } from '../../src/ui/i18n'

test('recognizes JSON scalar roots without treating ordinary prose as a syntax error', () => {
  for (const source of [
    '0',
    ' -1.23e-4 ',
    'true',
    'false',
    'null',
    '"字符串"',
    '[1]',
    '{}',
  ]) {
    expect(inspect(source).kind).toBe('valid')
    expect(inspect(source, true).kind).toBe('valid')
  }
  for (const source of [
    '  ',
    '会议纪要',
    '2026-12-14 12:00',
    'ERROR: retry',
    '<p>hello</p>',
  ])
    expect(inspect(source).kind).toBe('text')
  expect(inspect('').kind).toBe('empty')
  for (const source of ['{"k":}', ' [1,', '"unterminated']) {
    expect(inspect(source).kind).toBe('invalid')
    expect(inspect(source, true).kind).toBe('text')
  }
})

test('Chinese diagnostics preserve precise line/column and unknown identifiers', () => {
  const t = translator()
  expect(t('Value Expected · 2:5')).toBe('缺少值 · 第 2 行，第 5 列')
  expect(t('Remote response failed: HTTP 403')).toBe('服务器返回 HTTP 403')
  expect(t('constructor')).toBe('constructor')
  expect(t('__proto__')).toBe('__proto__')
})
