import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { brotliCompressSync } from 'node:zlib'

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
