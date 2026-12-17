// 照片轻量分析：Canvas 像素统计，只做情绪/场景加分项，不生成任何内容
export async function analyzePhoto(file) {
  try {
    const bmp = await createImageBitmap(file)
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 64
    const ctx = c.getContext('2d')
    ctx.drawImage(bmp, 0, 0, 64, 64)
    const d = ctx.getImageData(0, 0, 64, 64).data
    let r = 0
    let g = 0
    let b = 0
    for (let i = 0; i < d.length; i += 4) {
      r += d[i]
      g += d[i + 1]
      b += d[i + 2]
    }
    const n = d.length / 4
    r /= n
    g /= n
    b /= n
    const bright = (r + g + b) / 3 > 140
    const warm = r > b + 12
    const tags = []
    if (warm && bright) tags.push('温暖', '清晨')
    else if (warm && !bright) tags.push('深夜', '思念')
    else if (!warm && bright) tags.push('平静', '海边')
    else tags.push('孤独', '雨夜')
    return { bright, warm, tags }
  } catch {
    return { bright: true, warm: true, tags: [] }
  }
}
