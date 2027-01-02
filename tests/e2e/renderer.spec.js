const { test, expect } = require('@playwright/test')

test('branch paths stay unchanged on a stable layout and update after a move', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.smm-node')).toHaveCount(10)
  const result = await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    await map.waitForArtTheme()
    const render = () => new Promise(resolve => map.render(resolve))
    const readPrimaryPaths = () => {
      const paths = []
      const visit = node => {
        node.children.forEach((child, i) => {
          paths.push(node._lines[i].node)
          visit(child)
        })
      }
      visit(map.renderer.root)
      return paths
    }

    const positions = []
    for (const layout of ['mindMap', 'logicalStructure', 'logicalStructureLeft', 'organizationStructure']) {
      // Read the primary branch paths. Some layouts have additional join
      // segments whose lifetime is independent of the child paths.
      map.setLayout(layout)
      await map.waitForArtTheme()
      const paths = readPrimaryPaths()
      const before = paths.map(path => path.getAttribute('d'))
      let pathWrites = 0
      const observer = new MutationObserver(records => { pathWrites += records.length })
      paths.forEach(path => observer.observe(path, { attributeFilter: ['d'] }))
      await render()
      pathWrites += observer.takeRecords().length
      observer.disconnect()

      const stable = readPrimaryPaths().every((path, i) =>
        path === paths[i] && path.getAttribute('d') === before[i]
      )
      const branch = map.renderer.root.children[0]
      const target = { left: branch.left + 80, top: branch.top + 60 }
      branch.customLeft = target.left
      branch.customTop = target.top
      await render()
      positions.push({
        layout,
        edgeCount: paths.length,
        pathWrites,
        stable,
        moved: branch.left === target.left && branch.top === target.top,
        updated: paths[0].getAttribute('d') !== before[0]
      })
      branch.customLeft = undefined
      branch.customTop = undefined
      await render()
    }
    return positions
  })

  expect(result).toEqual(
    ['mindMap', 'logicalStructure', 'logicalStructureLeft', 'organizationStructure'].map(layout => ({
      layout, edgeCount: 9, pathWrites: 0, stable: true, moved: true, updated: true
    }))
  )
})

test('a zero manual coordinate retains the ancestor shift and stops propagation', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.smm-node')).toHaveCount(10)
  const positions = await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    const node = (text, children = []) => ({ data: { text }, children })
    map.setFullData({
      layout: 'logicalStructure',
      root: node('Root', [
        node('First branch', [node('Manual position', [node('Descendant')])]),
        node('Second branch', [node('One'), node('Two'), node('Three')])
      ])
    })
    await map.waitForArtTheme()
    const manual = map.renderer.root.children[0].children[0]
    const descendant = manual.children[0]
    const initial = [manual.top, descendant.top]
    manual.customLeft = 0
    manual.customTop = 0
    await new Promise(resolve => map.render(resolve))
    return { initial, shifted: [manual.top, descendant.top] }
  })
  expect(positions.shifted[0]).toBe(positions.initial[0])
  expect(positions.shifted[1]).toBeGreaterThan(positions.initial[1])
})

test('leaf edits avoid redundant SVG mutations and preserve manual line styling', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.smm-node')).toHaveCount(10)
  const result = await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    const root = {
      data: { text: 'Mutation bound root' },
      children: Array.from({ length: 12 }, (_, i) => ({
        data: { text: `Branch ${i}`, ...(i === 0 ? { lineColor: '#123456' } : {}) },
        children: Array.from({ length: 8 }, (_, j) => ({ data: { text: `Leaf ${i}.${j}` } }))
      }))
    }
    map.setFullData({ root, layout: 'mindMap' })
    map.setTheme('mappop-pixel-arcade')
    await map.waitForArtTheme()
    const svg = document.querySelector('.mindMapContainer svg')
    let mutations = 0
    const observer = new MutationObserver(records => { mutations += records.length })
    observer.observe(svg, { subtree: true, childList: true, attributes: true })
    const leaf = map.renderer.root.children[1].children[1]
    map.execCommand('SET_NODE_TEXT', leaf, 'Updated leaf')
    await map.waitForArtTheme()
    mutations += observer.takeRecords().length
    observer.disconnect()
    const manualStroke = map.renderer.root._lines[0].node.getAttribute('stroke')
    return {
      nodes: document.querySelectorAll('.smm-node').length,
      mutations,
      manualStroke
    }
  })
  expect(result.nodes).toBe(109)
  expect(result.mutations).toBeLessThan(40)
  expect(result.manualStroke).toBe('#123456')
})

test('word counter preserves literal angle brackets in plain-text nodes', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.smm-node')).toHaveCount(10)
  await page.evaluate(async () => {
    const map = document.querySelector('.editContainer').__vue__.mindMap
    map.removePlugin(map.richText.constructor)
    map.setFullData({
      root: {
        data: { text: 'Array<string>', richText: false },
        children: [{ data: { text: 'a < b', richText: false }, children: [] }]
      },
      layout: 'mindMap'
    })
    await map.waitForArtTheme()
  })
  await expect(page.locator('.countContainer .item .value').nth(0)).toHaveText('18')
  await expect(page.locator('.countContainer .item .value').nth(1)).toHaveText('2')
})
