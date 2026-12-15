import { expect, test } from '@playwright/test'
import { brotliCompressSync } from 'node:zlib'
import { encodeFragment } from '../../src/io/share-format'

const source = '{\n  "sample": [1, 2],\n  "count": 2\n}'
const hash = encodeFragment(brotliCompressSync(source))

for (const theme of ['light', 'dark']) {
  test(`editor pairing, history, search and read-only folding in ${theme} mode`, async ({
    page,
  }) => {
    await page.addInitScript((theme) => {
      localStorage.setItem('jsont.preferences.v1', JSON.stringify({ theme, font: 14 }))
    }, theme)
    await page.goto('/' + hash)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(page.locator('main')).toContainText('sample')
    await page.getByRole('button', { name: '文本', exact: true }).click()
    const editor = page.locator('.cm-content')
    await expect(editor).toContainText('sample')
    await editor.focus()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('[')
    await expect(editor).toHaveText(/^\{.*\}\[\]$/s)
    await page.keyboard.press('Control+z')
    await expect(editor).toHaveText(/^\{.*\}$/s)
    await page.keyboard.press('Control+Alt+[')
    await expect(page.locator('.cm-foldPlaceholder')).toBeVisible()
    await page.keyboard.press('Control+Alt+]')
    await expect(editor).toContainText('sample')

    await page.keyboard.press('Control+f')
    await expect(page.getByRole('textbox', { name: '查找' })).toBeVisible()

    await page.goto('/embed/?view=text&theme=' + theme + hash)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(editor).toHaveAttribute('contenteditable', 'false')
    await expect(editor).toContainText('sample')
    await page.getByTitle('折叠此行').filter({ visible: true }).first().click()
    await expect(page.locator('.cm-foldPlaceholder')).toBeVisible()
    await page.locator('.cm-foldPlaceholder').click()
    await expect(editor).toContainText('sample')
  })
}
