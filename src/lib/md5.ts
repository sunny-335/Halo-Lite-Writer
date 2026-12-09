/**
 * 精简 MD5，仅用于生成 Gravatar / Cravatar 头像地址。
 * 输入按 UTF-8 编码，输出 32 位小写十六进制。
 */
export function md5(input: string): string {
  const bytes = new TextEncoder().encode(input)
  const words: number[] = []
  for (let index = 0; index < bytes.length; index += 1) {
    words[index >> 2] = (words[index >> 2] ?? 0) | (bytes[index] << ((index % 4) * 8))
  }
  const bitLength = bytes.length * 8
  words[bytes.length >> 2] = (words[bytes.length >> 2] ?? 0) | (0x80 << ((bytes.length % 4) * 8))
  const totalWords = (((bytes.length + 8) >> 6) + 1) * 16
  while (words.length < totalWords) words.push(0)
  words[totalWords - 2] = bitLength >>> 0
  words[totalWords - 1] = Math.floor(bitLength / 0x100000000)

  const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
  const constants = Array.from({ length: 64 }, (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 0x100000000) >>> 0)

  let a = 0x67452301
  let b = 0xefcdab89
  let c = 0x98badcfe
  let d = 0x10325476

  for (let block = 0; block < totalWords; block += 16) {
    const chunk = words.slice(block, block + 16)
    let prevA = a
    let prevB = b
    let prevC = c
    let prevD = d

    for (let index = 0; index < 64; index += 1) {
      let f: number
      let g: number
      if (index < 16) {
        f = (prevB & prevC) | (~prevB & prevD)
        g = index
      } else if (index < 32) {
        f = (prevD & prevB) | (~prevD & prevC)
        g = (5 * index + 1) % 16
      } else if (index < 48) {
        f = prevB ^ prevC ^ prevD
        g = (3 * index + 5) % 16
      } else {
        f = prevC ^ (prevB | ~prevD)
        g = (7 * index) % 16
      }
      const sum = (prevA + f + constants[index] + chunk[g]) >>> 0
      const shift = shifts[(index % 4) + (index >> 4) * 4]
      const rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0
      const next = (prevB + rotated) >>> 0
      prevA = prevD
      prevD = prevC
      prevC = prevB
      prevB = next
    }

    a = (a + prevA) >>> 0
    b = (b + prevB) >>> 0
    c = (c + prevC) >>> 0
    d = (d + prevD) >>> 0
  }

  const toHex = (value: number): string => Array.from({ length: 4 }, (_, index) => ((value >>> (index * 8)) & 0xff).toString(16).padStart(2, '0')).join('')
  return `${toHex(a)}${toHex(b)}${toHex(c)}${toHex(d)}`
}

/** Cravatar 头像地址（国内由 cravatar 镜像提供）。 */
export function cravatar(hash: string, size = 96): string {
  return `https://cn.cravatar.com/avatar/${hash}?s=${size}&d=mp&r=g`
}
