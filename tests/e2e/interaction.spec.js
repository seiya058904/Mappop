const { test, expect } = require('@playwright/test')

const node = (page, text) => page.locator('.smm-node').filter({ hasText: text }).first()
const source = 'Double-click any node to write'
const destination = 'Make it yours'

async function openEditor(page) {
  await page.goto('/')
  await expect(page.locator('.smm-node')).toHaveCount(10)
  await expect(page.locator('.el-loading-mask')).toHaveCount(0)
}

async function moveFromSourceToDestination(page) {
  const from = await node(page, source).boundingBox()
  const to = await node(page, destination).boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2)
}

test('quick node release immediately resolves the drop target', async ({ page }) => {
  await openEditor(page)
  await moveFromSourceToDestination(page)
  await page.mouse.up()
  await expect.poll(() => page.evaluate(({ source, destination }) => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    const target = map.getData().children.find(item => item.data.text.includes(destination))
    return target.children.some(item => item.data.text.includes(source))
  }, { source, destination })).toBe(true)
})

test('a drag-start hook resolving after mouseup cannot revive the gesture', async ({ page }) => {
  await openEditor(page)
  await page.evaluate(() => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    map.opt.beforeDragStart = () => new Promise(resolve => {
      window.approveDragStart = () => resolve(false)
    })
  })
  await moveFromSourceToDestination(page)
  await page.waitForFunction(() => typeof window.approveDragStart === 'function')
  await page.mouse.up()
  expect(await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    window.approveDragStart()
    await new Promise(resolve => requestAnimationFrame(resolve))
    return [map.drag.isDragging, !!map.drag.clone, map.associativeLine.isNodeDragging]
  })).toEqual([false, false, false])
})

test('minimap retains its image on viewport moves and refreshes after a map change', async ({ page }) => {
  await openEditor(page)
  await page.locator('.navigatorContainer .icondaohang1').click()
  const preview = page.locator('.navigatorBox img')
  await expect.poll(() => preview.evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
  const { image, before } = await page.evaluate(() => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    const capture = map.getSvgData.bind(map)
    window.miniMapCaptures = 0
    map.getSvgData = (...args) => {
      window.miniMapCaptures++
      return capture(...args)
    }
    const before = document.querySelector('.navigatorBox .windowBox').getAttribute('style')
    const image = document.querySelector('.navigatorBox img').src
    map.view.setScale(1.7)
    map.view.translateXY(-160, 130)
    return { image, before }
  })
  const viewport = page.locator('.navigatorBox .windowBox')
  await expect(viewport).not.toHaveAttribute('style', before)
  expect(await preview.evaluate((img, image) => img.src === image, image)).toBe(true)
  expect(await page.evaluate(() => window.miniMapCaptures)).toBe(0)
  const geometryDifference = await page.evaluate(() => {
    const nav = document.querySelector('.editContainer').__vue__.$children
      .find(child => child.$options._componentTag === 'Navigator')
    const { viewBoxStyle } = nav.mindMap.miniMap.calculationMiniMap(nav.boxWidth, nav.boxHeight)
    return Math.max(...Object.keys(viewBoxStyle).map(key => (
      Math.abs(parseFloat(viewBoxStyle[key]) - parseFloat(nav.viewBoxStyle[key]))
    )))
  })
  expect(geometryDifference).toBeLessThan(0.1)
  await page.evaluate(() => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    map.setData({ data: { text: 'Changed minimap' }, children: [] })
  })
  await expect(node(page, 'Changed minimap')).toBeVisible()
  await expect.poll(() => preview.evaluate((img, image) => img.src !== image, image)).toBe(true)
  expect(await page.evaluate(() => window.miniMapCaptures)).toBeGreaterThan(1)
})
