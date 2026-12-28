import '@toast-ui/editor/dist/toastui-editor.css'
import customHTMLSanitizer from './sanitizeNote'
import Editor from '@toast-ui/editor'

export default class extends Editor {
  constructor(options) {
    super({ ...options, customHTMLSanitizer })
  }
}
