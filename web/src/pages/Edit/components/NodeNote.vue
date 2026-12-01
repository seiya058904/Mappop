<template>
  <el-dialog
    class="nodeNoteDialog"
    :title="$t('nodeNote.title')"
    :visible.sync="dialogVisible"
    :width="isMobile ? '90%' : '50%'"
    :top="isMobile ? '20px' : '15vh'"
  >
    <!-- <el-input
      type="textarea"
      :autosize="{ minRows: 3, maxRows: 5 }"
      placeholder="请输入内容"
      v-model="note"
    >
    </el-input> -->
    <div class="noteEditor" ref="noteEditor" v-loading="!editorReady" @keyup.stop @keydown.stop></div>
    <!-- <div class="tip">换行请使用：Enter+Shift</div> -->
    <span slot="footer" class="dialog-footer">
      <el-button @click="cancel">{{ $t('dialog.cancel') }}</el-button>
      <el-button type="primary" :disabled="!editorReady" @click="confirm">{{
        $t('dialog.confirm')
      }}</el-button>
    </span>
  </el-dialog>
</template>

<script>
import { isMobile } from 'simple-mind-map/src/utils/index'

// 节点备注内容设置
export default {
  name: 'NodeNote',
  data() {
    return {
      dialogVisible: false,
      activeNodes: [],
      editorReady: false,
      isMobile: isMobile()
    }
  },
  watch: {
    dialogVisible(val, oldVal) {
      if (!val && oldVal) {
        this.noteRequest = null
        this.noteTargets = null
        this.editorReady = false
        this.$bus.$emit('endTextEdit')
      }
    }
  },
  created() {
    this.$bus.$on('node_active', this.handleNodeActive)
    this.$bus.$on('showNodeNote', this.handleShowNodeNote)
    this.$bus.$on('before_set_data', this.cancel)
  },
  beforeDestroy() {
    this.noteRequest = null
    if (this.editor) this.editor.destroy()
    this.$bus.$off('node_active', this.handleNodeActive)
    this.$bus.$off('showNodeNote', this.handleShowNodeNote)
    this.$bus.$off('before_set_data', this.cancel)
  },
  methods: {
    handleNodeActive(...args) {
      this.activeNodes = [...args[1]]
    },

    async handleShowNodeNote(node) {
      const targets = node ? [node] : this.activeNodes
      if (!targets.length) return
      const note = targets[0].getData('note') || ''
      this.noteTargets = targets
      this.editorReady = false
      this.$bus.$emit('startTextEdit')
      this.dialogVisible = true
      const request = Symbol()
      this.noteRequest = request
      await this.$nextTick()
      if (this.noteRequest !== request) return
      try {
        if (!this.editor) {
          const { default: Editor } = await import(/* webpackChunkName: "note-editor" */ '@/utils/noteEditor')
          if (this.noteRequest !== request) return
          this.editor = new Editor({
            el: this.$refs.noteEditor,
            height: '500px',
            initialEditType: 'markdown',
            previewStyle: 'vertical'
          })
        }
        this.editor.setMarkdown(note)
        this.editorReady = true
      } catch (error) {
        if (this.noteRequest !== request) return
        this.cancel()
        this.$message.error(this.$t('nodeNote.loadError'))
      }
    },

    cancel() {
      this.noteRequest = null
      this.noteTargets = null
      this.editorReady = false
      this.dialogVisible = false
    },

    confirm() {
      if (!this.editorReady) return
      const note = this.editor.getMarkdown()
      this.noteTargets.forEach(node => node.setNote(note))
      this.cancel()
    }
  }
}
</script>

<style lang="less" scoped>
.nodeNoteDialog {
  .tip {
    margin-top: 5px;
    color: #dcdfe6;
  }
}
</style>
