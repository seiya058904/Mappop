const { test, expect } = require('@playwright/test')
const fs = require('node:fs')

const base = process.env.MAPPOP_TEST_URL || 'http://127.0.0.1:8787'
const token = process.env.MAPPOP_API_TOKEN || (fs.existsSync('.dev.vars') ? fs.readFileSync('.dev.vars', 'utf8').match(/^MAPPOP_API_TOKEN\s*=\s*([^\r\n]+)/m)?.[1].trim().replace(/^(["'])(.*)\1$/, '$2') : '')
const node = (page, text) => page.locator('.smm-node').filter({ hasText: text }).first()
const toolbar = (page, text) => page.locator('.toolbarBtn').filter({ hasText: new RegExp(`^${text}$`) }).first()
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('SIMPLE_MIND_MAP_DATA')))

async function createMap(markdown) {
  const response = await fetch(`${base}/api/maps`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ markdown }) })
  expect(response.status).toBe(201)
  return response.json()
}
async function openEditor(page) {
  await page.goto('/')
  await expect(page.locator('.smm-node')).toHaveCount(10)
  await expect(page).toHaveTitle(/Mappop/)
  await page.waitForFunction(() => !document.querySelector('.el-loading-mask'))
}
async function editNode(page, text, replacement) {
  await node(page, text).dblclick()
  await page.locator('.ql-editor[contenteditable=true]').fill(replacement)
  await page.mouse.click(700, 860)
  await expect(node(page, replacement)).toBeVisible()
}

test('original editor: keyboard insertion, text editing, undo/redo and saved reload', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await openEditor(page)
  await node(page, 'Make room for ideas').click()
  await page.keyboard.press('Tab')
  await expect(page.locator('.smm-node')).toHaveCount(11)
  await page.locator('.ql-editor').fill('Keyboard branch 键盘分支')
  await page.mouse.click(700, 860)
  await expect(node(page, 'Keyboard branch 键盘分支')).toBeVisible()
  await expect.poll(async () => JSON.stringify(await saved(page))).toContain('Keyboard branch 键盘分支')
  await toolbar(page, 'Undo').click()
  await expect(node(page, 'Keyboard branch 键盘分支')).toHaveCount(0)
  await toolbar(page, 'Redo').click()
  await expect(node(page, 'Keyboard branch 键盘分支')).toBeVisible()
  await editNode(page, 'Make room for ideas', 'Mappop regression 回归')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await saved(page)).root.data.text).toContain('Mappop regression')
  await page.reload()
  await expect(node(page, 'Mappop regression 回归')).toBeVisible()
  await expect(node(page, 'Keyboard branch 键盘分支')).toBeVisible()
  expect(errors).toEqual([])
})

test('cold node notes load on demand, save, and render in the viewer', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await openEditor(page)
  await expect(page.locator('.toastui-editor-contents')).toHaveCount(0)
  const target = node(page, 'Capture a thought')
  await target.click()
  await toolbar(page, 'Note').click()
  const dialog = page.locator('.nodeNoteDialog')
  const editor = dialog.locator('.toastui-editor-md-container [contenteditable=true]')
  await editor.fill('**A saved note** <svg><title>Unsupported graphic</title></svg>')
  await expect(dialog.locator('.toastui-editor-md-preview strong')).toHaveText('A saved note')
  await expect(dialog.locator('.toastui-editor-md-preview svg')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
  const icon = target.locator('.smm-node-note')
  await expect(icon).toHaveCount(1)
  await icon.hover()
  await expect(page.locator('.noteContentViewer strong')).toHaveText('A saved note')
  await expect(page.locator('.noteContentViewer svg')).toHaveCount(0)
  await icon.click()
  await expect(page.locator('.sidebarContainer.show .noteContentWrap strong')).toHaveText('A saved note')
  await expect.poll(async () => JSON.stringify(await saved(page))).toContain('A saved note')
  expect(errors).toEqual([])
})

test('a cold XMind export can be imported through the document preview', async ({ page }) => {
  await openEditor(page)
  const archive = await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    const url = await map.export('xmind', false, 'Round trip')
    return Array.from(new Uint8Array(await fetch(url).then(response => response.arrayBuffer())))
  })
  expect(archive.slice(0, 4)).toEqual([80, 75, 3, 4])
  await toolbar(page, 'Import').click()
  const dialog = page.locator('.nodeImportDialog')
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'round-trip.xmind',
    mimeType: 'application/zip',
    buffer: Buffer.from(archive)
  })
  await expect(dialog.locator('.importPreview')).toContainText('Make room for ideas')
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(dialog.locator('.el-dialog')).not.toBeVisible()
  await expect(page.locator('.smm-node')).toHaveCount(10)
  await expect(node(page, 'Capture a thought')).toBeVisible()
})

test('legacy XMind 8 XML opens through the same import preview', async ({ page }) => {
  const JSZip = require('../../simple-mind-map/node_modules/jszip')
  const zip = new JSZip()
  zip.file('content.xml', '<xmap-content><sheet><topic><title>Older map</title><children><topics type="attached"><topic><title>Legacy branch</title></topic></topics></children></topic></sheet></xmap-content>')
  await openEditor(page)
  await toolbar(page, 'Import').click()
  const dialog = page.locator('.nodeImportDialog')
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'legacy.xmind',
    mimeType: 'application/zip',
    buffer: await zip.generateAsync({ type: 'nodebuffer' })
  })
  await expect(dialog.locator('.importPreview')).toContainText('Older map')
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(node(page, 'Legacy branch')).toBeVisible()
})

test('original rich content: image, associative line, layout and drag', async ({ page }) => {
  await openEditor(page)
  await node(page, 'Capture a thought').click()
  await toolbar(page, 'Image').click()
  const imageDialog = page.locator('.nodeImageDialog')
  await imageDialog.locator('input.el-input__inner').first().fill('data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#e8624c"/><circle cx="40" cy="30" r="18" fill="#ffe8ac"/></svg>'))
  await imageDialog.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(imageDialog.locator('.el-dialog')).not.toBeVisible()
  await expect(node(page, 'Capture a thought').locator('image')).toHaveCount(1)
  await toolbar(page, 'Associative line').click()
  await node(page, 'Make it yours').click()
  await expect.poll(async () => JSON.stringify(await saved(page))).toContain('associativeLineTargets')
  const source = await node(page, 'Double-click any node to write').boundingBox()
  const destination = await node(page, 'Make it yours').boundingBox()
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2)
  await page.mouse.down()
  await page.mouse.move(destination.x + destination.width / 2, destination.y + destination.height / 2, { steps: 25 })
  await page.waitForTimeout(700)
  await page.mouse.up()
  await expect.poll(async () => {
    const branch = (await saved(page)).root.children.find(item => item.data.text.includes('Make it yours'))
    return branch.children.some(item => item.data.text.includes('Double-click any node to write'))
  }).toBe(true)
  await expect(page.locator('.smm-node')).toHaveCount(10)
  await page.locator('.triggerItem').filter({ hasText: /^Structure$/ }).click()
  await page.locator('.layoutItem').first().click()
  await expect.poll(async () => (await saved(page)).layout).toBe('logicalStructure')
  await expect(page.locator('.smm-node')).toHaveCount(10)
})

test('real API: 121 Chinese nodes open, edit, persist and export through the native editor', async ({ page }, testInfo) => {
  const markdown = '# 计算机网络\n' + Array.from({ length: 12 }, (_, i) => `## 主题 ${i + 1}\n` + Array.from({ length: 9 }, (_, j) => `### 知识点 ${i + 1}.${j + 1}`).join('\n')).join('\n')
  const map = await createMap(markdown)
  expect(map.nodeCount).toBe(121)
  expect(map.url).toContain('/#/?fileURL=%2Fapi%2Fmaps%2F')
  const read = await fetch(map.markdownUrl)
  expect(read.status).toBe(200)
  expect(await read.text()).toBe(markdown)
  await page.goto(map.url)
  await expect(page.locator('.smm-node')).toHaveCount(121)
  await page.screenshot({ path: process.env.UPDATE_SCREENSHOTS === '1' ? 'docs/assets/complex-map.png' : testInfo.outputPath('complex-map.png') })
  await expect(page).not.toHaveURL(/fileURL/)
  await editNode(page, '计算机网络', '计算机网络 · 已编辑')
  await page.keyboard.press('Control+s')
  await page.reload()
  await expect(node(page, '计算机网络 · 已编辑')).toBeVisible()
  await expect(page.locator('.smm-node')).toHaveCount(121)
  await toolbar(page, 'Export').click()
  await page.locator('.downloadTypeItem').filter({ hasText: /Mappop document/ }).click()
  const downloadEvent = page.waitForEvent('download')
  await page.locator('.nodeExportDialog').getByRole('button', { name: /^Export$/, exact: true }).click()
  const download = await downloadEvent
  const data = JSON.parse(fs.readFileSync(await download.path(), 'utf8'))
  expect(data.root.data.text).toContain('已编辑')
  const png = await page.evaluate(() => document.querySelector('.editContainer').__vue__.mindMap.export('png', false, 'Chinese map'))
  const pngBytes = Buffer.from(png.split(',')[1], 'base64')
  expect(pngBytes.subarray(1, 4).toString()).toBe('PNG')
  expect(pngBytes.length).toBeGreaterThan(100000)
  fs.writeFileSync(testInfo.outputPath('complex-chinese.png'), pngBytes)
  expect((await fetch(map.markdownUrl)).status).toBe(200)
  expect(await (await fetch(map.markdownUrl)).text()).toBe(markdown)
})

test('shared links protect the current map and expose a recoverable backup', async ({ page }) => {
  const map = await createMap('# Shared draft\n## New content')
  await openEditor(page)
  await editNode(page, 'Make room for ideas', 'Keep my work')
  await page.goto(map.url)
  await expect(page.getByText('Protect your current map', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Keep my map', exact: true }).click()
  await expect(node(page, 'Keep my work')).toBeVisible()
  await expect(page).not.toHaveURL(/fileURL/)
  await page.goto(map.url)
  await page.getByRole('button', { name: 'Back up & open', exact: true }).click()
  await expect(node(page, 'Shared draft')).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('MAPPOP_PRE_IMPORT_BACKUP')).root.data.text)).toContain('Keep my work')
  await toolbar(page, 'Import').click()
  await page.getByRole('button', { name: 'Restore pre-import backup' }).click()
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(node(page, 'Keep my work')).toBeVisible()
})

test('failed links preserve data; Markdown label HTML is displayed as text', async ({ page }) => {
  await openEditor(page)
  await editNode(page, 'Make room for ideas', 'Safe existing work')
  await page.goto('/#/?fileURL=%2Fapi%2Fmaps%2F000000000000000000000000000000000000000000000000.md')
  await expect(page.getByText('This map could not be opened (HTTP 404).', { exact: true })).toBeVisible()
  await expect(node(page, 'Safe existing work')).toBeVisible()
  const map = await createMap('# Safe labels\n## `<img src=x onerror=alert(1)>`')
  let dialog = false
  page.on('dialog', d => { dialog = true; d.dismiss() })
  await page.goto(map.url)
  await page.getByRole('button', { name: 'Back up & open' }).click()
  await expect(node(page, '<img src=x onerror=alert(1)>')).toBeVisible()
  await expect(page.locator('#mindMapContainer img[src=x]')).toHaveCount(0)
  expect(dialog).toBe(false)
})

test('native Markdown file import remains available', async ({ page }) => {
  await openEditor(page)
  await toolbar(page, 'Import').click()
  await page.locator('.nodeImportDialog input[type=file]').setInputFiles({ name: 'notes.MD', mimeType: 'text/markdown', buffer: Buffer.from('# File import\n## First branch\n## 第二分支') })
  await page.locator('.nodeImportDialog').getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(page.locator('.smm-node')).toHaveCount(3)
  await expect(node(page, '第二分支')).toBeVisible()
})

test('imported SMM rich text is stripped of active HTML but keeps formatting', async ({ page }) => {
  await openEditor(page)
  const smm = {
    root: {
      data: { text: '<p><strong>Safe bold</strong><img src="x" onerror="window.__mappopXss=1"><a href="javascript:window.__mappopXss=2">link</a></p>', richText: true },
      children: [{ data: { text: '<p><span style="color: rgb(255, 0, 0);">Red child</span><script>window.__mappopXss=3</script></p>', richText: true }, children: [] }]
    }
  }
  await toolbar(page, 'Import').click()
  await page.locator('.nodeImportDialog input[type=file]').setInputFiles({ name: 'rich.smm', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(smm)) })
  await page.locator('.nodeImportDialog').getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(node(page, 'Red child')).toBeVisible()
  await expect(node(page, 'Safe bold')).toBeVisible()
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => window.__mappopXss)).toBeUndefined()
  const stored = JSON.stringify(await saved(page))
  expect(stored).not.toMatch(/onerror|javascript:|<script/i)
  expect(stored).toContain('Safe bold')
})

test('share links open when zen mode was saved', async ({ page }) => {
  const map = await createMap('# Zen link\n## Still editable')
  await page.addInitScript(() => localStorage.setItem('SIMPLE_MIND_MAP_LOCAL_CONFIG', JSON.stringify({ isZenMode: true })))
  await page.goto(map.url)
  await expect(page.locator('.smm-node')).toHaveCount(2)
  await expect(node(page, 'Zen link')).toBeVisible()
  await expect(page).not.toHaveURL(/fileURL/)
})

test('a newer share link supersedes a slow earlier fetch', async ({ page }) => {
  let releaseFirst
  const gate = new Promise(resolve => { releaseFirst = resolve })
  await page.route('**/delayed-a.md', async route => {
    await gate
    await route.fulfill({ contentType: 'text/markdown', body: '# Stale A\n## Must not replace B' })
  })
  await page.route('**/latest-b.md', route => route.fulfill({ contentType: 'text/markdown', body: '# Latest B\n## Correct draft' }))
  const firstRequest = page.waitForRequest('**/delayed-a.md')
  await page.goto('/#/?fileURL=%2Fdelayed-a.md')
  await firstRequest
  await page.goto('/#/?fileURL=%2Flatest-b.md')
  releaseFirst()
  const confirmation = page.getByRole('button', { name: 'Back up & open' })
  await confirmation.waitFor({ state: 'visible', timeout: 5000 }).then(() => confirmation.click()).catch(() => {})
  await expect(node(page, 'Latest B')).toBeVisible()
  await expect(node(page, 'Stale A')).toHaveCount(0)
  await expect(page.locator('.smm-node')).toHaveCount(2)
})

test('mobile shell keeps primary controls and theme selector usable', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(base)
  await expect(page.locator('.smm-node')).toHaveCount(4)
  expect(await page.evaluate(() => {
    const root = document.querySelector('.editContainer').__vue__.mindMap.getData()
    const count = node => 1 + (node.children || []).reduce((sum, item) => sum + count(item), 0)
    return count(root)
  })).toBe(10)
  const toolbarBox = await page.locator('.toolbar').boundingBox()
  expect(toolbarBox.x).toBeGreaterThanOrEqual(0)
  expect(toolbarBox.x + toolbarBox.width).toBeLessThanOrEqual(391)
  await toolbar(page, 'Import').tap()
  await expect(page.locator('.nodeImportDialog .el-dialog')).toBeVisible()
  await page.locator('.nodeImportDialog').getByRole('button', { name: 'Cancel', exact: true }).tap()
  await page.locator('.triggerItem').filter({ hasText: /^Themes$/ }).tap()
  await expect(page.getByRole('button', { name: /Cyber Neon/ })).toBeVisible()
  await page.getByRole('button', { name: /Cyber Neon/ }).tap()
  await expect(page.locator('#mindMapContainer')).toHaveAttribute('data-mappop-art', 'cyber-neon')
  await context.close()
})

test('lazy-loaded node icons, formula sidebar and lossless PDF export work on demand', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await openEditor(page)
  await node(page, 'Capture a thought').click()
  await toolbar(page, 'Icon').click()
  const iconSidebar = page.locator('.sidebarContainer.show .iconBox .icon')
  await expect(iconSidebar.first()).toBeVisible()
  await iconSidebar.first().click()
  await expect(node(page, 'Capture a thought').locator('svg').first()).toBeVisible()
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.locator('.el-popover:visible').getByText('Formula', { exact: true }).click()
  const formulaItem = page.locator('.sidebarContainer.show .formulaItem')
  await expect(formulaItem.first()).toBeVisible()
  await formulaItem.first().locator('.text').click()
  await page.locator('.sidebarContainer.show .formulaInputBox button').click()
  await expect(node(page, 'Capture a thought').locator('.ql-formula')).toHaveCount(1)
  const pdf = await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    const url = await map.export('pdf', false, 'LazyCheck')
    const bytes = new Uint8Array(await fetch(url).then(r => r.arrayBuffer()))
    return {
      header: String.fromCharCode(...bytes.slice(0, 5)),
      length: bytes.length
    }
  })
  expect(pdf.header).toBe('%PDF-')
  expect(pdf.length).toBeGreaterThan(10000)
  expect(errors).toEqual([])
})
