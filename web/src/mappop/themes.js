import { textures } from './textures'
import './themes.css'
import { definitions } from './theme-tokens'
import { addDecoration, addArtDefs, clearArtDecorations } from './decorations'
import { branchColor } from './decoration-presets'

const asset = file => `${process.env.BASE_URL || '/'}mappop/${file}`
const fallback = '"Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
const fonts = {
  pixel: { family: 'Mappop Pixel', file: 'MappopPixel.woff2' },
  hand: { family: 'Mappop Hand', file: 'MappopHand.woff2' },
  comic: { family: 'Mappop Comic', file: 'MappopComic.woff2' },
  serif: { family: 'Mappop Serif', file: 'MappopSerif.woff2' },
  brush: { family: 'Mappop Brush', file: 'MappopBrush.woff2' },
  sans: { family: 'Noto Sans SC', file: 'MappopSans.woff2' },
  tech: { family: 'Mappop Tech', file: 'MappopTech.woff2' },
  chinese: { family: 'Noto Sans SC', file: 'MappopSans.woff2' }
}

export const artThemes = definitions.map(theme => {
  const fontFamily = `"${fonts[theme.font].family}", ${fallback}`
  const node = (fillColor, color, fontSize, level) => ({
    shape: 'rectangle', fillColor, color, fontSize, fontFamily, fontWeight: 'normal',
    borderColor: theme.border, borderWidth: theme.borderWidth, borderRadius: theme.radius,
    paddingX: theme.padding[0], paddingY: theme.padding[1],
    hoverRectColor: theme.accent, hoverRectRadius: theme.radius,
    marginX: theme.spacing[0], marginY: theme.spacing[1],
    ...(level === 'root' ? { paddingX: 30, paddingY: 20 } : {}),
    ...theme.levels[level]
  })
  return {
    ...theme, value: `mappop-${theme.slug}`,
    img: asset(`previews/${theme.slug}.webp`),
    config: {
      backgroundColor: theme.background,
      // Upstream writes an unquoted CSS url(); parentheses from SVG paint
      // references (fill="url(#…)") must be escaped or the ground is dropped.
      backgroundImage: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(textures[theme.slug]).replace(/\(/g, '%28').replace(/\)/g, '%29')}`,
      backgroundRepeat: 'repeat', backgroundPosition: '0 0', backgroundSize: 'auto',
      fontFamily, lineColor: theme.line, lineWidth: theme.lineWidth,
      lineStyle: theme.lineStyle, lineRadius: theme.lineRadius !== undefined ? theme.lineRadius : theme.slug === 'pixel-arcade' || theme.slug === 'blueprint-lab' ? 0 : 5,
      rootLineKeepSameInCurve: true, rootLineStartPositionKeepSameInCurve: true,
      nodeUseLineStyle: !!theme.underline,
      generalizationLineColor: theme.line, associativeLineColor: theme.accent,
      associativeLineTextColor: theme.ink, associativeLineTextFontFamily: fontFamily,
      root: node(theme.rootFill, theme.rootInk, theme.rootSize, 'root'),
      second: node(theme.secondFill, theme.ink, theme.secondSize, 'second'),
      node: node(theme.nodeFill, theme.ink, theme.nodeSize, 'node'),
      generalization: node(theme.nodeFill, theme.ink, theme.nodeSize, 'node')
    }
  }
})

const themeByValue = new Map(artThemes.map(theme => [theme.value, theme]))
export const findArtTheme = value => themeByValue.get(value)

let registered = false
export function registerArtThemes(MindMap) {
  if (registered) return
  artThemes.forEach(theme => MindMap.defineTheme(theme.value, theme.config))
  registered = true
}

const fontCache = new Map()
const failedFonts = new Set()
const fontKeys = theme => theme.font === 'sans' ? ['chinese'] : [theme.font, 'chinese']
const canRegisterFont = () => typeof FontFace !== 'undefined' && document.fonts
const bufferToBase64 = buffer => {
  const bytes = new Uint8Array(buffer)
  const chunks = []
  for (let i = 0; i < bytes.length; i += 0x8000) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)))
  }
  return btoa(chunks.join(''))
}
const getFontCss = key => {
  const record = fontCache.get(key)
  if (!record || !record.ready) return ''
  if (record.css !== null) return record.css
  if (!record.buffer) {
    record.css = ''
    return ''
  }
  const font = fonts[key]
  const data = `data:font/woff2;base64,${bufferToBase64(record.buffer)}`
  record.css = `@font-face{font-family:"${font.family}";src:url("${data}") format("woff2");font-weight:normal;font-style:normal;}`
  record.buffer = null
  return record.css
}
const loadedFontStyles = theme => fontKeys(theme).map(getFontCss)
const areThemeFontsReady = theme => fontKeys(theme).every(key => fontCache.get(key)?.ready)
export const hasArtFontFallback = value => {
  const theme = findArtTheme(value)
  return !!theme && fontKeys(theme).some(key => failedFonts.has(key))
}
// One bounded load per family per session. Load binary WOFF2 directly into FontFace
// on startup/theme switch, and defer base64 CSS encoding until standalone export.
function prepareFont(key) {
  const cached = fontCache.get(key)
  if (cached) return cached.promise
  const record = { ready: false, css: null, buffer: null }
  const font = fonts[key]
  const controller = new AbortController()
  let expired = false
  let timer
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      expired = true
      controller.abort()
      reject(new Error('Local theme font timed out'))
    }, 12000)
  })
  const load = fetch(asset(`fonts/${encodeURIComponent(font.file)}`), { signal: controller.signal })
    .then(response => {
      if (!response.ok) throw new Error('Local theme font unavailable')
      return response.arrayBuffer()
    })
    .then(async buffer => {
      if (canRegisterFont()) {
        const face = new FontFace(font.family, buffer)
        await face.load()
        if (!expired) document.fonts.add(face)
        record.buffer = buffer
      } else {
        const data = `data:font/woff2;base64,${bufferToBase64(buffer)}`
        record.css = `@font-face{font-family:"${font.family}";src:url("${data}") format("woff2");font-weight:normal;font-style:normal;}`
      }
      return true
    })
  record.promise = Promise.race([load, deadline]).catch(() => {
    failedFonts.add(key)
    record.css = ''
    record.buffer = null
    return false
  }).then(() => {
    record.ready = true
    return record.css || ''
  }).finally(() => clearTimeout(timer))
  fontCache.set(key, record)
  return record.promise
}

export function prepareArtTheme(value) {
  const theme = findArtTheme(value)
  if (!theme) return Promise.resolve('')
  return Promise.all(fontKeys(theme).map(prepareFont)).then(() => '')
}

const NS = 'http://www.w3.org/2000/svg'
const svgElement = (tag, attrs = {}) => {
  const element = document.createElementNS(NS, tag)
  Object.keys(attrs).forEach(key => element.setAttribute(key, attrs[key]))
  return element
}

// Depth 1 = root → second tier; the final entry repeats for deeper levels.
const depthValue = (list, depth) => list[Math.min(Math.max(depth, 1), list.length) - 1]

let runtimeId = 0
export function attachArtThemeRuntime(mindMap, { initialFontReady = false } = {}) {
  const id = `mappop-art-${++runtimeId}`
  const previousSvgSnapshot = mindMap.opt.handleSvgSnapshot
  const handleSvgSnapshot = svg => {
    if (previousSvgSnapshot) previousSvgSnapshot(svg)
    const style = svg.node.querySelector(`[data-mappop-font="${id}"]`)
    const theme = style && findArtTheme(style.getAttribute('data-theme'))
    if (theme && canRegisterFont()) style.textContent = loadedFontStyles(theme).join('\n')
  }
  mindMap.opt.handleSvgSnapshot = handleSvgSnapshot
  const previousExportHandler = mindMap.opt.handleBeingExportSvg
  const handleExport = original => {
    // Read the captured theme. The user can switch the live map while the
    // export plugin awaits external images in this clone.
    const exportedFont = original.node.querySelector(`[data-mappop-font="${id}"]`)
    const theme = exportedFont && findArtTheme(exportedFont.getAttribute('data-theme'))
    const svg = previousExportHandler ? previousExportHandler(original) : original
    if (theme) {
      // Chromium can round standalone SVG font advances differently from the
      // live HTML/SVG tree (e.g. a serif ellipsis). Reserve two pixels inside the
      // existing node padding so a final glyph cannot wrap into a clipped line.
      // This is the export clone only; document data and live layout stay intact.
      svg.node.querySelectorAll('foreignObject').forEach(el => {
        const wrap = el.querySelector('.smm-richtext-node-wrap')
        if (!wrap) return
        el.setAttribute('width', Number(el.getAttribute('width')) + 2)
        if (wrap.style.maxWidth.endsWith('px')) wrap.style.maxWidth = `${parseFloat(wrap.style.maxWidth) + 2}px`
      })
    }
    return svg
  }
  mindMap.opt.handleBeingExportSvg = handleExport
  const previousExport = mindMap.export
  const previousReady = mindMap.waitForArtTheme
  let disposed = false
  let generation = 0
  let loadedTheme = null
  let embeddedFont = ''
  let firstLoad = true
  let presentedTheme = null
  let defs
  let fontStyle
  let pendingRemeasure = null
  let remeasureQueued = false
  const queueRemeasure = () => {
    if (disposed || !pendingRemeasure || remeasureQueued || mindMap.renderer.isRendering) return
    remeasureQueued = true
    // Let every current render-end subscriber finish before clearing the SVG.
    Promise.resolve().then(() => {
      remeasureQueued = false
      if (disposed) return
      if (pendingRemeasure !== mindMap.getTheme()) {
        pendingRemeasure = null
        return
      }
      if (mindMap.renderer.isRendering) return
      pendingRemeasure = null
      mindMap.reRender()
    })
  }
  const render = () => {
    if (disposed || !mindMap.svg) return
    const svg = mindMap.svg.node
    const theme = findArtTheme(mindMap.getTheme())
    if (presentedTheme !== theme) {
      if (defs) defs.remove()
      if (fontStyle) fontStyle.remove()
      defs = fontStyle = null
    }
    if (!theme) {
      if (presentedTheme) {
        mindMap.el.removeAttribute('data-mappop-art')
        clearArtDecorations(svg)
      }
      presentedTheme = theme
      return
    }
    if (!defs || defs.parentNode !== svg) {
      mindMap.el.setAttribute('data-mappop-art', theme.slug)
      defs = svgElement('defs', { 'data-mappop-defs': id })
      const filter = svgElement('filter', { id, x: '-30%', y: '-35%', width: '170%', height: '190%', 'color-interpolation-filters': 'sRGB' })
      const [color, dx, dy, blur] = theme.shadow
      filter.appendChild(svgElement('feDropShadow', { dx, dy, stdDeviation: blur, 'flood-color': color, 'flood-opacity': theme.shadowOpacity || (theme.slug === 'cyber-neon' ? 0.55 : 0.48) }))
      defs.appendChild(filter)
      addArtDefs(defs, theme, id)
      // SVG.js uses the first defs for its native gradients and line markers.
      // Keep those resources separate from the disposable art definitions.
      mindMap.svg.defs().node.after(defs)
    }
    presentedTheme = theme
    if (loadedTheme === theme.value && (!fontStyle || fontStyle.parentNode !== svg)) {
      fontStyle = svgElement('style', { 'data-mappop-font': id, 'data-theme': theme.value, 'data-font-state': hasArtFontFallback(theme.value) ? 'fallback' : 'ready' })
      // Registered faces already serve the live editor. Large data URLs are
      // only needed in standalone exports, where document.fonts is unavailable.
      if (!canRegisterFont()) fontStyle.textContent = loadedFontStyles(theme).join('\n')
      svg.insertBefore(fontStyle, svg.firstChild)
    }
    const custom = mindMap.getCustomThemeConfig()
    const customLineColorGlobal = custom.lineColor !== undefined
    const customLineWidthGlobal = custom.lineWidth !== undefined
    const customLineDashGlobal = custom.lineDasharray !== undefined
    const customSecond = custom.second
    const customNode = custom.node
    const hasBranchPalette = !!theme.branchPalette
    const hasLineTaper = !!theme.lineTaper
    const hasLineDash = !!theme.lineDash
    const lineCap = theme.lineCap || null
    const hasRainbow = !!mindMap.rainbowLines
    // Manual values at any scope (global, level, node or ancestor) always win.
    const visit = (node, branch, ancColor, ancWidth, ancDash) => {
      if (!node) return
      addDecoration(node, theme, id, branch, custom)
      const children = node.children
      if (!children || !children.length) return
      const lines = node._lines
      const isRoot = node.isRoot
      for (let index = 0; index < children.length; index++) {
        const child = children[index]
        const childBranch = isRoot ? index : branch
        const childData = child.nodeData.data
        const cColor = ancColor || !!childData.lineColor
        const cWidth = ancWidth || !!childData.lineWidth
        const cDash = ancDash || !!childData.lineDasharray
        const line = lines[index]
        if (line) {
          const isSecond = child.layerIndex === 1
          const levelCustom = isSecond ? customSecond : customNode
          let nextColor = null
          if (hasBranchPalette && !customLineColorGlobal && !(levelCustom && levelCustom.lineColor !== undefined) && !cColor && !(hasRainbow && node.getRainbowLineColor(child))) {
            nextColor = branchColor(theme, childBranch)
          }
          let nextWidth = null
          if (hasLineTaper && !customLineWidthGlobal && !(levelCustom && levelCustom.lineWidth !== undefined) && !cWidth) {
            nextWidth = String(depthValue(theme.lineTaper, child.layerIndex))
          }
          let nextDash = null
          if (hasLineDash && !customLineDashGlobal && !(levelCustom && levelCustom.lineDasharray !== undefined) && !cDash) {
            nextDash = depthValue(theme.lineDash, child.layerIndex) || 'none'
          }
          const prev = line._mappopArtLine
          if (!prev || prev.theme !== theme || prev.color !== nextColor || prev.width !== nextWidth || prev.dash !== nextDash || prev.cap !== lineCap) {
            const el = line.node
            if (nextColor !== null && (!prev || prev.color !== nextColor)) el.setAttribute('stroke', nextColor)
            if (nextWidth !== null && (!prev || prev.width !== nextWidth)) el.setAttribute('stroke-width', nextWidth)
            if (nextDash !== null && (!prev || prev.dash !== nextDash)) el.setAttribute('stroke-dasharray', nextDash)
            if (lineCap !== null && (!prev || prev.cap !== lineCap)) el.setAttribute('stroke-linecap', lineCap)
            line._mappopArtLine = { theme, color: nextColor, width: nextWidth, dash: nextDash, cap: lineCap }
          }
        }
        visit(child, childBranch, cColor, cWidth, cDash)
      }
    }
    const rootNode = mindMap.renderer.root
    const rootData = rootNode && rootNode.nodeData && rootNode.nodeData.data
    visit(rootNode, 0, !!(rootData && rootData.lineColor), !!(rootData && rootData.lineWidth), !!(rootData && rootData.lineDasharray))
    queueRemeasure()
  }
  const change = () => {
    const request = ++generation
    const preserveInitialRender = firstLoad && initialFontReady
    firstLoad = false
    const value = mindMap.getTheme()
    const theme = findArtTheme(value)
    pendingRemeasure = null
    if (!theme) return
    if (loadedTheme === value) return
    if (areThemeFontsReady(theme)) {
      loadedTheme = value
      mindMap.emit('mappop_art_status', { theme: value, fallback: hasArtFontFallback(value) })
      return
    }
    prepareArtTheme(value).then(() => {
      if (disposed || request !== generation || mindMap.getTheme() !== value) return
      loadedTheme = value
      mindMap.emit('mappop_art_status', { theme: value, fallback: hasArtFontFallback(value) })
      if (!preserveInitialRender) {
        pendingRemeasure = value
        queueRemeasure()
      }
    })
  }
  // Both the UI and direct map.export() calls share this barrier. Two stable
  // frames allow upstream's queued setData/setTheme renders to finish as well.
  const waitForReady = ({ signal, timeoutMs = 15000 } = {}) => new Promise((resolve, reject) => {
    const requestedTheme = mindMap.getTheme()
    const request = generation
    let frames = 0
    let frame
    const finish = error => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      mindMap.off('node_tree_render_end', rendered)
      mindMap.off('view_theme_change', cancelled)
      if (signal) signal.removeEventListener('abort', cancelled)
      if (error) reject(error)
      else resolve({ theme: requestedTheme, fallback: hasArtFontFallback(requestedTheme) })
    }
    const cancelled = () => finish(Object.assign(new Error('The theme changed or the export was cancelled. Export again when ready.'), { name: 'AbortError', code: 'MAPPOP_EXPORT_CANCELLED' }))
    const rendered = () => { frames = 0 }
    const timer = setTimeout(() => finish(Object.assign(new Error('The map is still preparing. Try exporting again.'), { code: 'MAPPOP_EXPORT_TIMEOUT' })), Math.min(15000, Math.max(1, timeoutMs)))
    const check = () => {
      if (disposed || request !== generation || mindMap.getTheme() !== requestedTheme || (signal && signal.aborted)) return cancelled()
      const theme = findArtTheme(requestedTheme)
      const themeReady = presentedTheme === theme && (!theme || (loadedTheme === requestedTheme && fontStyle && fontStyle.parentNode === mindMap.svg.node))
      const ready = themeReady && !pendingRemeasure && !remeasureQueued && !mindMap.renderer.isRendering && mindMap.renderer.root && mindMap.svg.node.querySelector('.smm-node')
      frames = ready ? frames + 1 : 0
      if (frames >= 2) finish()
      else frame = requestAnimationFrame(check)
    }
    mindMap.on('node_tree_render_end', rendered)
    mindMap.on('view_theme_change', cancelled)
    if (signal) signal.addEventListener('abort', cancelled, { once: true })
    frame = requestAnimationFrame(check)
  })
  mindMap.waitForArtTheme = waitForReady
  const exportReady = async (...args) => {
    if (['svg', 'png', 'pdf'].includes(args[0])) {
      try {
        const status = await waitForReady()
        if (status.fallback) throw Object.assign(new Error('A local theme font failed. The editor uses a fallback; reload to retry, or save an editable SMM file.'), { code: 'MAPPOP_FONT_UNAVAILABLE' })
      } catch (error) {
        mindMap.opt.errorHandler('export_error', error)
        if (args[1] === false) throw error
        return
      }
    }
    return previousExport.apply(mindMap, args)
  }
  mindMap.export = exportReady
  mindMap.on('node_tree_render_end', render)
  mindMap.on('view_theme_change', change)
  change()
  return () => {
    disposed = true
    pendingRemeasure = null
    mindMap.off('node_tree_render_end', render)
    mindMap.off('view_theme_change', change)
    if (mindMap.export === exportReady) mindMap.export = previousExport
    if (mindMap.waitForArtTheme === waitForReady) mindMap.waitForArtTheme = previousReady
    if (mindMap.opt.handleBeingExportSvg === handleExport) mindMap.opt.handleBeingExportSvg = previousExportHandler
    if (mindMap.opt.handleSvgSnapshot === handleSvgSnapshot) mindMap.opt.handleSvgSnapshot = previousSvgSnapshot
  }
}
