import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { brotliCompressSync } from 'node:zlib'
import { shareExamples } from '../unit/share-examples'

test('a UTF-8 text file shares without wrapping and reopens in a clean browser', async ({
  page,
  browser,
}) => {
  const source = '部署记录 🚀\r\n  <b>保留原样</b>\r\nerror: retry=2\r\n\r\n'
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'deploy.log.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(source),
  })
  const editor = page.locator('.cm-content')
  await expect(editor).toContainText('部署记录')
  await expect(editor.locator('b')).toHaveCount(0)

  await page.getByRole('button', { name: '分享', exact: true }).click()
  const panel = page.getByRole('dialog')
  await panel.getByRole('button', { name: '生成链接' }).click()
  const result = panel.getByRole('textbox', { name: '结果', exact: true })
  await expect(result).toHaveValue(/#.+/)
  const url = new URL(await result.inputValue())
  expect(url.search).toBe('')
  expect(url.hash).not.toContain('部署记录')
  await expect(editor).toContainText('<b>保留原样</b>')

  const recipient = await browser.newContext({ locale: 'en-US' })
  try {
    const received = await recipient.newPage()
    await received.goto(url.href)
    await expect(received.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const lines = received.locator('.cm-content .cm-line')
    const visualText = source.replaceAll('\r\n', '\n')
    await expect(lines).toHaveCount(visualText.split('\n').length)
    expect((await lines.allTextContents()).join('\n')).toBe(visualText)
    await expect(received.locator('.cm-content b')).toHaveCount(0)
    await received.reload()
    await expect(received.locator('.cm-content')).toContainText('error: retry=2')

    const embed = new URL('./embed/?lang=en&view=tree', url)
    embed.hash = url.hash
    await received.goto(embed.href)
    await expect(received.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(received.locator('.cm-content')).toContainText('error: retry=2')
    const pendingDownload = received.waitForEvent('download')
    await received.getByRole('button', { name: '下载', exact: true }).click()
    const download = await pendingDownload
    expect(download.suggestedFilename()).toMatch(/\.txt$/)
    expect(await readFile(await download.path(), 'utf8')).toBe(source)
  } finally {
    await recipient.close()
  }
})

test('published v2 text links open as text even when they look like JSON', async ({ page }) => {
  const source = '{invalid JSON but valid plain text}\n第二行'
  const legacyHash = '#s=v2.tu.' + brotliCompressSync(source).toString('base64url')
  await page.goto('/' + legacyHash)
  await expect(page.locator('.cm-content')).toContainText(source.split('\n')[0])
  await expect(page.getByRole('status')).toContainText('纯文本')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.goto('/embed/?view=tree' + legacyHash)
  await expect(page.locator('.cm-content')).toContainText('第二行')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('retired v3 dictionary encodings still open for a fresh recipient', async ({ page }) => {
  const examples = [
    ['#s=v3.c.CwKAqq-ssYED', '一个用户需要文件。'],
    ['#s=v3.e.iwaAgImRc2FtcGxlCmBgYAoD', 'npm install sample'],
  ]
  for (const base of ['/', '/embed/']) {
    for (const [hash, text] of examples) {
      await page.goto(base + hash)
      await expect(page.locator('.cm-content')).toContainText(text)
      await expect(page.getByRole('alert')).toHaveCount(0)
    }
  }
})

test('v4 Chinese JSON stays structured; both retired v2 wide modes still open', async ({ page, browser }) => {
  const source = JSON.stringify({ 说明: shareExamples().zh })
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from(source),
  })
  await expect(page.getByRole('status')).toContainText('有效 JSON')
  await page.getByRole('button', { name: '分享', exact: true }).click()
  const panel = page.getByRole('dialog')
  await panel.getByRole('button', { name: '生成链接', exact: true }).click()
  const result = panel.getByRole('textbox', { name: '结果', exact: true })
  await expect(result).toHaveValue(/#s=v4\.j\./)
  const link = new URL(await result.inputValue())
  const wide = (s: string) => brotliCompressSync(Buffer.from(s, 'utf16le')).toString('base64url')
  const recipient = await browser.newContext()
  try {
    const opened = await recipient.newPage()
    for (const hash of [link.hash, '#s=v2.jw.' + wide(source)]) {
      await opened.goto(new URL('/' + hash, link).href)
      await expect(opened.getByRole('status')).toContainText('有效 JSON')
      await opened.goto(new URL('/embed/' + hash, link).href)
      const pending = opened.waitForEvent('download')
      await opened.getByRole('button', { name: '下载', exact: true }).click()
      const download = await pending
      expect(download.suggestedFilename()).toMatch(/\.json$/)
      expect(await readFile(await download.path(), 'utf8')).toBe(source)
    }
    await opened.goto(new URL('/#s=v2.tw.' + wide('旧版宽字符文本'), link).href)
    await expect(opened.locator('.cm-content')).toContainText('旧版宽字符文本')
  } finally {
    await recipient.close()
  }
})

for (const { key, tag } of [{ key: 'zh', tag: 'c' }, { key: 'install', tag: 'e' }] as const) {
  test(`v4 ${key} dictionary creates a smaller link and round-trips it in both readers`, async ({ page, browser }) => {
    const source = shareExamples()[key]
    await page.goto('/')
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'readme.md', mimeType: 'text/plain', buffer: Buffer.from(source),
    })
    await expect(page.locator('.cm-content')).toContainText(source.split('\n')[0])
    await page.getByRole('button', { name: '分享', exact: true }).click()
    const panel = page.getByRole('dialog')
    await panel.getByRole('button', { name: '生成链接', exact: true }).click()
    const result = panel.getByRole('textbox', { name: '结果', exact: true })
    await expect(result).toHaveValue(new RegExp(`#s=v4\\.${tag}\\.`))
    const link = new URL(await result.inputValue())
    const baseline = '#s=v2.tu.' + brotliCompressSync(source).toString('base64url')
    expect(link.hash.length * 100).toBeLessThanOrEqual(baseline.length * 97)
    const recipient = await browser.newContext()
    try {
      for (const path of ['/', '/embed/']) {
        const opened = await recipient.newPage()
        await opened.goto(new URL(path + link.hash, link).href)
        const pending = opened.waitForEvent('download')
        await opened.getByRole('button', { name: '下载', exact: true }).click()
        expect(await readFile(await (await pending).path(), 'utf8')).toBe(source)
        await opened.close()
      }
    } finally {
      await recipient.close()
    }
  })
}

test('v3 shares a UUID-heavy JSON document below the link limit and restores exact source', async ({ page, browser }) => {
  const source = JSON.stringify(
    Array.from({ length: 315 }, (_, i) =>
      createHash('sha256').update('uuid-' + (i + 1000)).digest('hex').slice(0, 32)
        .replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5'),
    ),
  )
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'scene-ids.json',
    mimeType: 'application/json',
    buffer: Buffer.from(source),
  })
  await expect(page.getByRole('status')).toContainText('有效 JSON')
  await page.getByRole('button', { name: '分享', exact: true }).click()
  const panel = page.getByRole('dialog')
  await panel.getByRole('button', { name: '生成链接', exact: true }).click()
  const result = panel.getByRole('textbox', { name: '结果', exact: true })
  await expect(result).toHaveValue(/#s=v3\./)
  const url = new URL(await result.inputValue())
  expect(url.hash.length).toBeLessThanOrEqual(8000)
  const recipient = await browser.newContext()
  try {
    const received = await recipient.newPage()
    await received.goto(url.href)
    await expect(received.getByRole('status')).toContainText('有效 JSON')
    const pending = received.waitForEvent('download')
    await received.getByRole('button', { name: '下载', exact: true }).click()
    expect(await readFile(await (await pending).path(), 'utf8')).toBe(source)
  } finally {
    await recipient.close()
  }
})
