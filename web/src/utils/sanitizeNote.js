import DOMPurify from 'dompurify'

// Toast UI ships an embedded sanitizer. Override it for both editor and viewer.
export default html => DOMPurify.sanitize(html, {
  USE_PROFILES: { html: true },
  ADD_ATTR: ['rel', 'target', 'hreflang', 'type'],
  FORBID_TAGS: [
    'input', 'script', 'textarea', 'form', 'button', 'select', 'meta',
    'style', 'link', 'title', 'object', 'base', 'iframe', 'embed'
  ]
})
