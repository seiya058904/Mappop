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
const loadedFontStyles = theme => fontKeys(theme).map(key => fontCache.get(key)?.css)
const canRegisterFont = () => typeof FontFace !== 'undefined' && document.fonts
export const hasArtFontFallback = value => {
  const theme = findArtTheme(value)
  return !!theme && fontKeys(theme).some(key => failedFonts.has(key))
}
// One bounded load per family per session. A failed family stays on a measured
// fallback until reload; exports cannot silently pretend that font is embedded.
function prepareFont(key) {
  const cached = fontCache.get(key)
  if (cached) return cached.promise
  const record = {}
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
      return response.blob()
    })
    .then(blob => new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      // The asset is WOFF2 even when a local server adds a charset parameter.
      reader.readAsDataURL(blob.slice(0, blob.size, 'font/woff2'))
    }))
    .then(async data => {
      if (canRegisterFont()) {
        const face = new FontFace(font.family, `url(${data})`)
        await face.load()
        if (!expired) document.fonts.add(face)
      }
      return `@font-face{font-family:"${font.family}";src:url("${data}") format("woff2");font-weight:normal;font-style:normal;}`
    })
  record.promise = Promise.race([load, deadline]).catch(() => {
    failedFonts.add(key)
    return ''
  }).then(css => {
    record.css = css
    return css
  }).finally(() => clearTimeout(timer))
  fontCache.set(key, record)
  return record.promise
}

export function prepareArtTheme(value) {
  const theme = findArtTheme(value)
  if (!theme) return Promise.resolve('')
  return Promise.all(fontKeys(theme).map(prepareFont)).then(styles => styles.join('\n'))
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
      if (!canRegisterFont()) fontStyle.textContent = embeddedFont
      svg.insertBefore(fontStyle, svg.firstChild)
    }
    const custom = mindMap.getCustomThemeConfig()
    // Manual values at any scope (global, level, node or ancestor) always win.
    const manual = (child, level, key) => custom[key] !== undefined || (custom[level] && custom[level][key] !== undefined) || !!child.getSelfInhertStyle(key)
    const visit = (node, branch) => {
      if (!node) return
      addDecoration(node, theme, id, branch, custom)
      ;(node.children || []).forEach((child, index) => {
        const childBranch = node.isRoot ? index : branch
        const line = node._lines[index]
        if (line) {
          const level = child.layerIndex === 1 ? 'second' : 'node'
          // Respect inherited manual line colors and the upstream rainbow tool.
          if (theme.branchPalette && !manual(child, level, 'lineColor') && !node.getRainbowLineColor(child)) {
            line.stroke({ color: branchColor(theme, childBranch) })
          }
          // Trunk-to-twig hierarchy: attributes only, no extra DOM per line.
          if (theme.lineTaper && !manual(child, level, 'lineWidth')) line.attr('stroke-width', depthValue(theme.lineTaper, child.layerIndex))
          if (theme.lineDash && !manual(child, level, 'lineDasharray')) {
            const dash = depthValue(theme.lineDash, child.layerIndex)
            line.attr('stroke-dasharray', dash || 'none')
          }
          if (theme.lineCap) line.attr('stroke-linecap', theme.lineCap)
        }
        visit(child, childBranch)
      })
    }
    visit(mindMap.renderer.root, 0)
    queueRemeasure()
  }
  const change = async () => {
    const request = ++generation
    const preserveInitialRender = firstLoad && initialFontReady
    firstLoad = false
    const value = mindMap.getTheme()
    const theme = findArtTheme(value)
    pendingRemeasure = null
    if (!theme) return
    if (loadedTheme === value) return
    const styles = loadedFontStyles(theme)
    const fontsReady = styles.every(css => css !== undefined)
    const css = fontsReady ? styles.join('\n') : await prepareArtTheme(value)
    if (disposed || request !== generation || mindMap.getTheme() !== value) return
    loadedTheme = value
    embeddedFont = css
    mindMap.emit('mappop_art_status', { theme: value, fallback: hasArtFontFallback(value) })
    // Reusing the old, connected SVG during font remeasurement makes every
    // rich-text layout read more expensive. Clear it before the queued render.
    if (!preserveInitialRender) {
      pendingRemeasure = value
      queueRemeasure()
    }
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
