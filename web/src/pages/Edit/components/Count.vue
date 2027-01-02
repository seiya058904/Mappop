<template>
  <div class="countContainer" :class="{ isDark: isDark }">
    <div class="item">
      <span class="name">{{ $t('count.words') }}</span>
      <span class="value">{{ words }}</span>
    </div>
    <div class="item">
      <span class="name">{{ $t('count.nodes') }}</span>
      <span class="value">{{ num }}</span>
    </div>
  </div>
</template>

<script>
import { mapState } from 'vuex'

// 字数及节点数量统计
let countEl = document.createElement('div')
export default {
  props: {
    mindMap: {
      type: Object
    }
  },
  data() {
    return {
      textStr: '',
      words: 0,
      num: 0
    }
  },
  computed: {
    ...mapState({
      isDark: state => state.localConfig.isDark
    })
  },
  created() {
    this.$bus.$on('data_change', this.onDataChange)
    if (this.mindMap) {
      this.onDataChange(this.mindMap.getData())
    }
  },
  beforeDestroy() {
    this.$bus.$off('data_change', this.onDataChange)
  },
  methods: {
    // 监听数据变化
    onDataChange(data) {
      if (!data) {
        this.num = 0
        this.words = 0
        return
      }
      let num = 0
      let plainLen = 0
      const richParts = []
      const stack = [data]
      while (stack.length > 0) {
        const cur = stack.pop()
        if (!cur) continue
        num++
        const nodeData = cur.data
        if (nodeData && nodeData.text != null) {
          const text = String(nodeData.text)
          if (nodeData.richText) {
            richParts.push(text)
          } else {
            plainLen += text.length
          }
        }
        const children = cur.children
        if (children && children.length > 0) {
          for (let i = children.length - 1; i >= 0; i--) {
            stack.push(children[i])
          }
        }
      }
      let richLen = 0
      if (richParts.length > 0) {
        countEl.innerHTML = richParts.join('')
        richLen = countEl.textContent.length
        countEl.textContent = ''
      }
      this.num = num
      this.words = plainLen + richLen
    }
  }
}
</script>

<style lang="less" scoped>
.countContainer {
  padding: 0 12px;
  position: fixed;
  left: 20px;
  bottom: 20px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(24, 22, 40, 0.07);
  border-radius: 999px;
  box-shadow: 0 4px 14px rgba(24, 22, 40, 0.06);
  backdrop-filter: blur(10px);
  height: 26px;
  line-height: 26px;
  font-size: 12px;
  display: flex;

  &.isDark {
    background: rgba(31, 34, 41, 0.92);
    border-color: rgba(255, 255, 255, 0.08);

    .item {
      color: hsla(0, 0%, 100%, 0.75);
    }
  }

  .item {
    color: #5a5562;
    margin-right: 15px;
    font-variant-numeric: tabular-nums;

    &:last-of-type {
      margin-right: 0;
    }

    .name {
      margin-right: 5px;
    }
  }
}

@media screen and (max-width: 900px) {
  .countContainer {
    display: none;
  }
}
</style>
