<template>
  <span style="display:none"></span>
</template>

<script>
export default {
  props: {
    mindMap: {
      type: Object,
      default() {
        return null
      }
    }
  },
  mounted() {
    this.mindMap.on('node_img_dblclick', this.onNodeTmgDblclick)
  },
  beforeDestroy() {
    this.mindMap.off('node_img_dblclick', this.onNodeTmgDblclick)
    if (this.viewer) {
      this.viewer.destroy()
      this.viewer = null
    }
  },
  methods: {
    async onNodeTmgDblclick(node, e) {
      e.stopPropagation()
      e.preventDefault()
      const url = node.getImageUrl()
      if (!url) return
      const [{ default: Viewer }] = await Promise.all([
        import(/* webpackChunkName: "image-viewer" */ 'viewerjs'),
        import(/* webpackChunkName: "image-viewer" */ 'viewerjs/dist/viewer.css')
      ])
      if (this._isDestroyed) return
      if (this.viewer) {
        this.viewer.destroy()
        this.viewer = null
      }
      const img = document.createElement('img')
      img.src = url
      const viewer = new Viewer(img, {
        hidden: () => {
          viewer.destroy()
          if (this.viewer === viewer) this.viewer = null
        }
      })
      this.viewer = viewer
      viewer.show()
    }
  }
}
</script>

<style></style>
