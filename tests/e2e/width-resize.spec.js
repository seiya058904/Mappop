const { test, expect } = require('@playwright/test')

test('node width drag owns its window listeners only during a real gesture', async ({ page }) => {
  await page.addInitScript(() => {
    const watched = { mousemove: new Set(), mouseup: new Set(), blur: new Set() }
    const add = window.addEventListener
    const remove = window.removeEventListener
    window.addEventListener = function (type, listener, options) {
      if (watched[type]) watched[type].add(listener)
      return add.call(this, type, listener, options)
    }
    window.removeEventListener = function (type, listener, options) {
      if (watched[type]) watched[type].delete(listener)
      return remove.call(this, type, listener, options)
    }
    window.widthDragListenerCounts = () => Object.values(watched).map(listeners => listeners.size)
  })
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('.editContainer')?.__vue__?.mindMap?.waitForArtTheme)
  const { before, after } = await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    await map.waitForArtTheme()
    const counts = () => [...window.widthDragListenerCounts(), map.event.listenerCount('node_mouseup')]
    const before = counts()
    for (let i = 0; i < 3; i++) {
      map.reRender()
      await map.waitForArtTheme()
    }
    return { before, after: counts() }
  })
  expect(after).toEqual(before)

  const width = () => page.evaluate(() => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    const root = map.renderer.root
    return {
      natural: root._textData.width,
      custom: root.getData('customTextWidth'),
      counts: [...window.widthDragListenerCounts(), map.event.listenerCount('node_mouseup')]
    }
  })
  const pressHandle = async () => {
    await page.locator('.smm-node').first().click()
    const rect = await page.evaluate(() => {
      const { root } = document.querySelector('.editContainer').__vue__.mindMap.renderer
      const { x, y, width, height } = root._dragHandleNodes[1].node.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    })
    await page.mouse.move(rect.x, rect.y)
    await page.mouse.down()
    return rect
  }
  const initial = await width()
  const handle = await pressHandle()
  expect((await width()).counts).toEqual(before.map(count => count + 1))
  await page.mouse.move(handle.x + 55, handle.y, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => (await width()).custom).toBeGreaterThan(initial.natural)
  expect((await width()).counts).toEqual(before)

  const savedWidth = (await width()).custom
  for (const replaceData of [true, false]) {
    const active = await pressHandle()
    await page.mouse.move(active.x + 30, active.y)
    await page.evaluate(replace => {
      const map = document.querySelector('.editContainer').__vue__.mindMap
      if (replace) map.setData(map.getData())
      else map.reRender()
      return map.waitForArtTheme()
    }, replaceData)
    await page.mouse.up()
    expect((await width()).counts).toEqual(before)
    expect((await width()).custom).toBe(savedWidth)
  }
})
