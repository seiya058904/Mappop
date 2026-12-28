import '@toast-ui/editor/dist/toastui-editor-viewer.css'
import customHTMLSanitizer from './sanitizeNote'
import Viewer from '@toast-ui/editor/dist/toastui-editor-viewer'

export default class extends Viewer {
  constructor(options) {
    super({ ...options, customHTMLSanitizer })
  }
}
