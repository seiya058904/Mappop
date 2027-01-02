import Vue from 'vue'
import store from '@/store'
import Loading from 'element-ui/lib/loading'
import {
  createDocumentSession,
  DRAFT_KEY,
  BACKUP_KEY
} from '@/utils/documentSession.mjs'
import { IMPORT_BYTES, normalizeDocument } from '@/utils/mapDocument.mjs'
import { sanitizeMapData } from '@/utils/sanitizeRichText'

export const saveState = Vue.observable({
  status: 'loading',
  mode: 'browser',
  fileName: '',
  dirty: false,
  issue: '',
  hasBackup: false,
  hasRawRecovery: false
})
export const documentSession = createDocumentSession({
  storage: () => window.localStorage,
  locks: navigator.locks,
  onState: state => {
    Object.assign(saveState, state)
    store.commit('setIsHandleLocalFile', state.mode === 'file')
  }
})

let initialized = null
let documentRequest = 0
export const currentDocument = () =>
  Vue.prototype.getCurrentData
    ? Vue.prototype.getCurrentData()
    : documentSession.snapshot()

export function initializeDocument(fallback) {
  if (window.takeOverApp) return Promise.resolve()
  if (!initialized) {
    initialized = documentSession.initialize(fallback)
    window.addEventListener('storage', event => {
      if (event.key === DRAFT_KEY || event.key === null)
        documentSession.checkRevision()
    })
    const capture = () => {
      // Capture text still inside the input and any debounced viewport changes.
      // Browser drafts can finish synchronously; pending file writes must warn.
      if (Vue.prototype.getMindMapInstance && !documentSession.isChanging()) {
        Vue.prototype.getMindMapInstance().renderer.textEdit.hideEditTextBox()
        documentSession.update(currentDocument())
      }
    }
    window.addEventListener('beforeunload', event => {
      try {
        capture()
        if (!documentSession.hasUnsaved()) return
      } catch (error) {
        // A failed capture cannot establish that the current edit is safe.
      }
      event.preventDefault()
      event.returnValue = ''
    })
    // The engine temporarily removes canvas shortcuts while a node is being
    // typed. Saving must still commit that text, including its latest keystroke.
    window.addEventListener(
      'keydown',
      event => {
        if (
          !(event.ctrlKey || event.metaKey) ||
          event.key.toLowerCase() !== 's' ||
          !Vue.prototype.getMindMapInstance
        )
          return
        event.preventDefault()
        event.stopImmediatePropagation()
        if (documentSession.isChanging()) return
        capture()
        documentSession.flush().catch(() => {})
      },
      true
    )
    window.addEventListener('pagehide', () => {
      // A passive tab close must not create a new draft revision from
      // incidental canvas state and block a waiting writer.
      try {
        const active = document.activeElement
        const map = Vue.prototype.getMindMapInstance && Vue.prototype.getMindMapInstance()
        if (
          store.state.isOutlineEdit ||
          (active && active.matches('.outlineTree .nodeEdit')) ||
          (map && map.renderer.textEdit.isShowTextEdit())
        ) capture()
      } finally {
        documentSession.release()
      }
    })
    window.addEventListener('pageshow', event => {
      if (event.persisted) documentSession.flush().catch(() => {})
    })
  }
  return initialized
}

async function withPausedEditor(action) {
  if (documentSession.isChanging()) throw new Error('busy')
  const editor = Vue.prototype.getMindMapInstance()
  editor.renderer.textEdit.hideEditTextBox()
  // History events are throttled. Flush the live revision to the current
  // binding before a replacement can flush or detach that file.
  if (!window.takeOverApp) documentSession.update(currentDocument())
  const paused = editor.keyCommand.isPause
  editor.keyCommand.pause()
  const loading = Loading.service({ lock: true })
  try {
    return await action()
  } finally {
    loading.close()
    if (!paused) editor.keyCommand.recovery()
  }
}

export function replaceDocument(data, options = {}) {
  documentRequest++
  return withPausedEditor(() => performReplace(data, options))
}

async function performReplace(data, options) {
  const next = sanitizeMapData(normalizeDocument(data, currentDocument()))
  if (window.takeOverApp) {
    const previous = currentDocument()
    window.localStorage.setItem(BACKUP_KEY, JSON.stringify(previous))
    saveState.hasBackup = true
    try {
      await Vue.prototype.replaceCurrentData(next)
    } catch (error) {
      await Vue.prototype.replaceCurrentData(previous)
      throw error
    }
    return
  }
  return documentSession.replace(next, {
    ...options,
    live: currentDocument,
    apply: value => Vue.prototype.replaceCurrentData(value)
  })
}

export function openDocumentFile(handle) {
  const request = ++documentRequest
  const isCurrent = () => request === documentRequest
  return withPausedEditor(async () => {
    // A fresh picker or directory handle can point to the file being edited.
    // Finish the live revision before getFile() snapshots its contents.
    if (documentSession.state.mode === 'file') await documentSession.flush()
    if (!isCurrent()) return
    const file = await handle.getFile()
    if (file.size > IMPORT_BYTES) throw new Error('fileTooLarge')
    const data = JSON.parse(await file.text())
    if (!isCurrent()) return
    return performReplace(data, {
      file: { handle, full: !!data.root },
      isCurrent
    })
  })
}

export async function saveDocumentAs(handle) {
  documentRequest++
  // Resolve the live snapshot after the picker closes; never reload old storage.
  await withPausedEditor(() => documentSession.saveAs(handle, currentDocument))
}

export function createDocumentFile(handle, data) {
  documentRequest++
  const next = normalizeDocument(data, currentDocument())
  return withPausedEditor(() =>
    documentSession.createFile(handle, next, {
      live: currentDocument,
      apply: value => Vue.prototype.replaceCurrentData(value)
    })
  )
}

export function downloadDocument(raw = false) {
  if (!raw && Vue.prototype.getMindMapInstance)
    Vue.prototype.getMindMapInstance().renderer.textEdit.hideEditTextBox()
  const contents = raw
    ? documentSession.rawRecovery()
    : JSON.stringify(currentDocument())
  const blob = new Blob([contents], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = raw ? 'mappop-recovery.json' : 'mappop-copy.smm'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
