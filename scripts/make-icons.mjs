// 生成 PWA 图标：纯几何绘制 + 手写 PNG 编码，不依赖任何库
// 图形：一枚挂在环上的锚（纸色底 + 墨色线），与站内的字标气质一致
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const PAPER = [246, 241, 232]
const INK = [43, 41, 38]
const ACCENT = [154, 122, 88]

const crcTable = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePNG(w, h, rgba) {
  const stride = w * 4
  const raw = Buffer.alloc((stride + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ── 几何：归一化坐标 0..1 ──
const dist = (x, y, cx, cy) => Math.hypot(x - cx, y - cy)

function capsule(x, y, ax, ay, bx, by, r) {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = ((x - ax) * dx + (y - ay) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) - r
}

function ring(x, y, cx, cy, r, half, onlyBottom = false) {
  if (onlyBottom && y < cy) return 1
  return Math.abs(dist(x, y, cx, cy) - r) - half
}

// 返回 [r,g,b,a]（a: 0..1 覆盖率由采样平均得到）
function sample(x, y) {
  const lw = 0.036 // 线宽的一半
  const parts = []

  // 顶部圆环
  parts.push({ d: ring(x, y, 0.5, 0.255, 0.062, lw), c: INK })
  // 竖杆（收在锚爪弧线之内，避免穿出底部）
  parts.push({ d: capsule(x, y, 0.5, 0.315, 0.5, 0.700, lw), c: INK })
  // 横杆
  parts.push({ d: capsule(x, y, 0.345, 0.415, 0.655, 0.415, lw), c: INK })
  // 下方弧（锚爪）
  parts.push({ d: ring(x, y, 0.5, 0.545, 0.198, lw, true), c: ACCENT })

  let hit = null
  for (const p of parts) if (p.d < 0) hit = p
  if (!hit) return null
  return hit.c
}

function render(size, scale = 1) {
  const buf = Buffer.alloc(size * size * 4)
  const S = 4 // 4x4 超采样做抗锯齿
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      let cover = 0
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const x = (px + (sx + 0.5) / S) / size
          const y = (py + (sy + 0.5) / S) / size
          const c = sample(0.5 + (x - 0.5) / scale, 0.5 + (y - 0.5) / scale)
          if (c) {
            r += c[0]
            g += c[1]
            b += c[2]
            cover++
          }
        }
      }
      const n = S * S
      const i = (py * size + px) * 4
      const a = cover / n
      if (a === 0) {
        buf[i] = PAPER[0]
        buf[i + 1] = PAPER[1]
        buf[i + 2] = PAPER[2]
      } else {
        buf[i] = Math.round((r / cover) * a + PAPER[0] * (1 - a))
        buf[i + 1] = Math.round((g / cover) * a + PAPER[1] * (1 - a))
        buf[i + 2] = Math.round((b / cover) * a + PAPER[2] * (1 - a))
      }
      buf[i + 3] = 255
    }
  }
  return encodePNG(size, size, buf)
}

const outDir = path.resolve('public/icons')
fs.mkdirSync(outDir, { recursive: true })

const jobs = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.76], // 留安全边距，供 Android 裁切
  ['apple-touch-icon.png', 180, 1],
]

for (const [name, size, scale] of jobs) {
  const png = render(size, scale)
  fs.writeFileSync(path.join(outDir, name), png)
  console.log(`[icons] ${name} ${size}x${size} ${(png.length / 1024).toFixed(1)}KB`)
}
