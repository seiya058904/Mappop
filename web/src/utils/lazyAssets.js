// Lazy-load large optional editor catalogs (549KB SVG icons, stickers, KaTeX Formula)
// only when the active map uses them or the user opens the corresponding tool.
let iconsCache = null
let iconsPromise = null
let imagesCache = null
let imagesPromise = null
let formulaPromise = null
let classicThemesCache = null
let classicThemesPromise = null

export const getLoadedNodeIcons = () => iconsCache
export const getLoadedClassicThemes = () => classicThemesCache
export const isBuiltinOrArtTheme = value =>
  !value || value === 'default' || String(value).startsWith('mappop-')

export function loadClassicThemes(MindMap) {
  if (classicThemesCache) {
    if (MindMap && !classicThemesCache.registered.has(MindMap)) {
      classicThemesCache.Themes.init(MindMap)
      classicThemesCache.registered.add(MindMap)
    }
    return Promise.resolve(classicThemesCache)
  }
  if (!classicThemesPromise) {
    classicThemesPromise = Promise.all([
      import(/* webpackChunkName: "classic-themes" */ 'simple-mind-map-plugin-themes'),
      import(/* webpackChunkName: "classic-themes" */ 'simple-mind-map-plugin-themes/themeImgMap'),
      import(/* webpackChunkName: "classic-themes" */ 'simple-mind-map-plugin-themes/themeList')
    ]).then(([themesMod, imgMapMod, listMod]) => {
      const Themes = themesMod.default || themesMod
      const themeImgMap = imgMapMod.default || imgMapMod
      const themeList = listMod.default || listMod
      const registered = new WeakSet()
      if (MindMap) {
        Themes.init(MindMap)
        registered.add(MindMap)
      }
      classicThemesCache = { Themes, themeImgMap, themeList, registered }
      return classicThemesCache
    })
  }
  return classicThemesPromise.then(cache => {
    if (MindMap && !cache.registered.has(MindMap)) {
      cache.Themes.init(MindMap)
      cache.registered.add(MindMap)
    }
    return cache
  })
}

export function loadNodeIcons() {
  if (iconsCache) return Promise.resolve(iconsCache)
  if (!iconsPromise) {
    iconsPromise = import(/* webpackChunkName: "node-icons" */ '@/config/icon').then(mod => {
      iconsCache = mod.default || mod
      return iconsCache
    })
  }
  return iconsPromise
}

export function loadNodeImages() {
  if (imagesCache) return Promise.resolve(imagesCache)
  if (!imagesPromise) {
    imagesPromise = import(/* webpackChunkName: "node-stickers" */ '@/config/image').then(mod => {
      imagesCache = mod.default || mod
      return imagesCache
    })
  }
  return imagesPromise
}

export async function ensureFormulaPlugin(mindMap) {
  if (!mindMap) return null
  if (mindMap.formula) return mindMap.formula
  if (!formulaPromise) {
    formulaPromise = import(/* webpackChunkName: "formula-katex" */ 'simple-mind-map/src/plugins/Formula.js').then(mod => mod.default || mod)
  }
  const Formula = await formulaPromise
  if (!mindMap.formula && !mindMap._isDestroyed) {
    mindMap.addPlugin(Formula)
  }
  return mindMap.formula
}

export function scanTreeOptionalFeatures(root) {
  let hasIcons = false
  let hasFormula = false
  if (!root) return { hasIcons, hasFormula }
  const stack = [root]
  while (stack.length > 0 && (!hasIcons || !hasFormula)) {
    const node = stack.pop()
    if (!node) continue
    const data = node.data
    if (data) {
      if (!hasIcons && Array.isArray(data.icon) && data.icon.length > 0) {
        hasIcons = true
      }
      if (!hasFormula && typeof data.text === 'string' && data.text.indexOf('ql-formula') !== -1) {
        hasFormula = true
      }
    }
    const children = node.children
    if (children && children.length > 0) {
      for (let i = children.length - 1; i >= 0; i--) {
        stack.push(children[i])
      }
    }
  }
  return { hasIcons, hasFormula }
}
