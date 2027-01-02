import Loading from 'element-ui/lib/loading'

let loadingInstance = null

export const showLoading = () => {
  loadingInstance = Loading.service({
    lock: true
  })
}

export const hideLoading = () => {
    if (loadingInstance) {
        loadingInstance.close()
        loadingInstance = null
    }
  }
  