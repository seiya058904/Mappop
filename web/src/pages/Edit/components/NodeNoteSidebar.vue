<template>
  <Sidebar ref="sidebar" :title="$t('note.title')">
    <div class="noteContentWrap" ref="noteContentWrap" v-loading="loading"></div>
  </Sidebar>
</template>

<script>
import Sidebar from './Sidebar.vue'
import { mapState, mapMutations } from 'vuex'

export default {
  components: {
    Sidebar
  },
  props: {
    mindMap: {
      type: Object
    }
  },
  data() {
    return {
      loading: false,
      node: null
    }
  },
  computed: {
    ...mapState({
      isDark: state => state.localConfig.isDark,
      activeSidebar: state => state.activeSidebar
    })
  },
  watch: {
    activeSidebar(val) {
      if (val === 'noteSidebar') {
        this.$refs.sidebar.show = true
      } else {
        this.$refs.sidebar.show = false
      }
    }
  },
  created() {
    this.$bus.$on('node_active', this.onNodeActive)
    this.mindMap.on('node_note_click', this.onNodeNoteClick)
    this.mindMap.on('before_set_data', this.onDocumentChange)
  },
  beforeDestroy() {
    this.node = null
    if (this.editor) this.editor.destroy()
    this.$bus.$off('node_active', this.onNodeActive)
    this.mindMap.off('node_note_click', this.onNodeNoteClick)
    this.mindMap.off('before_set_data', this.onDocumentChange)
  },
  methods: {
    ...mapMutations(['setActiveSidebar']),

    onDocumentChange() {
      this.node = null
      this.loading = false
      if (this.activeSidebar === 'noteSidebar') this.setActiveSidebar(null)
    },

    onNodeActive(...args) {
      if (this.activeSidebar !== 'noteSidebar') {
        return
      }
      const nodes = [...args[1]]
      if (nodes.length > 0) {
        if (nodes[0] !== this.node) {
          this.setActiveSidebar(null)
        }
      } else {
        this.setActiveSidebar(null)
      }
    },

    async onNodeNoteClick(node) {
      this.node = node
      this.setActiveSidebar('noteSidebar')
      if (!this.editor) {
        this.loading = true
        try {
          const { default: Viewer } = await import(/* webpackChunkName: "note-viewer" */ '@/utils/noteViewer')
          if (this.node !== node || this.activeSidebar !== 'noteSidebar') return
          if (!this.editor) this.editor = new Viewer({ el: this.$refs.noteContentWrap })
        } catch (error) {
          if (this.node === node && this.activeSidebar === 'noteSidebar') {
            this.$message.error(this.$t('nodeNote.loadError'))
          }
          return
        } finally {
          if (this.node === node) this.loading = false
        }
      }
      this.editor.setMarkdown(node.getData('note'))
    }
  }
}
</script>

<style lang="less" scoped>
.noteContentWrap {
  padding: 12px 20px;
}
</style>
