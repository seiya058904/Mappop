import { readBlob } from '../utils/index'

//  导出PDF插件，需要通过Export插件使用
class ExportPDF {
  //  构造函数
  constructor(opt) {
    this.mindMap = opt.mindMap
  }

  preparePdf() {
    return import(/* webpackChunkName: "export-pdf" */ 'pdf-lib')
  }

  //  使用pdf-lib库导出为pdf
  async pdf(img) {
    const [{ PDFDocument }, image] = await Promise.all([
      this.preparePdf(),
      new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = reject
        image.src = img
      })
    ])
    const { width, height } = image
    const pdfDoc = await PDFDocument.create()
    const page = pdfDoc.addPage()
    page.setSize(width, height)
    const pngImage = await pdfDoc.embedPng(img)
    page.drawImage(pngImage, { x: 0, y: 0, width, height })
    return readBlob(new Blob([await pdfDoc.save()]))
  }
}

ExportPDF.instanceName = 'doExportPDF'

export default ExportPDF
