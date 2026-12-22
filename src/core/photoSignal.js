// 照片轻量分析：Canvas 像素特征 + JPEG 拍摄时间，只做情绪/场景加分项，不生成任何内容。
// 全部在本机完成，图片不上传。

function readTakenAt(buf) {
  try {
    let off = -1
    for (let i = 0; i < buf.length - 6; i++) {
      if (buf[i] === 0x45 && buf[i + 1] === 0x78 && buf[i + 2] === 0x69 && buf[i + 3] === 0x66 && buf[i + 4] === 0 && buf[i + 5] === 0) {
        off = i + 6
        break
      }
    }
    if (off < 0) return null
    const view = new DataView(buf.buffer, buf.byteOffset + off)
    const le = view.getUint16(0, false) === 0x4949 // 'II' = little-endian
    const readIFD = (base) => {
      const count = view.getUint16(base, le)
      const out = {}
      for (let i = 0; i < count; i++) {
        const e = base + 2 + i * 12
        const tag = view.getUint16(e, le)
        const type = view.getUint16(e + 2, le)
        const n = view.getUint32(e + 4, le)
        if (type === 2) {
          const start = n > 4 ? view.getUint32(e + 8, le) : e + 8
          let s = ''
          for (let k = 0; k < n - 1 && k < 24; k++) s += String.fromCharCode(view.getUint8(start + k))
          out[tag] = s
        } else if (type === 3) {
          out[tag] = view.getUint16(e + 8, le)
        } else if (type === 4) {
          out[tag] = view.getUint32(e + 8, le)
        }
      }
      return out
    }
    const ifd = readIFD(view.getUint32(4, le))
    const sub = ifd[0x8769] ? readIFD(ifd[0x8769]) : {}
    return sub[0x9003] || ifd[0x0132] || null
  } catch {
    return null
  }
}

export async function analyzePhoto(file) {
  try {
    const [bmp, head] = await Promise.all([
      createImageBitmap(file),
      /jpe?g/i.test(file.type || '')
        ? file.slice(0, 96 * 1024).arrayBuffer().then((b) => new Uint8Array(b))
        : Promise.resolve(null),
    ])

    const c = document.createElement('canvas')
    c.width = 64
    c.height = 64
    const ctx = c.getContext('2d')
    ctx.drawImage(bmp, 0, 0, 64, 64)
    const d = ctx.getImageData(0, 0, 64, 64).data

    let r = 0
    let g = 0
    let b = 0
    let luma = 0
    let luma2 = 0
    let sat = 0
    let sky = 0
    let skyN = 0
    let green = 0
    let water = 0
    let waterN = 0
    const n = d.length / 4
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i]
      const G = d[i + 1]
      const B = d[i + 2]
      r += R
      g += G
      b += B
      const L = 0.299 * R + 0.587 * G + 0.114 * B
      luma += L
      luma2 += L * L
      const mx = Math.max(R, G, B)
      const mn = Math.min(R, G, B)
      sat += mx === 0 ? 0 : (mx - mn) / mx
      const idx = i / 4
      const y = Math.floor(idx / 64)
      const row = idx % 64
      if (y < 21) {
        skyN++
        if (L > 95 && B >= R - 8) sky++
      }
      if (y > 31) {
        waterN++
        if (L > 45 && B >= R && mx - mn < 70) water++
      }
      if (G > R + 8 && G > B + 8 && G > 55) green++
    }
    const avgR = r / n
    const avgG = g / n
    const avgB = b / n
    const avgL = luma / n
    const contrast = Math.sqrt(Math.max(0, luma2 / n - avgL * avgL))
    const avgSat = sat / n
    const warmth = avgR - avgB
    const bright = avgL > 130
    const warm = warmth > 10

    const tags = []
    let label = ''
    // 阈值是按真实素材量出来的（10 张场景图的 avgL / sat / 冷暖 / 天空占比 / 蓝偏移）
    const blue = avgB - avgR
    if (avgL < 62) {
      tags.push('深夜', '孤独')
      label = '像夜色很重的时刻'
    } else if (blue > 42 && avgL > 150) {
      tags.push('冬日', '平静')
      label = '像雪后的冷光'
    } else if (blue > 22 && water / waterN > 0.55 && avgL < 145) {
      tags.push('雨夜', '孤独')
      label = '像雨天的窗'
    } else if (water / waterN > 0.22 && sky / skyN > 0.35 && blue < 12 && avgL > 150) {
      tags.push('海边', '平静')
      label = '像海边的开阔'
    } else if (warmth > 18 && sky / skyN > 0.35) {
      tags.push('黄昏', '温暖')
      label = '像傍晚的天光'
    } else if (warmth > 12) {
      tags.push('温暖')
      label = '偏暖的光线'
    } else if (sky / skyN > 0.6) {
      tags.push('清晨', '平静')
      label = '像开阔的天光'
    } else if (avgL < 90) {
      tags.push('深夜', '孤独')
      label = '偏暗的夜色'
    } else if (green / n > 0.15) {
      tags.push('故地', '平静')
      label = '像有树的旧地方'
    } else {
      tags.push('平静')
      label = '安静的画面'
    }

    // 拍摄时间比像素更可靠：能读到 EXIF 就用它校正场景
    const stamp = head ? readTakenAt(head) : null
    let hour = null
    if (stamp) {
      const m = /(\d{4}):(\d{2}):(\d{2})[ T](\d{2})/.exec(stamp)
      if (m) hour = Number(m[4])
    }
    let byTime = null
    if (hour !== null) {
      if (hour >= 22 || hour < 5) byTime = '深夜'
      else if (hour < 9) byTime = '清晨'
      else if (hour >= 17 && hour < 20) byTime = '黄昏'
    }
    if (byTime && !tags.includes(byTime)) {
      tags.unshift(byTime)
      label += `（拍于${byTime}）`
    }

    return { bright, warm, tags: [...new Set(tags)].slice(0, 3), label, contrast, avgL, avgSat }
  } catch {
    return { bright: true, warm: true, tags: [], label: '' }
  }
}
