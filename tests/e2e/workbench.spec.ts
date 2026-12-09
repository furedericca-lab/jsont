import { test, expect, type Page, type Locator } from '@playwright/test'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { basename } from 'node:path'
import { examples, engines } from '../../src/tools/protocol'
import { brotliCompressSync } from 'node:zlib'
import { encodeFragment } from '../../src/io/share-format'
const fragment = (source: string) =>
  encodeFragment(brotliCompressSync(Buffer.from(source)))
const fixture =
  '{\n  "message": "hello",\n  "rows": [{"n": 42}, {"n": 9}],\n  "ok": true\n}'
const origin = 'http://127.0.0.1:4178'
test.beforeAll(async () => {
  await mkdir('output', { recursive: true })
})
const button = (p: Page | Locator, name: string) =>
  p.getByRole('button', { name, exact: true })
const dialog = (p: Page) => p.getByRole('dialog')
const code = (p: Page) => p.locator('.cm-content')
async function visit(p: Page) {
  await p.goto('/')
  await expect(button(p, 'Open sample')).toBeVisible()
}
async function sample(p: Page) {
  await visit(p)
  await button(p, 'Open sample').click()
}
async function more(p: Page, name: string) {
  await button(p, 'More tools').click()
  await button(dialog(p), name).click()
}
async function close(p: Page) {
  await p.keyboard.press('Escape')
  await expect(dialog(p)).toHaveCount(0)
}
async function fill(p: Page, value: string) {
  await button(p, 'Text').click()
  await code(p).focus()
  await p.keyboard.press('Control+a')
  await code(p).evaluate((el, v) => {
    const d = new DataTransfer()
    d.setData('text/plain', v)
    el.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: d,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, value)
}
async function save(p: Page, name: string) {
  await button(p, 'Save').click()
  await dialog(p).getByRole('textbox', { name: 'File name' }).fill(name)
  await button(dialog(p), 'Confirm').click()
  await expect(dialog(p)).toHaveCount(0)
}
async function toolResult(p: Page) {
  const loc = dialog(p).getByRole('textbox', { name: 'Result', exact: true })
  await expect(loc).toBeVisible()
  return loc
}
async function upload(p: Page, name: string, buffer: Buffer) {
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
}
test('F01: tabs switch independently, rename and guard closing dirty source', async ({
  page: p,
}) => {
  await sample(p)
  await button(p, 'New tab').click()
  await fill(p, '{"beta":2}')
  await button(p, 'Document tabs').click()
  await button(dialog(p), 'Rename tab').last().click()
  await dialog(p).getByRole('textbox').fill('B')
  await button(dialog(p), 'Confirm').click()
  await expect(button(p, 'Document tabs')).toContainText('B')
  await button(p, 'Document tabs').click()
  await button(dialog(p), 'Untitled •').click()
  await expect(
    p.getByRole('button', { name: 'Select node message' }),
  ).toBeVisible()
  await button(p, 'Document tabs').click()
  await button(dialog(p), 'B •').click()
  await expect(code(p)).toHaveText('{"beta":2}')
  for (let i = 0; i < 2; i++) {
    await button(p, 'Document tabs').click()
    await button(dialog(p), 'Close tab').last().click()
    await expect(dialog(p)).toContainText('unsaved edits')
    await button(dialog(p), 'Confirm').click()
  }
  await expect(button(p, 'Open sample')).toBeVisible()
})
test('F02: paste, keep invalid text, import BOM and fail without replacing document', async ({
  page: p,
}) => {
  await visit(p)
  await p.evaluate(() => {
    const d = new DataTransfer()
    d.setData('text/plain', '{"paste":7}')
    document.querySelector('main')?.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: d,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  await expect(button(p, 'Select node paste')).toBeVisible()
  await fill(p, '{\n"a":}')
  await expect(p.getByRole('alert')).toContainText('2:5')
  await expect(code(p)).toContainText('"a":}')
  await upload(p, 'bom.json', Buffer.from('\ufeff{"bom":true}'))
  await expect(button(p, 'Select node bom')).toBeVisible()
  await upload(p, 'binary.json', Buffer.from([255, 0]))
  await expect(p.getByRole('status')).toContainText('UTF-8')
  await expect(button(p, 'Select node bom')).toBeVisible()
  await upload(p, 'oversize.json', Buffer.alloc(5 * 1024 * 1024 + 1))
  await expect(p.getByRole('status')).toContainText('5 MiB')
  await p.locator('main').evaluate((el) => {
    const x = new DataTransfer()
    x.items.add(new File(['{"drop":9}'], 'drop.json'))
    el.dispatchEvent(
      new DragEvent('drop', {
        dataTransfer: x,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  await expect(button(p, 'Select node drop')).toBeVisible()
})
test('F02/F14: HTTPS import makes one credential-free request only after confirmation', async ({
  page: p,
}) => {
  await sample(p)
  const requests: string[] = []
  await p.route('https://fixture.invalid/**', async (route) => {
    requests.push(route.request().url())
    expect(route.request().headers()['cookie']).toBeUndefined()
    expect(route.request().headers()['authorization']).toBeUndefined()
    if (route.request().url().endsWith('/redirect'))
      return route.fulfill({
        status: 302,
        headers: {
          location: 'https://fixture.invalid/must-not-follow',
          'access-control-allow-origin': '*',
        },
      })
    if (route.request().url().endsWith('/blocked')) return route.abort('failed')
    return route.fulfill({
      status: 200,
      body: '{"networkFixture":true}',
      headers: {
        'access-control-allow-origin': '*',
        'content-type': 'application/json',
      },
    })
  })
  async function fetchForm(s: string) {
    await more(p, 'HTTPS import')
    await dialog(p).getByLabel('HTTPS URL').fill(s)
    await button(dialog(p), 'Confirm').click()
  }
  await fetchForm('https://fixture.invalid/ok')
  await expect(dialog(p)).toContainText('https://fixture.invalid')
  expect(requests).toEqual([])
  await button(dialog(p), 'Confirm').click()
  await expect(button(p, 'Select node networkFixture')).toBeVisible()
  expect(requests).toEqual(['https://fixture.invalid/ok'])
  for (const failure of ['redirect', 'blocked']) {
    await fetchForm('https://fixture.invalid/' + failure)
    await button(dialog(p), 'Confirm').click()
    await expect(dialog(p).getByRole('alert')).toContainText('CORS')
    await close(p)
    await expect(button(p, 'Select node networkFixture')).toBeVisible()
  }
  expect(requests).toEqual([
    'https://fixture.invalid/ok',
    'https://fixture.invalid/redirect',
    'https://fixture.invalid/blocked',
  ])
})
test('F03: IndexedDB saves and renames; transient drafts do not survive and raw export is explicit', async ({
  page: p,
}) => {
  await sample(p)
  await save(p, 'Stored')
  await expect(p.locator('.footer-status')).toHaveText('Valid JSON')
  await more(p, 'Save as')
  await dialog(p).getByLabel('File name').fill('Second')
  await button(dialog(p), 'Confirm').click()
  await button(p, 'New tab').click()
  await fill(p, '{"unsaved":1}')
  await p.reload()
  await expect(button(p, 'Open sample')).toBeVisible()
  await button(p, 'Local files').click()
  await expect(button(dialog(p), 'Stored')).toBeVisible()
  const second = dialog(p)
    .getByRole('listitem')
    .filter({ has: button(p, 'Second') })
  await button(second, 'Rename').click()
  await dialog(p).getByLabel('File name').fill('Renamed')
  await button(dialog(p), 'Confirm').click()
  await button(dialog(p), 'Renamed').click()
  const dl = p.waitForEvent('download')
  await button(p, 'Download').click()
  const a = await dl
  expect(a.suggestedFilename()).toBe('Renamed.json')
  expect(await readFile((await a.path())!, 'utf8')).toBe(fixture)
  await fill(p, '{"raw":}')
  await button(p, 'Download').click()
  await expect(dialog(p)).toContainText('original text')
  const dr = p.waitForEvent('download')
  await button(dialog(p), 'Confirm').click()
  const raw = await dr
  expect(raw.suggestedFilename()).toBe('Renamed.txt')
  expect(await readFile((await raw.path())!, 'utf8')).toBe('{"raw":}')
  await button(p, 'Local files').click()
  await button(
    dialog(p)
      .getByRole('listitem')
      .filter({ has: button(p, 'Renamed') }),
    'Delete',
  ).click()
  await button(dialog(p), 'Confirm').click()
  await expect(button(dialog(p), 'Renamed')).toHaveCount(0)
})
test('F03/F04: denied storage and clipboard keep source and show useful fallback', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(Error('denied')) },
    })
    indexedDB.open = () => {
      throw Error('denied')
    }
  })
  await sample(p)
  await fill(p, '{"n":9007199254740993,"x":1,"x":2}')
  await more(p, 'Copy minified')
  await expect(dialog(p)).toHaveAccessibleName('Clipboard unavailable')
  await expect(dialog(p).getByRole('textbox')).toHaveValue(
    '{"n":9007199254740993,"x":1,"x":2}',
  )
  await close(p)
  await more(p, 'Copy escaped')
  expect(JSON.parse(await dialog(p).getByRole('textbox').inputValue())).toBe(
    '{"n":9007199254740993,"x":1,"x":2}',
  )
  await close(p)
  await button(p, 'Save').click()
  await button(dialog(p), 'Confirm').click()
  await expect(dialog(p).getByRole('alert')).toBeVisible()
  await close(p)
  await expect(code(p)).toHaveText('{"n":9007199254740993,"x":1,"x":2}')
  await more(p, 'Clear')
  await button(dialog(p), 'Cancel').click()
  await expect(code(p)).toHaveText('{"n":9007199254740993,"x":1,"x":2}')
  await more(p, 'Clear')
  await button(dialog(p), 'Confirm').click()
  await expect(code(p)).toHaveText('')
  await more(p, 'Undo')
  await expect(code(p)).toHaveText('{"n":9007199254740993,"x":1,"x":2}')
})
test('F06: double-click selection remains visible above the active line in both themes', async ({
  page: p,
}) => {
  await visit(p)
  await fill(p, '{\n  "repeatedWord": 1,\n  "other": "repeatedWord"\n}')
  for (const [theme, selectionColor, matchColor] of [
    ['light', 'rgb(192, 217, 255)', 'rgb(224, 244, 231)'],
    ['dark', 'rgb(49, 83, 117)', 'rgb(41, 67, 57)'],
  ]) {
    await button(p, 'Settings').click()
    await dialog(p).getByLabel('Theme').selectOption(theme)
    await close(p)
    await code(p).getByText('"repeatedWord"', { exact: true }).first().dblclick()
    await expect
      .poll(() => p.evaluate(() => window.getSelection()?.toString()))
      .toBe('repeatedWord')
    await expect(p.locator('.cm-selectionBackground')).toHaveCSS(
      'background-color',
      selectionColor,
    )
    await expect(p.locator('.cm-selectionMatch')).toHaveCSS(
      'background-color',
      matchColor,
    )
    const activeLineAlpha = await p
      .locator('.cm-line.cm-activeLine')
      .evaluate((line) => {
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.fillStyle = getComputedStyle(line).backgroundColor
        ctx.fillRect(0, 0, 1, 1)
        return ctx.getImageData(0, 0, 1, 1).data[3]
      })
    expect(activeLineAlpha).toBeLessThan(128)
  }
})
test('F05/F06: edit duplicate nodes, tree transactions, pointer navigation, table and primitive root', async ({
  page: p,
}) => {
  await sample(p)
  await fill(p, '{\n "a/~":1,\n "a/~":2,\n "rows":[{"n":3},true]\n}')
  await button(p, 'Tree').click()
  await button(p, 'Read only').click()
  await p.getByRole('button', { name: 'Edit a/~', exact: true }).last().click()
  await dialog(p).getByRole('combobox').selectOption('rename')
  await dialog(p).getByLabel('Member name').fill('renamed')
  await button(dialog(p), 'Confirm').click()
  await button(p, 'Select node a/~').click()
  await expect(p.locator('.view-head')).toContainText('$/a~1~0')
  await button(p, 'Edit $').click()
  await dialog(p).getByRole('combobox').selectOption('add')
  await dialog(p).getByLabel('Member name').fill('new')
  await dialog(p).getByLabel('JSON value').fill('true')
  await button(dialog(p), 'Confirm').click()
  await expect(button(p, 'Select node new')).toBeVisible()
  await button(p, 'Edit new').click()
  await dialog(p).getByRole('combobox').selectOption('remove')
  await button(dialog(p), 'Confirm').click()
  await expect(button(p, 'Select node new')).toHaveCount(0)
  await button(p, 'Undo').click()
  await expect(button(p, 'Select node new')).toBeVisible()
  await button(p, 'Column').click()
  await button(p, 'Select node renamed').click()
  await expect(p.locator('.nav-tree .path')).toHaveText('$/renamed')
  await expect(code(p)).toContainText('"renamed":2')
  await button(p, 'Table').click()
  await button(p, 'rows').click()
  await expect(
    p.getByRole('columnheader', { name: 'n', exact: true }),
  ).toBeVisible()
  await expect(p.getByRole('row').last()).toContainText('true')
  await fill(p, '42')
  await button(p, 'Table').click()
  await expect(p.getByRole('cell', { name: '42' })).toBeVisible()
})
test('F07–F09: formatting, local schema, structural diff, conversion', async ({
  page: p,
}) => {
  await sample(p)
  await more(p, 'Format')
  await dialog(p).getByLabel('Indent').selectOption('compact')
  await button(dialog(p), 'Preview').click()
  expect(JSON.parse(await (await toolResult(p)).inputValue()).rows[0].n).toBe(
    42,
  )
  await button(dialog(p), 'Apply').click()
  await button(p, 'Text').click()
  await expect(code(p)).toHaveText(
    '{"message":"hello","rows":[{"n":42},{"n":9}],"ok":true}',
  )
  await more(p, 'Validate')
  await button(dialog(p), 'Validate').click()
  await expect(await toolResult(p)).toHaveValue('Valid JSON')
  await dialog(p).getByLabel('Validation mode').selectOption('schema')
  await dialog(p)
    .getByRole('textbox', { name: 'JSON schema', exact: true })
    .fill('{"properties":{"ok":{"type":"boolean"}}}')
  await button(dialog(p), 'Validate').click()
  expect(JSON.parse(await (await toolResult(p)).inputValue()).valid).toBe(true)
  await dialog(p)
    .getByRole('textbox', { name: 'JSON schema', exact: true })
    .fill('{"$ref":"https://fixture.invalid/no"}')
  await button(dialog(p), 'Validate').click()
  await expect(dialog(p).getByRole('alert')).toContainText(
    'local JSON pointers',
  )
  await close(p)
  await more(p, 'Diff')
  await dialog(p)
    .getByRole('textbox', { name: 'Paste comparison JSON', exact: true })
    .fill('{"ok":false,"message":"hello","rows":[{"n":42},{"n":9}]}')
  await button(dialog(p), 'Compare').click()
  await expect(dialog(p)).toContainText('/ok')
  await close(p)
  await more(p, 'Convert')
  await dialog(p).getByLabel('Format output').selectOption('TypeScript')
  await button(dialog(p), 'Convert').click()
  await expect(await toolResult(p)).toHaveValue(/export type Root/)
  await close(p)
  await expect(code(p)).toHaveText(
    '{"message":"hello","rows":[{"n":42},{"n":9}],"ok":true}',
  )
})
for (const engine of engines)
  test(
    'F10: ' + engine + ' returns [42,9] on production under CSP',
    async ({ page: p }) => {
      if (engine === 'JQ Cmd') {
        await p.goto('/nested/')
        await button(p, 'Open sample').click()
      } else await sample(p)
      await button(p, 'Query').click()
      await dialog(p).getByLabel('Query engine').selectOption(engine)
      await expect(dialog(p).getByLabel('Query input')).toHaveValue(
        examples[engine],
      )
      await button(dialog(p), 'Run').click()
      await expect(await toolResult(p)).toHaveValue('[\n  42,\n  9\n]')
      await button(dialog(p), 'Use as new tab').click()
      await expect(p.locator('.active-tab')).toContainText('Query result')
    },
  )
for (const [engine, asset] of [
  ['JS Function', /\/assets\/emscripten-module-[\w-]+\.wasm$/],
  ['JQ Cmd', /\/assets\/jq-[\w-]+\.wasm$/],
] as const)
  test('F10 cold: ' + engine + ' runs after a slow first WASM transfer', async ({
    page: p,
    context,
  }) => {
    let hits = 0
    await context.route(asset, async (route) => {
      hits++
      await new Promise((resolve) => setTimeout(resolve, 2300))
      await route.continue()
    })
    await sample(p)
    await button(p, 'Query').click()
    await dialog(p).getByLabel('Query engine').selectOption(engine)
    await button(dialog(p), 'Run').click()
    await expect(await toolResult(p)).toHaveValue('[\n  42,\n  9\n]')
    expect(hits).toBeGreaterThan(0)
  })
test('F10: worker cannot access host, watchdog and explicit cancellation are effective', async ({
  page: p,
}) => {
  await sample(p)
  await button(p, 'Query').click()
  const box = dialog(p).getByLabel('Query input')
  await box.fill(
    '({window:typeof window,fetch:typeof fetch,storage:typeof localStorage,process:typeof process})',
  )
  await button(dialog(p), 'Run').click()
  expect(JSON.parse(await (await toolResult(p)).inputValue())).toEqual({
    window: 'undefined',
    fetch: 'undefined',
    storage: 'undefined',
    process: 'undefined',
  })
  await box.fill('(()=>{while(true){}})')
  const start = Date.now()
  await button(dialog(p), 'Run').click()
  await expect(dialog(p).getByRole('alert')).toContainText(
    /timed out|Time limit/,
  )
  const watchdogMs = Date.now() - start
  expect(watchdogMs).toBeLessThan(2500)
  await writeFile('output/query-watchdog.json', JSON.stringify({ watchdogMs }))
  await box.fill('(()=>{while(true){}})')
  await button(dialog(p), 'Run').click()
  await button(dialog(p), 'Cancel query').click()
  await expect(dialog(p).getByLabel('Result')).toHaveCount(0)
  await box.fill('data.rows[0].n')
  await button(dialog(p), 'Run').click()
  await expect(await toolResult(p)).toHaveValue('42')
  await box.fill('Array.from({length:10001},(_,i)=>i)')
  await button(dialog(p), 'Run').click()
  await expect(dialog(p).getByRole('alert')).toContainText('10,000')
  await box.fill('"x".repeat(1048577)')
  await button(dialog(p), 'Run').click()
  await expect(dialog(p).getByRole('alert')).toContainText('1 MiB')
  await box.fill('data.[')
  await button(dialog(p), 'Run').click()
  await expect(dialog(p).getByRole('alert')).toContainText('Invalid')
  await dialog(p).getByLabel('Query engine').selectOption('JSONPath')
  await box.fill('$[?(@.n === fetch("https://fixture.invalid"))]')
  await button(dialog(p), 'Run').click()
  await expect(dialog(p).getByRole('alert')).toContainText('disabled')
})
test('F11: Unicode link, malformed recovery, and separate cross-origin iframe embed at subpath', async ({
  browser,
  page: p,
}) => {
  await p.goto('/nested/')
  await fill(p, '{"a~/":"雪<script>bad()</script>"}')
  await more(p, 'Share')
  await button(dialog(p), 'Generate link').click()
  const url = await (await toolResult(p)).inputValue()
  expect(new URL(url).pathname).toBe('/nested/')
  expect(new URL(url).search).toBe('')
  expect(new URL(url).hash).toMatch(/^#s=v1\./)
  const ctx = await browser.newContext()
  const fresh = await ctx.newPage()
  await fresh.goto(url)
  await expect(fresh.locator('body')).toContainText('雪<script>bad()</script>')
  await expect(fresh.locator('main script')).toHaveCount(0)
  await ctx.close()
  await close(p)
  await more(p, 'Embed')
  await dialog(p).getByLabel('View').selectOption('text')
  await dialog(p).getByLabel('Theme').selectOption('dark')
  await dialog(p).getByLabel('Language').selectOption('zh')
  await button(dialog(p), 'Generate iframe').click()
  const iframe = await (await toolResult(p)).inputValue()
  expect(iframe).toContain('sandbox="allow-scripts allow-same-origin"')
  expect(iframe).toContain('/nested/embed/')
  const parent = await p.context().newPage()
  await parent.goto('http://127.0.0.1:4179/')
  await parent.setContent(iframe)
  await expect(
    parent.frameLocator('iframe').locator('.cm-content'),
  ).toContainText('雪<script>bad()</script>')
  await expect(parent.frameLocator('iframe').locator('html')).toHaveAttribute(
    'data-theme',
    'dark',
  )
  await expect(parent.frameLocator('iframe').locator('html')).toHaveAttribute(
    'lang',
    'zh-CN',
  )
  expect(
    await parent
      .locator('iframe')
      .evaluate((f) => (f as HTMLIFrameElement).contentDocument === null),
  ).toBe(true)
  await parent.close()
  await p.goto('/#s=v2.YQ')
  await expect(p.getByRole('status')).toContainText('Unsupported or oversized')
  await expect(button(p, 'Open sample')).toBeVisible()
  // The old uncompressed format also used v1; it must not be decoded as JSON.
  await p.goto('/?legacy=1#s=v1.e30')
  await expect(p.getByRole('status')).toContainText('share link')
  await expect(button(p, 'Open sample')).toBeVisible()
})
test('F11 cold: sharing and reading wait for a slow first Brotli transfer', async ({
  page: p,
  context,
}) => {
  let hits = 0
  await context.route(/\/assets\/brotli_wasm_bg-[\w-]+\.wasm$/, async (route) => {
    hits++
    await new Promise((resolve) => setTimeout(resolve, 5300))
    await route.continue()
  })
  await sample(p)
  await more(p, 'Share')
  await button(dialog(p), 'Generate link').click()
  const result = dialog(p).getByRole('textbox', { name: 'Result', exact: true })
  await expect(result).toBeVisible({ timeout: 12000 })
  const link = new URL(await result.inputValue())
  const reader = await context.newPage()
  await reader.goto('/embed/?view=tree' + link.hash)
  await expect(button(reader, 'Select node message')).toBeVisible({
    timeout: 12000,
  })
  expect(hits).toBeGreaterThanOrEqual(2)
})
test('F11: bounded Brotli output in the workbench and reader', async ({
  page: p,
}) => {
  const fixture = (bytes: number) =>
    JSON.stringify('boundary-' + 'x'.repeat(bytes - 11))
  await p.goto('/' + fragment(fixture(128 * 1024)))
  await expect(button(p, 'Document tabs')).toContainText('Shared document')
  await p.goto('/#s=v1.' + 'A'.repeat(7995))
  await expect(p.getByRole('status')).toContainText('Unsupported or oversized')
  for (const base of ['/', '/embed/']) {
    await p.goto(base + fragment(fixture(128 * 1024 + 1)))
    await expect(
      p.getByText('The shared JSON exceeds the 128 KiB limit.'),
    ).toBeVisible()
  }
})
test('F11: sharing checks UTF-8 bytes rather than character count', async ({
  page: p,
}) => {
  await visit(p)
  const atLimit = '雪'.repeat(43_690)
  for (const extra of ['', 'x']) {
    await fill(p, JSON.stringify(atLimit + extra))
    await more(p, 'Share')
    await button(dialog(p), 'Generate link').click()
    if (extra) {
      await expect(
        dialog(p).getByText(
          'This JSON is too large for a link. Export a file instead.',
        ),
      ).toBeVisible()
    } else {
      await expect(await toolResult(p)).toHaveValue(/#s=v1\./)
    }
    await close(p)
  }
})
test('F12/F13: diagram SVG and PNG are safe; mock stays local and settings persist', async ({
  page: p,
}) => {
  await sample(p)
  await fill(p, '{"<script>":"<&","list":[1,2]}')
  await more(p, 'Diagram')
  await button(dialog(p), 'Preview').click()
  await expect(
    dialog(p).getByRole('img', { name: 'JSON structure diagram' }),
  ).toBeVisible()
  const graph = dialog(p).getByRole('img', { name: 'JSON structure diagram' })
  const initialWidth = (await graph.boundingBox())!.width
  await button(dialog(p), 'Zoom in').click()
  expect((await graph.boundingBox())!.width).toBeGreaterThan(initialWidth)
  await button(dialog(p), 'Fit').click()
  await expect(graph).toHaveAttribute('style', 'width: 100%;')
  const sv = p.waitForEvent('download')
  await button(dialog(p), 'Download SVG').click()
  const s = await readFile((await (await sv).path())!, 'utf8')
  expect(s).toContain('&lt;script&gt;')
  expect(s).not.toContain('<script>')
  const pn = p.waitForEvent('download')
  await button(dialog(p), 'Download PNG').click()
  expect((await readFile((await (await pn).path())!)).subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  )
  await close(p)
  await more(p, 'Local mock')
  await button(dialog(p), 'Preview').click()
  expect(
    JSON.parse(await (await toolResult(p)).inputValue()).response.status,
  ).toBe(200)
  await dialog(p).getByLabel('Method').selectOption('POST')
  await button(dialog(p), 'Preview').click()
  expect(
    JSON.parse(await (await toolResult(p)).inputValue()).response.status,
  ).toBe(201)
  await expect(dialog(p)).toContainText('No URL')
  await close(p)
  await button(p, 'Settings').click()
  await dialog(p).getByLabel('Theme').selectOption('dark')
  await dialog(p).getByLabel('Font size').selectOption('18')
  await dialog(p).getByLabel('Language').selectOption('zh')
  await expect(dialog(p)).toHaveAccessibleName('设置')
  await expect(dialog(p).getByLabel('主题')).toHaveValue('dark')
  await expect(p.locator('.footer-status')).toHaveText('有效 JSON')
  await close(p)
  await p.reload()
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(p.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(p.locator('.workbench')).toHaveCSS('--doc-font', '18px')
  expect(
    await p.evaluate(() => {
      const css = getComputedStyle(document.documentElement)
      const rgb = (s: string) =>
        s
          .trim()
          .slice(1)
          .match(/../g)!
          .map((x) => parseInt(x, 16) / 255)
      const L = (s: string) =>
        rgb(s)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0)
      const base = L(css.getPropertyValue('--canvas'))
      return Math.min(
        ...[
          '--ink',
          '--muted',
          '--key',
          '--string',
          '--number',
          '--literal',
        ].map((v) => (L(css.getPropertyValue(v)) + 0.05) / (base + 0.05)),
      )
    }),
  ).toBeGreaterThan(4.5)
})
test('F11/F13: Chinese share warning is concise and settings storage errors are localized', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'jsont.preferences.v1') throw new Error('storage denied')
      return setItem.call(this, key, value)
    }
  })
  await sample(p)
  await button(p, 'Settings').click()
  await dialog(p).getByLabel('Language').selectOption('zh')
  await expect(p.locator('.footer-status')).toHaveText(
    '无法保存设置：浏览器存储已禁用或空间不足。',
  )
  await close(p)
  await button(p, '更多工具').click()
  await button(dialog(p), '分享').click()
  await expect(dialog(p).locator('.notice')).toHaveText(
    '任何获取链接的人均可阅读JSON；分享后不会到期且无法撤销。',
  )
})
test('F14: footer status stays aligned for empty, valid and invalid documents', async ({
  page: p,
}) => {
  const footer = p.locator('.statusbar')
  const status = footer.getByRole('status')
  const dot = status.locator('span').first()
  const checkStatus = async (label: string, color: string) => {
    await expect(status).toHaveText(label)
    await expect(status).toHaveAttribute('title', label)
    await expect(dot).toHaveCSS('background-color', color)
    const [row, text, icon] = await Promise.all(
      [footer, status, dot].map((element) => element.boundingBox()),
    )
    expect(icon).toMatchObject({ width: 6, height: 6 })
    expect(text!.height).toBeLessThanOrEqual(16)
    expect(
      Math.abs(icon!.y + icon!.height / 2 - (row!.y + row!.height / 2)),
    ).toBeLessThanOrEqual(1)
  }
  for (const width of [1440, 320]) {
    await p.setViewportSize({ width, height: 844 })
    await visit(p)
    await checkStatus('No document', 'rgb(82, 99, 117)')
    await button(p, 'Open sample').click()
    await checkStatus('Valid JSON', 'rgb(32, 114, 72)')
    await fill(p, '{"invalid":}')
    await checkStatus('Invalid JSON', 'rgb(163, 34, 50)')
  }
})
test('F14: breakpoint geometry, focus restoration, mobile reachability and screenshots', async ({
  page: p,
}) => {
  await mkdir('output/screens', { recursive: true })
  await p.setViewportSize({ width: 1440, height: 900 })
  await visit(p)
  for (const [cls, len, dimension] of [
    ['.topbar', 46, 'height'],
    ['.rail', 48, 'width'],
    ['.statusbar', 34, 'height'],
  ] as const)
    expect((await p.locator(cls).boundingBox())![dimension]).toBe(len)
  await p.screenshot({ path: 'output/screens/desktop-empty.png' })
  await button(p, 'Open sample').click()
  for (const name of ['Tree', 'Text', 'Column', 'Table']) {
    await button(p, name).click()
    if (name === 'Text' || name === 'Column')
      await expect(code(p)).toBeVisible()
    await p.screenshot({
      path: 'output/screens/desktop-' + name.toLowerCase() + '.png',
    })
  }
  for (const name of ['Query', 'Settings', 'Diff']) {
    if (name === 'Diff') await more(p, name)
    else await button(p, name).click()
    await expect(dialog(p)).toBeVisible()
    await dialog(p).locator('.panel-content').waitFor()
    if (name === 'Query') {
      await button(dialog(p), 'Run').click()
      await expect(await toolResult(p)).toHaveValue('[\n  42,\n  9\n]')
    }
    if (name === 'Diff') {
      await dialog(p)
        .getByRole('textbox', { name: 'Paste comparison JSON', exact: true })
        .fill(fixture.replace('true', 'false'))
      await button(dialog(p), 'Compare').click()
      await expect(dialog(p)).toContainText('/ok')
    }
    await p.screenshot({
      path: 'output/screens/desktop-' + name.toLowerCase() + '.png',
    })
    await close(p)
  }
  await fill(p, '{"bad":}')
  await expect(p.getByRole('alert')).toContainText('Value Expected')
  await p.screenshot({ path: 'output/screens/desktop-invalid.png' })
  const overflow = button(p, 'More tools')
  await overflow.focus()
  await p.keyboard.press('Enter')
  await expect(dialog(p)).toBeVisible()
  await close(p)
  await expect(overflow).toBeFocused()
  for (const width of [768, 540, 390, 320]) {
    await p.setViewportSize({ width, height: 844 })
    await visit(p)
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
      width,
    )
    if (width === 390)
      await p.screenshot({ path: 'output/screens/mobile-empty.png' })
    await button(p, 'Open sample').click()
    if (width === 390)
      await p.screenshot({ path: 'output/screens/mobile-tree.png' })
    await button(p, 'More tools').click()
    await expect(button(dialog(p), 'Open file')).toBeVisible()
    if (width === 390)
      await p.screenshot({ path: 'output/screens/mobile-overflow.png' })
    await button(dialog(p), 'Convert').click()
    await dialog(p).getByLabel('Format output').waitFor()
    if (width === 390)
      await p.screenshot({ path: 'output/screens/mobile-modal.png' })
    await close(p)
  }
})
test('E4: no off-origin cold or tool traffic, lazy budgets, bounded query and input responsiveness', async ({
  page: p,
  browser,
}) => {
  const req: { url: string; type: string }[] = []
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url())
    return u.origin === origin ? r.continue() : r.abort()
  })
  p.on('request', (r) => req.push({ url: r.url(), type: r.resourceType() }))
  await sample(p)
  await p.waitForLoadState('networkidle')
  const cold = req.slice()
  expect(
    cold.some(
      (r) =>
        r.url.endsWith('.wasm') ||
        r.url.includes('/text-') ||
        r.url.includes('query.worker'),
    ),
  ).toBe(false)
  async function bytes(resources: typeof req) {
    let js = 0,
      html = 0,
      raw = 0
    for (const url of new Set(resources.map((r) => r.url))) {
      const path = new URL(url).pathname
      if (path === '/' || path.startsWith('/assets/')) {
        const f =
          path === '/' ? 'dist/index.html' : 'dist/assets/' + basename(path)
        const b = await readFile(f)
        raw += b.length
        const n = gzipSync(b).length
        if (path === '/') html += n
        else js += n
      }
    }
    return { js, html, raw }
  }
  const b0 = await bytes(cold)
  expect(b0.js).toBeLessThanOrEqual(150 * 1024)
  expect(b0.html).toBeLessThanOrEqual(20 * 1024)
  await button(p, 'Text').click()
  await expect(code(p)).toBeVisible()
  await p.waitForLoadState('networkidle')
  const b1 = await bytes(req)
  await fill(
    p,
    JSON.stringify({
      rows: [{ n: 42 }, { n: 9 }],
      note: 'x'.repeat(1024 * 1024),
    }),
  )
  const t0 = Date.now()
  await code(p).press('End')
  await code(p).press('Space')
  expect(Date.now() - t0).toBeLessThan(1500)
  const typingMs = Date.now() - t0
  await button(p, 'Query').click()
  await button(dialog(p), 'Run').click()
  await expect(await toolResult(p)).toHaveValue('[\n  42,\n  9\n]')
  const b2 = await bytes(req)
  expect(req.every((r) => new URL(r.url).origin === origin)).toBe(true)
  await writeFile(
    'output/browser-budget.json',
    JSON.stringify(
      {
        browser: browser.version(),
        node: process.version,
        cold: b0,
        withEditor: b1,
        withFirstQuery: b2,
        firstEditorBytesGzip: b1.js - b0.js,
        firstJsQueryBytesGzip: b2.js - b1.js,
        typingMs,
        requests: req.map((r) => new URL(r.url).pathname),
      },
      null,
      2,
    ),
  )
})
test('Security: markup and prototype keys are inert and invalid share leaves storage untouched', async ({
  page: p,
}) => {
  const payload =
    '{"__proto__":{"polluted":true},"constructor":"<img src=x onerror=alert(1)>","a~/":9007199254740993}'
  await p.goto('/' + fragment(payload))
  await expect(p.locator('main')).toContainText('<img src=x onerror=alert(1)>')
  expect(
    await p.evaluate(() =>
      Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted'),
    ),
  ).toBe(false)
  expect(await p.locator('main img').count()).toBe(0)
  await more(p, 'Copy minified')
  await expect(p.getByRole('status').or(dialog(p))).not.toHaveCount(0)
})
test('F04–F06: all views and exact download preserve large numeric lexemes, duplicates, and Unicode', async ({
  page: p,
}) => {
  const value = '{"a/b~c":9007199254740993,"k":1,"k":2,"label":"测试 🧪"}'
  await visit(p)
  await button(p, 'Paste JSON').click()
  await dialog(p).getByRole('textbox', { name: 'Enter JSON' }).fill(value)
  await button(dialog(p), 'Confirm').click()
  await button(p, 'Select node a/b~c').click()
  await expect(p.locator('.path')).toHaveText('$/a~1b~0c')
  await expect(
    p.getByRole('button', { name: 'Select node k', exact: true }),
  ).toHaveCount(2)
  for (const name of ['Text', 'Column', 'Table', 'Tree'])
    await button(p, name).click()
  const file = p.waitForEvent('download')
  await button(p, 'Download').click()
  expect(await readFile((await (await file).path())!, 'utf8')).toBe(value)
})
test('F10: switching the source revision while a docked query is pending drops the old result', async ({
  page: p,
}) => {
  await sample(p)
  await button(p, 'Text').click()
  await expect(code(p)).toBeVisible()
  await button(p, 'Query').click()
  await dialog(p).getByLabel('Query input').fill('(()=>{while(true){}})')
  await button(dialog(p), 'Run').click()
  await fill(p, '{"rows":[{"n":8}]}')
  await expect(button(dialog(p), 'Run')).toBeEnabled()
  await expect(dialog(p).getByRole('alert')).toHaveCount(0)
  await dialog(p).getByLabel('Query input').fill('data.rows[0].n')
  await button(dialog(p), 'Run').click()
  await expect(await toolResult(p)).toHaveValue('8')
})
test('Developer Strict Mode remount leaves one editor and one worker per query', async ({
  page: p,
}) => {
  const devScript = p.waitForRequest('http://127.0.0.1:4177/@vite/client')
  await p.goto('http://127.0.0.1:4177/')
  await devScript
  await button(p, 'Open sample').click()
  for (const mode of ['Text', 'Tree', 'Column', 'Table', 'Text'])
    await button(p, mode).click()
  await expect(code(p)).toHaveCount(1)
  await fill(p, '{"rows":[{"n":42},{"n":9}]}')
  await expect(code(p)).toHaveText('{"rows":[{"n":42},{"n":9}]}')
  let workers = 0
  p.on('worker', () => workers++)
  await button(p, 'Query').click()
  for (const engine of engines) {
    await dialog(p).getByLabel('Query engine').selectOption(engine)
    await button(dialog(p), 'Run').click()
    await expect(await toolResult(p)).toHaveValue('[\n  42,\n  9\n]')
  }
  expect(workers).toBe(4)
})

test('F10 audit: JMESPath object truthiness, filters and prototype-like keys are handled as data', async ({
  page: p,
}) => {
  await sample(p)
  await button(p, 'Query').click()
  await dialog(p).getByLabel('Query engine').selectOption('JMESPath')
  const run = async (query: string) => {
    await dialog(p).getByLabel('Query input').fill(query)
    await button(dialog(p), 'Run').click()
    return JSON.parse(await (await toolResult(p)).inputValue()) as unknown
  }
  expect(await run('rows[0] || rows[1]')).toEqual({ n: 42 })
  expect(await run('rows[?@].n')).toEqual([42, 9])
  await close(p)
  await fill(
    p,
    '{"rows":[{},{"hasOwnProperty":0,"__proto__":{"marker":true},"constructor":12,"prototype":13}]}',
  )
  await button(p, 'Query').click()
  await dialog(p).getByLabel('Query engine').selectOption('JMESPath')
  const second = JSON.parse(
    '{"hasOwnProperty":0,"__proto__":{"marker":true},"constructor":12,"prototype":13}',
  )
  expect(await run('rows[0] || rows[1]')).toEqual(second)
  expect(await run('rows[?@]')).toEqual([second])
  expect(await run('rows[0].constructor')).toBeNull()
  expect(await run('rows[1]."__proto__".marker')).toBe(true)
  expect(
    await p.evaluate(() => Object.hasOwn(Object.prototype, 'marker')),
  ).toBe(false)
})

test('F09 audit: parsed XML preserves CR in text and CR/LF/Tab in attributes', async ({
  page: p,
}) => {
  await sample(p)
  await fill(
    p,
    JSON.stringify({ message: 'a\rb\nc\td', 'a\tb\nc\rd': 'sample' }),
  )
  await more(p, 'Convert')
  await dialog(p).getByLabel('Format output').selectOption('XML')
  await button(dialog(p), 'Convert').click()
  const xml = await (await toolResult(p)).inputValue()
  expect(
    await p.evaluate((xml) => {
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      return {
        error: doc.querySelector('parsererror')?.textContent ?? null,
        text: doc.querySelector('message')?.textContent,
        key: doc.querySelector('entry')?.getAttribute('key'),
      }
    }, xml),
  ).toEqual({ error: null, text: 'a\rb\nc\td', key: 'a\tb\nc\rd' })
})

test('F02 audit: cancel a pending HTTPS request without opening a tab or closing a later dialog', async ({
  page: p,
}) => {
  await sample(p)
  let allowReply!: () => void
  const reply = new Promise<void>((resolve) => {
    allowReply = resolve
  })
  let seen!: () => void
  const seenRequest = new Promise<void>((resolve) => {
    seen = resolve
  })
  let finished!: () => void
  const handlerFinished = new Promise<void>((resolve) => {
    finished = resolve
  })
  const url = 'https://fixture.invalid/delayed'
  await p.route(url, async (route) => {
    seen()
    await reply
    try {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"cancelled":true}',
        headers: { 'access-control-allow-origin': '*' },
      })
    } catch {
      /* the browser may have disposed of the intercepted request */
    } finally {
      finished()
    }
  })
  await more(p, 'HTTPS import')
  await dialog(p).getByLabel('HTTPS URL').fill(url)
  await button(dialog(p), 'Confirm').click()
  const aborted = p.waitForEvent('requestfailed', (r) => r.url() === url)
  await button(dialog(p), 'Confirm').click()
  await seenRequest
  await button(dialog(p), 'Cancel').click()
  await button(p, 'Settings').click()
  allowReply()
  await handlerFinished
  expect((await aborted).failure()?.errorText).toMatch(/ABORTED/)
  await expect(dialog(p)).toHaveAccessibleName('Settings')
  await close(p)
  await button(p, 'Document tabs').click()
  await expect(dialog(p).getByRole('listitem')).toHaveCount(1)
  await close(p)
  await expect(button(p, 'Select node message')).toBeVisible()
})

test('F06 audit: wide paths are found past 2,000 and limited previews are disclosed', async ({
  page: p,
}) => {
  await visit(p)
  const record = Object.fromEntries(
    Array.from({ length: 4010 }, (_, i) => ['field_' + (i + 1), i]),
  )
  await upload(p, 'wide.json', Buffer.from(JSON.stringify(record)))
  await button(p, 'Column').click()
  const lookup = p.getByRole('textbox', { name: 'Search paths' })
  await lookup.fill('field_2001')
  await expect(button(p, 'Select node field_2001')).toBeVisible()
  await button(p, 'Select node field_2001').click()
  await expect(p.locator('.nav-tree .path')).toHaveText('$/field_2001')
  await lookup.fill('field_4010')
  await expect(
    p.getByRole('status').filter({ hasText: 'first 4,000 nodes' }),
  ).toBeVisible()
  await expect(button(p, 'Select node field_4010')).toHaveCount(0)
  await upload(
    p,
    'table.json',
    Buffer.from(
      JSON.stringify([Object.fromEntries(Object.entries(record).slice(0, 40))]),
    ),
  )
  await button(p, 'Table').click()
  await expect(
    p.getByRole('status').filter({ hasText: 'limited to 24 columns' }),
  ).toBeVisible()
  await expect(
    p.getByRole('columnheader', { name: 'field_25', exact: true }),
  ).toHaveCount(0)
  await p
    .getByRole('rowheader')
    .getByRole('button', { name: '0', exact: true })
    .click()
  await expect(button(p, 'field_40')).toBeVisible()
})
