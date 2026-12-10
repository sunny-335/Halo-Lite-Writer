/** 远端版本信息。 */
export interface RemoteVersion {
  version: string
  /** 项目仓库地址，便于在更新卡片中跳转查看。 */
  repository: string
}

const REPOSITORY = 'https://github.com/sunny-335/HaloQuill'
const PACKAGE_URL = 'https://raw.githubusercontent.com/sunny-335/HaloQuill/main/package.json'

/** 读取默认分支上的 package.json 版本号，作为「最新版本」。 */
export async function fetchLatestVersion(): Promise<RemoteVersion> {
  const response = await fetch(`${PACKAGE_URL}?t=${Date.now()}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = (await response.json()) as { version?: string }
  if (!data.version) throw new Error('远端 package.json 缺少 version 字段')
  return { version: data.version, repository: REPOSITORY }
}

interface ParsedVersion {
  nums: number[]
  pre: string
}

function parseVersion(value: string): ParsedVersion {
  const [core, pre = ''] = value.replace(/^v/i, '').trim().split('-')
  const nums = core.split('.').map((part) => Number.parseInt(part, 10) || 0)
  while (nums.length < 3) nums.push(0)
  return { nums: nums.slice(0, 3), pre }
}

/** 比较语义化版本：a 大于 b 返回正数，相等返回 0，小于返回负数。 */
export function compareVersion(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)
  for (let i = 0; i < 3; i += 1) {
    if (left.nums[i] !== right.nums[i]) return left.nums[i] - right.nums[i]
  }
  // 同一主版本下，预发布版本（如 -beta）小于正式版本。
  if (left.pre === right.pre) return 0
  if (!left.pre) return 1
  if (!right.pre) return -1
  return left.pre.localeCompare(right.pre)
}

/** 远端版本是否比当前版本新。 */
export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersion(latest, current) > 0
}
