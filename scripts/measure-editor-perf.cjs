// Run two immutable production builds on separate localhost ports.
// node scripts/measure-editor-perf.cjs URL_A URL_B > measurements.json
const { chromium } = require('@playwright/test')
const { stressMap } = require('../tests/fixtures/art-map.cjs')

const urls = process.argv.slice(2)
const rounds = Number(process.env.MAPPOP_PERF_ROUNDS || 7)
const largeMap = {
  data: { text: '500 节点 · Density' },
  children: Array.from({ length: 25 }, (_, i) => ({
    data: { text: `主题 ${i}` },
    children: Array.from({ length: i === 24 ? 18 : 19 }, (_, j) => ({
      data: { text: `中文长句与 English ${i}.${j}：保留每一个想法` }
    }))
  }))
}

async function sample(browser, url, round) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.editorLongTasks = []
      new PerformanceObserver(list => {
        window.editorLongTasks.push(...list.getEntries().map(entry => entry.duration))
      }).observe({ type: 'longtask', buffered: true })
    })
    await page.goto(url, { waitUntil: 'commit' })
    await page.waitForFunction(() => {
      const map = document.querySelector('.editContainer')?.__vue__?.mindMap
      return map?.waitForArtTheme && !map.renderer.isRendering &&
        document.querySelectorAll('.smm-node').length === 10
    })
    const startup = await page.evaluate(async () => {
      const map = document.querySelector('.editContainer').__vue__.mindMap
      await map.waitForArtTheme()
      await new Promise(requestAnimationFrame)
      const resources = performance.getEntriesByType('resource').filter(entry =>
        ['script', 'link', 'css'].includes(entry.initiatorType)
      )
      return {
        readyMs: performance.now(),
        fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
        scriptBytes: resources.filter(entry => /\.js\??/.test(entry.name))
          .reduce((bytes, entry) => bytes + entry.decodedBodySize, 0),
        transferredBytes: resources.reduce((bytes, entry) => bytes + entry.encodedBodySize, 0),
        longTasksMs: window.editorLongTasks,
        scripts: resources.filter(entry => /\.js\??/.test(entry.name)).map(entry => new URL(entry.name).pathname)
      }
    })
    const firstExport = await page.evaluate(async () => {
      const map = document.querySelector('.editContainer').__vue__.mindMap
      const metrics = {}
      for (const [type, signature] of [['xmind', 'PK'], ['pdf', '%PDF-']]) {
        const start = performance.now()
        const url = await map.export(type, false, 'Performance fixture')
        metrics[type] = performance.now() - start
        const prefix = await fetch(url).then(response => response.blob())
        if (await prefix.slice(0, signature.length).text() !== signature) {
          throw new Error(`Invalid ${type} fixture export`)
        }
      }
      return metrics
    })
    const editor = await page.evaluate(async ({ stressMap, largeMap, round }) => {
      const map = document.querySelector('.editContainer').__vue__.mindMap
      const nextFrame = () => new Promise(requestAnimationFrame)
      const ready = async () => {
        await map.waitForArtTheme()
        await nextFrame()
        const deadline = performance.now() + 15000
        while (map.renderer.isRendering) {
          if (performance.now() > deadline) throw new Error('Renderer did not settle')
          await nextFrame()
        }
        await nextFrame()
      }
      const measure = async run => {
        const start = performance.now()
        run()
        await ready()
        return performance.now() - start
      }
      const open121Ms = await measure(() => map.setFullData({ root: stressMap, layout: 'mindMap' }))
      const open500Ms = await measure(() => map.setFullData({ root: largeMap, layout: 'mindMap' }))
      const observed = document.querySelector('.mindMapContainer svg')
      await measure(() => map.setTheme('mappop-pixel-arcade'))
      await measure(() => map.setTheme('mappop-celestial-atlas'))
      const theme500Ms = await measure(() => map.setTheme('mappop-pixel-arcade'))
      const edit500Ms = []
      const edit500Mutations = []
      let edits = 0
      for (let i = 0; i < 5; i++) {
        let mutationCount = 0
        const observer = new MutationObserver(records => { mutationCount += records.length })
        observer.observe(observed, { subtree: true, childList: true, attributes: true })
        const leaf = map.renderer.root.children[i].children[1]
        edit500Ms.push(await measure(() =>
          map.execCommand('SET_NODE_TEXT', leaf, `编辑 ${round}.${i} · Edited`)
        ))
        edit500Mutations.push(mutationCount + observer.takeRecords().length)
        observer.disconnect()
        if (leaf.getData('text') === `编辑 ${round}.${i} · Edited`) edits++
      }
      return {
        open121Ms, open500Ms, theme500Ms, edit500Ms, edit500Mutations, edits,
        renderedNodes: document.querySelectorAll('.smm-node').length
      }
    }, { stressMap, largeMap, round })
    if (errors.length || editor.renderedNodes !== 500 || editor.edits !== 5 || !startup.scriptBytes) {
      throw new Error(JSON.stringify({ url, errors, editor, startup }))
    }
    return { startup, firstExport, editor }
  } finally {
    await context.close()
  }
}

async function run() {
  if (!urls.length || urls.length > 2 || !Number.isInteger(rounds) || rounds < 1) {
    throw new Error('Pass one or two local build URLs and a positive MAPPOP_PERF_ROUNDS')
  }
  const builds = await Promise.all(urls.map(async url => {
    const address = new URL(url)
    if (!['127.0.0.1', 'localhost'].includes(address.hostname)) {
      throw new Error('Benchmark against isolated localhost deployments')
    }
    const response = await fetch(new URL('/build-info.json', address))
    if (!response.ok) throw new Error(`Missing build evidence for ${url}`)
    return { url, build: await response.json(), samples: [] }
  }))
  const browser = await chromium.launch()
  try {
    for (let round = 0; round <= rounds; round++) {
      const order = round % 2 ? [...builds].reverse() : builds
      for (const build of order) {
        const result = await sample(browser, build.url, round)
        if (round) build.samples.push(result)
      }
    }
    console.log(JSON.stringify({ chromium: browser.version(), rounds, builds }, null, 2))
  } finally {
    await browser.close()
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
