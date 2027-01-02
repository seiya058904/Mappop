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

  //  直接将不透明 Canvas RGB 像素经浏览器原生 Flate 压缩嵌入单页 PDF，避免 PNG 编码与纯 JS PNG 解码重压
  async pdfFromCanvas(canvas) {
    const {
      PDFDocument,
      pushGraphicsState,
      translate,
      scale,
      drawObject,
      popGraphicsState
    } = await this.preparePdf()
    const width = canvas.width
    const height = canvas.height
    const ctx = canvas.getContext('2d')
    const rgba = ctx.getImageData(0, 0, width, height).data
    const pixelCount = width * height
    const rgb = new Uint8Array(pixelCount * 3)
    for (let src = 0, dst = 0; dst < rgb.length; src += 4, dst += 3) {
      rgb[dst] = rgba[src]
      rgb[dst + 1] = rgba[src + 1]
      rgb[dst + 2] = rgba[src + 2]
    }
    const cs = new CompressionStream('deflate')
    const writer = cs.writable.getWriter()
    const compressedPromise = new Response(cs.readable).arrayBuffer()
    writer.write(rgb)
    writer.close()
    const compressed = new Uint8Array(await compressedPromise)
    const pdfDoc = await PDFDocument.create()
    const page = pdfDoc.addPage()
    page.setSize(width, height)
    const imageStream = pdfDoc.context.stream(compressed, {
      Type: 'XObject',
      Subtype: 'Image',
      BitsPerComponent: 8,
      Width: width,
      Height: height,
      ColorSpace: 'DeviceRGB',
      Filter: 'FlateDecode'
    })
    const imageRef = pdfDoc.context.register(imageStream)
    const imageKey = page.node.newXObject('Image', imageRef)
    page.pushOperators(
      pushGraphicsState(),
      translate(0, 0),
      scale(width, height),
      drawObject(imageKey),
      popGraphicsState()
    )
    return readBlob(new Blob([await pdfDoc.save()]))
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
