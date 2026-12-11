import { createServer } from 'node:http'
import {
  constants as cryptoConstants,
  createCipheriv,
  createDecipheriv,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  privateDecrypt,
  randomBytes,
} from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push'

let DatabaseSync
try {
  ({ DatabaseSync } = await import('node:sqlite'))
} catch {
  console.error('[haloquill] 当前 Node 不支持内置 node:sqlite。请使用 Node 24+，或 Node 22.5+ 并加 --experimental-sqlite 参数运行。')
  process.exit(1)
}

const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const distDir = join(rootDir, 'dist')
const dataDir = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : join(rootDir, 'data')
const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? '0.0.0.0'
const MAX_BODY = 32 * 1024
// 账号数据（配置 + 草稿密文）单次提交可能包含多篇长文，单独放宽上限。
const MAX_ACCOUNT_BODY = 16 * 1024 * 1024
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/
const MAX_ACCOUNT_ITEMS = 400
const MAX_ITEM_DATA = 4 * 1024 * 1024

mkdirSync(dataDir, { recursive: true })

/**
 * 数据库落盘加密：除了客户端已做的 AES-GCM，服务器再用独立主密钥封装一层。
 * 主密钥优先读环境变量 DATA_KEY（base64 的 32 字节），否则自动生成到数据目录的
 * secret.key 文件（权限 0600）。数据库与密钥分开存放，单独拖库无法解密。
 */
function loadDataKey() {
  const fromEnv = process.env.DATA_KEY?.trim()
  if (fromEnv) {
    const key = Buffer.from(fromEnv, 'base64')
    if (key.length !== 32) throw new Error('DATA_KEY 必须是 base64 编码的 32 字节密钥')
    return key
  }
  const keyPath = join(dataDir, 'secret.key')
  if (existsSync(keyPath)) {
    const key = Buffer.from(readFileSync(keyPath, 'utf8').trim(), 'base64')
    if (key.length !== 32) throw new Error(`主密钥文件 ${keyPath} 已损坏，请恢复备份或重新配置 DATA_KEY`)
    return key
  }
  const generated = randomBytes(32)
  writeFileSync(keyPath, generated.toString('base64'), { mode: 0o600 })
  console.log(`[haloquill] 已生成数据主密钥：${keyPath}（请随数据卷一起备份）`)
  return generated
}

const dataKey = loadDataKey()
const ENC_PREFIX = 'enc:v1:'

/**
 * AI 配置上传的传输密钥对：浏览器用公钥加密请求体，只有本服务器能解密。
 * 私钥落盘到数据目录（0600），即使请求日志或代理记录了请求体，也拿不到明文 API Key。
 */
function loadAiTransportKey() {
  const keyPath = join(dataDir, 'ai-transport.key')
  if (existsSync(keyPath)) {
    try {
      const privateKey = createPrivateKey({
        key: Buffer.from(readFileSync(keyPath, 'utf8').trim(), 'base64'),
        format: 'der',
        type: 'pkcs8',
      })
      const publicKey = createPublicKey(privateKey).export({ format: 'der', type: 'spki' })
      return { privateKey, publicKey: Buffer.from(publicKey).toString('base64') }
    } catch (error) {
      throw new Error(`AI 传输密钥文件 ${keyPath} 已损坏：${error instanceof Error ? error.message : error}`)
    }
  }
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  })
  writeFileSync(keyPath, pair.privateKey.toString('base64'), { mode: 0o600 })
  return {
    privateKey: createPrivateKey({ key: pair.privateKey, format: 'der', type: 'pkcs8' }),
    publicKey: pair.publicKey.toString('base64'),
  }
}

const aiTransportKeys = loadAiTransportKey()

/**
 * Web Push 用的 VAPID 密钥对（P-256）：标识推送发送方身份，浏览器据此校验推送来源。
 * 私钥落盘到数据目录（0600），公钥通过 /app-api/push/public-key 暴露给前端用于订阅。
 * 丢失后重新生成会让旧订阅失效，用户需要在应用里重新开启推送。
 */
function loadVapidKeys() {
  const keyPath = join(dataDir, 'vapid.keys')
  if (existsSync(keyPath)) {
    try {
      const raw = JSON.parse(readFileSync(keyPath, 'utf8').trim())
      if (raw && typeof raw.publicKey === 'string' && typeof raw.privateKey === 'string') {
        return { publicKey: raw.publicKey, privateKey: raw.privateKey }
      }
    } catch (error) {
      throw new Error(`VAPID 密钥文件 ${keyPath} 已损坏：${error instanceof Error ? error.message : error}`)
    }
  }
  const keys = generateVAPIDKeys()
  writeFileSync(keyPath, JSON.stringify(keys), { mode: 0o600 })
  console.log(`[haloquill] 已生成 Web Push VAPID 密钥：${keyPath}（请随数据卷一起备份）`)
  return keys
}
const vapidKeys = loadVapidKeys()
// subject 必须是 mailto: 或 https: 地址，否则 web-push 会在发送时抛错导致推送静默失败。
const rawVapidSubject = process.env.PUSH_VAPID_SUBJECT?.trim() || ''
const vapidSubject = /^(mailto:|https:)/i.test(rawVapidSubject) ? rawVapidSubject : 'mailto:push@haloquill.local'
setVapidDetails(vapidSubject, vapidKeys.publicKey, vapidKeys.privateKey)

/** 解密浏览器上传的 AI 配置：RSA-OAEP 解出 AES 密钥，再 AES-GCM 解出 JSON。 */
function decryptAiUpload(envelope) {
  if (!envelope || typeof envelope !== 'object') throw new Error('缺少加密数据')
  const { key, iv, tag, data } = envelope
  if ([key, iv, tag, data].some((value) => typeof value !== 'string' || !value)) {
    throw new Error('加密数据格式不正确')
  }
  const aesKey = privateDecrypt(
    { key: aiTransportKeys.privateKey, padding: cryptoConstants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(key, 'base64'),
  )
  const decipher = createDecipheriv('aes-256-gcm', aesKey, Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
  return JSON.parse(plain)
}

/** 用主密钥加密单个字段值，带版本前缀便于后续算法升级。 */
function seal(value) {
  if (value === null || value === undefined) return null
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', dataKey, iv)
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()])
  return `${ENC_PREFIX}${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`
}

/** 解密字段值；未加密的历史数据原样返回，便于平滑迁移。 */
function unseal(value) {
  if (typeof value !== 'string' || !value.startsWith(ENC_PREFIX)) return value
  const [iv, tag, data] = value.slice(ENC_PREFIX.length).split(':')
  const decipher = createDecipheriv('aes-256-gcm', dataKey, Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}

/** 用户名查找键：HMAC 后存库，避免明文用户名被直接枚举。 */
function usernameHash(username) {
  return createHmac('sha256', dataKey).update(username.trim().toLowerCase()).digest('hex')
}
const db = new DatabaseSync(join(dataDir, 'pat-store.db'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS pat_store (
    fingerprint TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_hash TEXT,
    site_url TEXT,
    salt TEXT NOT NULL,
    iv TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`)
// 兼容旧数据库：补充用于「用户名 → 站点域名」查找的 HMAC 字段。
const patColumns = db.prepare("SELECT name FROM pragma_table_info('pat_store')").all()
if (!patColumns.some((column) => column.name === 'site_url')) {
  db.exec('ALTER TABLE pat_store ADD COLUMN site_url TEXT')
}
if (!patColumns.some((column) => column.name === 'username_hash')) {
  db.exec('ALTER TABLE pat_store ADD COLUMN username_hash TEXT')
}
const selectPat = db.prepare('SELECT username, salt, iv, data, updated_at FROM pat_store WHERE fingerprint = ?')
const selectBoundSite = db.prepare(`
  SELECT username, site_url FROM pat_store
  WHERE username_hash = ? AND site_url IS NOT NULL
  ORDER BY updated_at DESC
  LIMIT 1
`)
const upsertPat = db.prepare(`
  INSERT INTO pat_store (fingerprint, username, username_hash, site_url, salt, iv, data, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(fingerprint) DO UPDATE SET
    username = excluded.username,
    username_hash = excluded.username_hash,
    site_url = COALESCE(excluded.site_url, pat_store.site_url),
    salt = excluded.salt,
    iv = excluded.iv,
    data = excluded.data,
    updated_at = excluded.updated_at
`)
const allPats = db.prepare('SELECT fingerprint, username, username_hash, site_url, salt, iv, data FROM pat_store')
const updateMigratedPat = db.prepare(`
  UPDATE pat_store SET username = ?, username_hash = ?, site_url = ?, salt = ?, iv = ?, data = ?
  WHERE fingerprint = ?
`)
const deletePat = db.prepare('DELETE FROM pat_store WHERE fingerprint = ?')

db.exec(`
  CREATE TABLE IF NOT EXISTS account_data (
    fingerprint TEXT NOT NULL,
    kind TEXT NOT NULL,
    item_key TEXT NOT NULL,
    iv TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (fingerprint, kind, item_key)
  );
`)
const selectAccountItems = db.prepare(
  'SELECT kind, item_key, iv, data, updated_at FROM account_data WHERE fingerprint = ?',
)
const upsertAccountItem = db.prepare(`
  INSERT INTO account_data (fingerprint, kind, item_key, iv, data, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(fingerprint, kind, item_key) DO UPDATE SET
    iv = excluded.iv,
    data = excluded.data,
    updated_at = excluded.updated_at
`)
const deleteAccountItem = db.prepare('DELETE FROM account_data WHERE fingerprint = ? AND kind = ? AND item_key = ?')
const deleteAccountAll = db.prepare('DELETE FROM account_data WHERE fingerprint = ?')
const allAccountRows = db.prepare('SELECT fingerprint, kind, item_key, iv, data, updated_at FROM account_data')
const updateAccountSecrets = db.prepare(`
  UPDATE account_data SET iv = ?, data = ? WHERE fingerprint = ? AND kind = ? AND item_key = ?
`)

// AI 供应商配置（含密钥）落盘加密保存，聊天请求由本地服务器直接转发，密钥不回传浏览器。
db.exec(`
  CREATE TABLE IF NOT EXISTS ai_provider_store (
    owner TEXT NOT NULL,
    provider_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (owner, provider_id)
  );
`)
const selectAiProviders = db.prepare('SELECT provider_id, payload FROM ai_provider_store WHERE owner = ?')
const selectAiProvider = db.prepare('SELECT payload FROM ai_provider_store WHERE owner = ? AND provider_id = ?')
const upsertAiProvider = db.prepare(`
  INSERT INTO ai_provider_store (owner, provider_id, payload, updated_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(owner, provider_id) DO UPDATE SET
    payload = excluded.payload,
    updated_at = excluded.updated_at
`)
const deleteAiProviders = db.prepare('DELETE FROM ai_provider_store WHERE owner = ?')

/**
 * Web Push 订阅与轮询凭据：
 * - push_account：每个账号一份，保存加密后的 Halo 站点地址与只读令牌，以及「已推送水位线」，
 *   服务器用它后台轮询新评论。没有活跃订阅时会删除该行（连令牌一起清掉）。
 * - push_subscription：一个账号可在多台设备订阅，每条记录一个浏览器推送端点。
 */
db.exec(`
  CREATE TABLE IF NOT EXISTS push_account (
    fingerprint TEXT PRIMARY KEY,
    site_url TEXT NOT NULL,
    token TEXT NOT NULL,
    comment_watermark TEXT,
    thread_state TEXT,
    updated_at TEXT NOT NULL
  );
`)
db.exec(`
  CREATE TABLE IF NOT EXISTS push_subscription (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fingerprint TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_push_sub_fp ON push_subscription(fingerprint);
`)
const selectPushAccount = db.prepare(
  'SELECT fingerprint, site_url, token, comment_watermark, thread_state, updated_at FROM push_account WHERE fingerprint = ?',
)
const upsertPushAccount = db.prepare(`
  INSERT INTO push_account (fingerprint, site_url, token, comment_watermark, thread_state, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(fingerprint) DO UPDATE SET
    site_url = excluded.site_url,
    token = excluded.token,
    comment_watermark = excluded.comment_watermark,
    thread_state = excluded.thread_state,
    updated_at = excluded.updated_at
`)
const deletePushAccount = db.prepare('DELETE FROM push_account WHERE fingerprint = ?')
const updatePushAccountState = db.prepare('UPDATE push_account SET comment_watermark = ?, thread_state = ? WHERE fingerprint = ?')
const allPushAccounts = db.prepare('SELECT fingerprint, site_url, token, comment_watermark, thread_state FROM push_account')
const selectPushSubs = db.prepare('SELECT id, fingerprint, endpoint, p256dh, auth, enabled FROM push_subscription WHERE fingerprint = ?')
const countPushSubs = db.prepare('SELECT COUNT(*) AS n FROM push_subscription WHERE fingerprint = ? AND enabled = 1')
const selectPushSubState = db.prepare('SELECT enabled FROM push_subscription WHERE fingerprint = ? AND endpoint = ?')
const upsertPushSub = db.prepare(`
  INSERT INTO push_subscription (fingerprint, endpoint, p256dh, auth, enabled, created_at)
  VALUES (?, ?, ?, ?, 1, ?)
  ON CONFLICT(endpoint) DO UPDATE SET
    fingerprint = excluded.fingerprint,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    enabled = 1
`)
const deletePushSubByEndpoint = db.prepare('DELETE FROM push_subscription WHERE fingerprint = ? AND endpoint = ?')
const disablePushSub = db.prepare('UPDATE push_subscription SET enabled = 0 WHERE id = ?')
// 浏览器会悄悄轮换推送端点（尤其移动端），按旧端点找回订阅后原地换新，避免推送静默失效。
const selectPushSubByEndpoint = db.prepare(
  'SELECT id, fingerprint, endpoint, p256dh, auth, enabled FROM push_subscription WHERE endpoint = ?',
)

/** 启动时把历史明文行迁移为落盘加密，并补齐用户名 HMAC 查找键。 */
function migrateSecretsAtRest() {
  let migrated = 0
  try {
    for (const row of allPats.all()) {
      if (row.username_hash && String(row.username).startsWith(ENC_PREFIX) && String(row.data).startsWith(ENC_PREFIX)) continue
      const username = unseal(row.username)
      updateMigratedPat.run(
        seal(username),
        usernameHash(username),
        row.site_url == null ? null : seal(unseal(row.site_url)),
        seal(unseal(row.salt)),
        seal(unseal(row.iv)),
        seal(unseal(row.data)),
        row.fingerprint,
      )
      migrated += 1
    }
    for (const row of allAccountRows.all()) {
      if (String(row.data).startsWith(ENC_PREFIX)) continue
      updateAccountSecrets.run(seal(unseal(row.iv)), seal(unseal(row.data)), row.fingerprint, row.kind, row.item_key)
      migrated += 1
    }
  } catch (error) {
    throw new Error(`加密数据迁移失败（主密钥可能不匹配）：${error instanceof Error ? error.message : error}`)
  }
  if (migrated) console.log(`[haloquill] 已将 ${migrated} 条历史数据迁移为加密存储`)
}
migrateSecretsAtRest()

/** 未完成首次配置（未绑定域名）的账号保留天数，超时自动移除，避免僵尸数据长期堆积。 */
const UNCONFIGURED_TTL_DAYS = Number(process.env.UNCONFIGURED_TTL_DAYS ?? 30)
const pruneUnconfigured = db.prepare('DELETE FROM pat_store WHERE site_url IS NULL AND updated_at < ?')
const pruneOrphanData = db.prepare('DELETE FROM account_data WHERE fingerprint NOT IN (SELECT fingerprint FROM pat_store)')

function pruneStaleAccounts() {
  if (!Number.isFinite(UNCONFIGURED_TTL_DAYS) || UNCONFIGURED_TTL_DAYS <= 0) return
  const cutoff = new Date(Date.now() - UNCONFIGURED_TTL_DAYS * 86_400_000).toISOString()
  try {
    const accounts = pruneUnconfigured.run(cutoff).changes
    const orphans = pruneOrphanData.run().changes
    if (accounts || orphans) {
      console.log(`[haloquill] 已清理未完成配置账号 ${accounts} 个、孤立数据 ${orphans} 条`)
    }
  } catch (error) {
    console.error('[haloquill] 清理过期账号失败', error)
  }
}
pruneStaleAccounts()
setInterval(pruneStaleAccounts, 6 * 60 * 60 * 1000).unref()

/**
 * 新评论/回复推送：服务器定时用账号令牌（加密落盘）查询 Halo 控制台评论列表，
 * 发现「创建时间晚于水位线」的新评论，或某条评论的待审核回复数/最后回复时间前进，
 * 就通过 Web Push 下发到该账号的所有活跃订阅。首次订阅只记录水位线，不推送历史。
 */
// 环境变量非法（如填了非数字）时回落到默认 60 秒，避免 NaN 让 setInterval 退化成死循环。
// 评论提醒需要尽量及时，默认 1 分钟一轮；实例多时可用 PUSH_POLL_INTERVAL_MS 调大。
const PUSH_POLL_INTERVAL_MS = (() => {
  const configured = Number(process.env.PUSH_POLL_INTERVAL_MS)
  return Number.isFinite(configured) && configured > 0 ? Math.max(30_000, configured) : 60_000
})()
const PUSH_COMMENT_SIZE = 30
const PUSH_MAX_NOTIFY_PER_POLL = 4
const PUSH_MAX_THREAD_STATES = 500

/** 把 RFC3339 时间转成毫秒数用于比较：Halo 可能返回带时区偏移的时间，字符串比较不可靠。 */
function pushTimeValue(value) {
  const time = Date.parse(String(value ?? ''))
  return Number.isFinite(time) ? time : 0
}

function stripHtmlForPush(html) {
  return String(html ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
}

function pushCommentField(item, path) {
  let cur = item
  for (const key of path) {
    if (cur == null) return undefined
    cur = cur[key]
  }
  return cur
}

function pushCommentCreation(item) {
  return pushCommentField(item, ['comment', 'spec', 'creationTime'])
    || pushCommentField(item, ['comment', 'metadata', 'creationTimestamp'])
    || ''
}

function pushCommentSubject(item) {
  const subject = pushCommentField(item, ['subject'])
  if (!subject) return '未知内容'
  const title = typeof subject?.spec?.title === 'string' ? subject.spec.title.trim() : ''
  if (title) return title
  const kind = typeof subject?.kind === 'string' ? subject.kind : ''
  if (kind === 'SinglePage') return '独立页面'
  if (kind === 'Moment') return '瞬间'
  return kind || '未知内容'
}

function pushCommentAuthor(item) {
  const owner = pushCommentField(item, ['owner']) || pushCommentField(item, ['comment', 'spec', 'owner'])
  const name = typeof owner?.displayName === 'string' ? owner.displayName.trim() : ''
  return name || '匿名'
}

async function fetchHaloCommentsForPoll(siteUrl, token) {
  const base = String(siteUrl).replace(/\/+$/, '')
  const url = `${base}/apis/api.console.halo.run/v1alpha1/comments?page=1&size=${PUSH_COMMENT_SIZE}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        // 部分站点前面的 WAF / CDN 会拦截没有浏览器标识的服务端请求，这里补一个常规 UA。
        'User-Agent': 'Mozilla/5.0 (compatible; HaloQuill-Push/1.0)',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
      signal: controller.signal,
    })
    if (!response.ok) {
      console.warn(`[push] Halo 评论拉取失败 ${response.status}（${base}），请检查令牌是否过期或站点是否有访问限制`)
      return null
    }
    const body = await response.json().catch(() => null)
    if (!body || !Array.isArray(body.items)) {
      console.warn(`[push] Halo 评论接口返回的不是预期 JSON（${base}），可能被 CDN / WAF 拦截或站点地址不正确`)
      return null
    }
    return body.items
  } catch (error) {
    console.warn(`[push] Halo 评论拉取异常（${base}）：`, error instanceof Error ? error.message : error)
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 根据拉到的评论列表与上一轮状态，计算本轮要推送的通知与下一轮状态。
 * watermark 为空表示首次武装：只记录当前最新时间与各评论串状态，不推送。
 */
function buildPushNotifications(items, state) {
  const watermark = typeof state.comment_watermark === 'string' ? state.comment_watermark : ''
  let threadState = {}
  try {
    threadState = state.thread_state ? JSON.parse(state.thread_state) : {}
    if (!threadState || typeof threadState !== 'object' || Array.isArray(threadState)) threadState = {}
  } catch {
    threadState = {}
  }
  const notifications = []
  const watermarkValue = pushTimeValue(watermark)
  let newest = watermark
  let newestValue = watermarkValue

  for (const item of items ?? []) {
    const name = pushCommentField(item, ['comment', 'metadata', 'name'])
    const created = pushCommentCreation(item)
    const createdValue = pushTimeValue(created)
    if (created && createdValue > newestValue) {
      newest = created
      newestValue = createdValue
    }
    if (!name) continue

    // 1) 新评论：创建时间晚于水位线（含待审核）。
    const isNewComment = Boolean(watermark) && createdValue > watermarkValue
    if (isNewComment) {
      const author = pushCommentAuthor(item)
      const subject = pushCommentSubject(item)
      const text = stripHtmlForPush(pushCommentField(item, ['comment', 'spec', 'raw']))
      const approved = Boolean(pushCommentField(item, ['comment', 'spec', 'approved']))
      const preview = text.length > 50 ? `${text.slice(0, 50)}…` : text
      notifications.push({
        title: approved ? `${author} 评论了《${subject}》` : `待审核评论 · 《${subject}》`,
        body: preview || author,
        tag: `comment-${name}`,
        url: '/comments',
      })
    }

    // 2) 新回复：待审核回复数增加，或最后回复时间前进（避免依赖易抖动的 hasNewReply 标志）。
    const status = pushCommentField(item, ['comment', 'status']) || {}
    const prev = threadState[name]
    const hasPreviousThread = Boolean(prev)
    const pendingNow = Number(status.pendingReplyCount ?? 0)
    const pendingPrev = Number(prev?.pendingReplyCount ?? 0)
    const lastNow = typeof status.lastReplyTime === 'string' ? status.lastReplyTime : ''
    const lastPrev = typeof prev?.lastReplyTime === 'string' ? prev.lastReplyTime : ''
    // 新评论只发一条评论通知，不再重复发回复通知；没有旧线程状态时以水位线为回复基线，
    // 防止评论重新进入第一页时把历史回复误报成新回复。
    const lastReplyBaseline = hasPreviousThread ? pushTimeValue(lastPrev) : watermarkValue
    if (watermark && !isNewComment && (
      (hasPreviousThread && pendingNow > pendingPrev) || pushTimeValue(lastNow) > lastReplyBaseline
    )) {
      const subject = pushCommentSubject(item)
      notifications.push({
        title: `《${subject}》有新回复`,
        body: pendingNow > 0 ? `${pendingNow} 条待审核回复待处理` : '打开评论页查看新回复',
        tag: `reply-${name}`,
        url: '/comments',
      })
    }
    threadState[name] = {
      replyCount: Number(status.replyCount ?? 0),
      pendingReplyCount: pendingNow,
      lastReplyTime: lastNow,
    }
  }

  // 只保留近期线程状态，避免长期运行后状态无限增长；当前页线程始终保留。
  const currentNames = new Set((items ?? []).map((item) => pushCommentField(item, ['comment', 'metadata', 'name'])))
  let threadCount = Object.keys(threadState).length
  for (const name of Object.keys(threadState)) {
    if (threadCount <= PUSH_MAX_THREAD_STATES) break
    if (!currentNames.has(name)) {
      delete threadState[name]
      threadCount -= 1
    }
  }

  // 单轮最多推送 4 条，其余合并成一条摘要，避免突发刷屏。
  let collapsed = notifications
  if (collapsed.length > PUSH_MAX_NOTIFY_PER_POLL) {
    const rest = collapsed.length - (PUSH_MAX_NOTIFY_PER_POLL - 1)
    collapsed = collapsed.slice(0, PUSH_MAX_NOTIFY_PER_POLL - 1)
    collapsed.push({
      title: '还有更多新消息',
      body: `点击查看其余 ${rest} 条新评论/回复`,
      tag: 'comments-summary',
      url: '/comments',
    })
  }

  return {
    notifications: collapsed,
    nextState: {
      // 首次武装没有水位线：以「当前时间」与「本轮最新评论」的较大值作为起点。
      // 既不会补推历史评论，也不会把订阅后、首轮轮询前刚到达的评论静默吞掉。
      comment_watermark: watermark ? (newest || watermark) : firstArmWatermark(newestValue, newest),
      thread_state: JSON.stringify(threadState),
    },
  }
}

function firstArmWatermark(newestValue, newest) {
  const now = Date.now()
  return now >= newestValue ? new Date(now).toISOString() : newest
}

async function sendPushNotifications(subs, notifications) {
  for (const notice of notifications) {
    const payload = JSON.stringify({
      title: notice.title,
      body: notice.body,
      data: { url: notice.url, tag: notice.tag },
    })
    for (const sub of subs) {
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          // 移动端省电模式下普通优先级推送会被延迟，评论提醒用高优先级立即唤醒；
          // TTL 保证设备离线时推送在消息服务上最多保留一天。
          { TTL: 24 * 60 * 60, urgency: 'high' },
        )
      } catch (error) {
        const status = error?.statusCode
        if (status === 404 || status === 410) {
          // 订阅已失效（用户清除站点数据或卸载应用），停用避免继续浪费请求。
          try { disablePushSub.run(sub.id) } catch { /* ignore */ }
          console.log(`[push] 已停用失效订阅 #${sub.id}（${status}）`)
        } else {
          console.warn(`[push] 推送失败 #${sub.id}：`, error instanceof Error ? error.message : error)
        }
      }
    }
  }
}

async function checkPushAccount(account) {
  const subs = (selectPushSubs.all(account.fingerprint) || []).filter((s) => s.enabled === 1)
  if (subs.length === 0) {
    // 没有活跃订阅，清理该账号的轮询凭据（含令牌），避免残留。
    try { deletePushAccount.run(account.fingerprint) } catch { /* ignore */ }
    return
  }
  const siteUrl = unseal(account.site_url)
  const token = unseal(account.token)
  if (!siteUrl || !token) return
  const items = await fetchHaloCommentsForPoll(siteUrl, token)
  if (!items) return
  const { notifications, nextState } = buildPushNotifications(items, {
    comment_watermark: account.comment_watermark,
    thread_state: account.thread_state,
  })
  if (notifications.length > 0) {
    console.log(`[push] 账号 ${account.fingerprint.slice(0, 8)} 发现 ${notifications.length} 条新消息，推送到 ${subs.length} 台设备`)
    await sendPushNotifications(subs, notifications)
  }
  try {
    updatePushAccountState.run(nextState.comment_watermark, nextState.thread_state, account.fingerprint)
  } catch (error) {
    console.warn('[push] 推送水位线更新失败：', error instanceof Error ? error.message : error)
  }
}

let pushPollRunning = false
async function checkAllPushAccounts() {
  // 多账号串行请求可能超过轮询间隔，跳过重叠轮询以免重复推送。
  if (pushPollRunning) return
  pushPollRunning = true
  try {
    let accounts = []
    try {
      accounts = allPushAccounts.all() || []
    } catch {
      return
    }
    for (const account of accounts) {
      try {
        await checkPushAccount(account)
      } catch (error) {
        console.warn(`[push] 账号 ${account.fingerprint} 轮询失败：`, error instanceof Error ? error.message : error)
      }
    }
  } finally {
    pushPollRunning = false
  }
}
// 启动稍延迟再跑首轮，避免与数据库迁移、静态资源初始化抢资源；之后按间隔轮询。
setTimeout(() => { void checkAllPushAccounts() }, 5_000).unref()
setInterval(() => { void checkAllPushAccounts() }, PUSH_POLL_INTERVAL_MS).unref()

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
}

/** 简单的进程内限流：按来源 IP + 接口桶统计，防止账号查询与接口被爆破。 */
const RATE_WINDOWS = new Map()

function rateLimit(req, res, bucket, limit, windowMs = 60_000) {
  const now = Date.now()
  const ip = req.socket.remoteAddress ?? 'unknown'
  const key = `${bucket}:${ip}`
  let entry = RATE_WINDOWS.get(key)
  if (!entry || now - entry.start >= windowMs) {
    entry = { start: now, count: 0 }
    RATE_WINDOWS.set(key, entry)
  }
  entry.count += 1
  if (entry.count > limit) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((windowMs - (now - entry.start)) / 1000))))
    sendJson(res, 429, { error: 'too_many_requests', message: '请求过于频繁，请稍后再试' })
    return false
  }
  // 来源很多时清理过期窗口，避免内存无限增长。
  if (RATE_WINDOWS.size > 5000) {
    for (const [entryKey, value] of RATE_WINDOWS) {
      if (now - value.start >= windowMs) RATE_WINDOWS.delete(entryKey)
    }
  }
  return true
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  securityHeaders(res)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

function sendText(res, status, text) {
  securityHeaders(res)
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  })
  res.end(text)
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

function readJson(req, maxBody = MAX_BODY) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let size = 0
    let rejected = false
    req.on('data', (chunk) => {
      if (rejected) return
      size += chunk.length
      if (size > maxBody) {
        // 不再 destroy 请求，否则 413 响应还没发出去连接就被断开。
        rejected = true
        chunks.length = 0
        rejectBody(httpError(413, '请求体过大'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (rejected) return
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text) {
        resolveBody({})
        return
      }
      try {
        resolveBody(JSON.parse(text))
      } catch {
        rejectBody(httpError(400, '请求体不是合法 JSON'))
      }
    })
    req.on('error', rejectBody)
  })
}

function requireString(value, maxLength, field) {
  if (typeof value !== 'string' || !value || value.length > maxLength) {
    throw httpError(400, `${field} 不合法`)
  }
  return value
}

async function handlePatApi(req, res, segments) {
  const fingerprint = decodeURIComponent(segments[2] ?? '')
  if (!FINGERPRINT_PATTERN.test(fingerprint)) {
    sendJson(res, 400, { error: 'fingerprint 不合法' })
    return
  }

  if (req.method === 'GET') {
    const row = selectPat.get(fingerprint)
    if (!row) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    sendJson(res, 200, {
      username: unseal(row.username),
      salt: unseal(row.salt),
      iv: unseal(row.iv),
      data: unseal(row.data),
      updatedAt: row.updated_at,
    })
    return
  }

  if (req.method === 'PUT') {
    const body = await readJson(req)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { error: '请求体必须是 JSON 对象' })
      return
    }
    const username = requireString(body.username, 128, 'username')
    if (/[\u0000-\u001f\u007f]/.test(username)) {
      sendJson(res, 400, { error: 'username 不合法' })
      return
    }
    // 站点域名用于下次同一用户名登录时自动定位账号，可选但新客户端都会带上。
    const siteUrl = typeof body.siteUrl === 'string' && body.siteUrl.trim()
      ? body.siteUrl.trim().slice(0, 512)
      : null
    const salt = requireString(body.salt, 64, 'salt')
    const iv = requireString(body.iv, 64, 'iv')
    const data = requireString(body.data, 8192, 'data')
    upsertPat.run(
      fingerprint,
      seal(username),
      usernameHash(username),
      siteUrl ? seal(siteUrl) : null,
      seal(salt),
      seal(iv),
      seal(data),
      new Date().toISOString(),
    )
    res.writeHead(204, { 'Cache-Control': 'no-store' })
    res.end()
    return
  }

  if (req.method === 'DELETE') {
    deletePat.run(fingerprint)
    res.writeHead(204, { 'Cache-Control': 'no-store' })
    res.end()
    return
  }

  sendJson(res, 405, { error: 'method_not_allowed' })
}

/** AI 服务端代理：规避浏览器跨域限制，仅允许访问白名单内的供应商域名。 */
const AI_PROXY_HOSTS = new Set(
  (process.env.AI_PROXY_HOSTS
    ? process.env.AI_PROXY_HOSTS.split(',')
    : [
      'api.deepseek.com',
      'dashscope.aliyuncs.com',
      'api.xiaomimimo.com',
      'api.openai.com',
      'openrouter.ai',
      'api.moonshot.cn',
      'api.siliconflow.cn',
      'api.stepfun.com',
      'api.tbox.cn',
      'spark-api-open.xf-yun.com',
      'discovery-api.intern-ai.org.cn',
      'qianfan.baidubce.com',
      'tokenhub.tencentmaas.com',
      'ark.cn-beijing.volces.com',
      'api.minimaxi.com',
      'open.bigmodel.cn',
    ])
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
)

/** 账号标识使用登录时派生的查找指纹（64 位十六进制），同时充当访问凭据。 */
function aiOwnerFrom(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : null
}

function readAiProviderConfig(row) {
  const config = JSON.parse(unseal(row.payload))
  return config && typeof config === 'object' ? config : {}
}

async function handleAiProviders(req, res, url) {
  if (req.method === 'GET') {
    const owner = aiOwnerFrom(url.searchParams.get('owner'))
    if (!owner) {
      sendJson(res, 400, { error: 'invalid_owner', message: '账号标识无效，请重新登录' })
      return
    }
    const providers = []
    for (const row of selectAiProviders.all(owner)) {
      try {
        const config = readAiProviderConfig(row)
        providers.push({
          id: row.provider_id,
          name: typeof config.name === 'string' ? config.name : '',
          kind: typeof config.kind === 'string' ? config.kind : 'custom',
          baseUrl: typeof config.baseUrl === 'string' ? config.baseUrl : '',
          model: typeof config.model === 'string' ? config.model : '',
          models: Array.isArray(config.models) ? config.models.filter((item) => typeof item === 'string').slice(0, 50) : [],
          hasKey: Boolean(config.apiKey),
        })
      } catch {
        // 跳过无法解密的损坏记录
      }
    }
    sendJson(res, 200, { providers })
    return
  }

  if (req.method !== 'PUT') {
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }

  const body = await readJson(req, 1024 * 1024)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(res, 400, { error: 'invalid_body', message: '请求体必须是 JSON 对象' })
    return
  }
  const owner = aiOwnerFrom(body.owner)
  if (!owner) {
    sendJson(res, 400, { error: 'invalid_owner', message: '账号标识无效，请重新登录' })
    return
  }
  // 只接受加密上传：请求体中不出现明文 API Key。
  if (!body.encrypted) {
    sendJson(res, 400, { error: 'encryption_required', message: 'AI 配置必须加密上传，请刷新页面后重试' })
    return
  }
  let list
  try {
    const decrypted = decryptAiUpload(body.encrypted)
    if (!Array.isArray(decrypted)) throw new Error('payload must be an array')
    list = decrypted
  } catch {
    sendJson(res, 400, { error: 'decrypt_failed', message: '加密配置解密失败，请刷新页面后重试' })
    return
  }
  if (list.length > 50) {
    sendJson(res, 400, { error: 'too_many_providers', message: '供应商数量超出限制' })
    return
  }
  // 读取旧配置：浏览器不回传已保存的密钥时保留原值，避免误清空。
  const previous = new Map()
  for (const row of selectAiProviders.all(owner)) {
    try {
      previous.set(row.provider_id, readAiProviderConfig(row))
    } catch {
      // 忽略损坏记录
    }
  }
  deleteAiProviders.run(owner)
  const now = new Date().toISOString()
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 64) : ''
    if (!id) continue
    const apiKey = typeof item.apiKey === 'string' ? item.apiKey.trim() : ''
    const fallbackKey = previous.get(id)?.apiKey
    const config = {
      name: typeof item.name === 'string' ? item.name.trim().slice(0, 128) : '',
      kind: typeof item.kind === 'string' ? item.kind.slice(0, 32) : 'custom',
      baseUrl: typeof item.baseUrl === 'string' ? item.baseUrl.trim().slice(0, 512) : '',
      model: typeof item.model === 'string' ? item.model.trim().slice(0, 128) : '',
      models: Array.isArray(item.models)
        ? item.models.filter((model) => typeof model === 'string').slice(0, 50).map((model) => model.slice(0, 128))
        : [],
      apiKey: apiKey || (typeof fallbackKey === 'string' ? fallbackKey : ''),
    }
    upsertAiProvider.run(owner, id, seal(JSON.stringify(config)), now)
  }
  sendJson(res, 200, { ok: true })
}

async function handleAiChat(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  const body = await readJson(req, 256 * 1024)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(res, 400, { error: 'invalid_body', message: '请求体必须是 JSON 对象' })
    return
  }
  let baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : ''
  let apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
  let model = typeof body.model === 'string' ? body.model.trim() : ''

  // 使用服务器上保存的供应商配置：浏览器只传 providerId，密钥不出服务器。
  const providerId = typeof body.providerId === 'string' ? body.providerId.trim().slice(0, 64) : ''
  if (providerId) {
    const owner = aiOwnerFrom(body.owner)
    if (!owner) {
      sendJson(res, 400, { error: 'invalid_owner', message: '账号标识无效，请重新登录' })
      return
    }
    const row = selectAiProvider.get(owner, providerId)
    if (!row) {
      sendJson(res, 404, { error: 'provider_not_found', message: '服务器上没有该 AI 供应商配置，请在设置中重新保存' })
      return
    }
    let config = {}
    try {
      config = readAiProviderConfig(row)
    } catch {
      sendJson(res, 500, { error: 'provider_unreadable', message: 'AI 供应商配置无法解密，请重新保存' })
      return
    }
    baseUrl = typeof config.baseUrl === 'string' ? config.baseUrl : ''
    apiKey = typeof config.apiKey === 'string' ? config.apiKey : ''
    // 允许前端临时切换模型，其余配置以服务器为准。
    if (!model && typeof config.model === 'string') model = config.model
  }

  if (!baseUrl || !apiKey || !model) {
    sendJson(res, 400, { error: 'invalid_request', message: '缺少 baseUrl、apiKey 或 model' })
    return
  }
  let upstreamUrl
  try {
    upstreamUrl = new URL(baseUrl)
  } catch {
    sendJson(res, 400, { error: 'invalid_base_url', message: 'AI 接口地址格式不正确' })
    return
  }
  if (upstreamUrl.protocol !== 'https:' && upstreamUrl.protocol !== 'http:') {
    sendJson(res, 400, { error: 'invalid_base_url', message: 'AI 接口地址仅支持 HTTP 或 HTTPS' })
    return
  }
  if (!AI_PROXY_HOSTS.has(upstreamUrl.hostname.toLowerCase())) {
    sendJson(res, 403, {
      error: 'host_not_allowed',
      message: '该供应商不在服务端代理白名单中，可通过 AI_PROXY_HOSTS 环境变量添加域名',
    })
    return
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 120_000)
  try {
    const upstream = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: Array.isArray(body.messages) ? body.messages.slice(0, 40) : [],
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
        max_tokens: typeof body.max_tokens === 'number' ? body.max_tokens : undefined,
        stream: false,
      }),
      signal: controller.signal,
    })
    const text = await upstream.text()
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(text)
  } catch (error) {
    sendJson(res, 502, {
      error: 'ai_upstream_failed',
      message: error instanceof Error ? error.message : 'AI 上游请求失败',
    })
  } finally {
    clearTimeout(timer)
  }
}

/** AI 模型列表代理：密钥可能只保存在服务器，部分供应商也不允许浏览器跨域。 */
async function handleAiModels(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  const body = await readJson(req, 256 * 1024)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(res, 400, { error: 'invalid_body', message: '请求体必须是 JSON 对象' })
    return
  }
  // 带密钥的请求必须加密上传，解密后再读取 baseUrl / apiKey。
  let secret = body
  if (body.encrypted) {
    try {
      secret = decryptAiUpload(body.encrypted)
      if (!secret || typeof secret !== 'object' || Array.isArray(secret)) throw new Error('invalid payload')
    } catch {
      sendJson(res, 400, { error: 'decrypt_failed', message: '加密配置解密失败，请刷新页面后重试' })
      return
    }
  } else if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
    sendJson(res, 400, { error: 'encryption_required', message: 'API Key 必须加密上传' })
    return
  }
  let baseUrl = typeof secret.baseUrl === 'string' ? secret.baseUrl.trim() : ''
  let apiKey = typeof secret.apiKey === 'string' ? secret.apiKey.trim() : ''
  const providerId = typeof body.providerId === 'string' ? body.providerId.trim().slice(0, 64) : ''
  if (providerId) {
    const owner = aiOwnerFrom(body.owner)
    if (!owner) {
      sendJson(res, 400, { error: 'invalid_owner', message: '账号标识无效，请重新登录' })
      return
    }
    const row = selectAiProvider.get(owner, providerId)
    if (!row) {
      sendJson(res, 404, { error: 'provider_not_found', message: '服务器上没有该 AI 供应商配置，请在设置中重新保存' })
      return
    }
    let config = {}
    try {
      config = readAiProviderConfig(row)
    } catch {
      sendJson(res, 500, { error: 'provider_unreadable', message: 'AI 供应商配置无法解密，请重新保存' })
      return
    }
    baseUrl = typeof config.baseUrl === 'string' ? config.baseUrl : ''
    apiKey = typeof config.apiKey === 'string' ? config.apiKey : ''
  }
  if (!baseUrl || !apiKey) {
    sendJson(res, 400, { error: 'invalid_request', message: '缺少 baseUrl 或 apiKey' })
    return
  }
  let upstreamUrl
  try {
    upstreamUrl = new URL(baseUrl)
  } catch {
    sendJson(res, 400, { error: 'invalid_base_url', message: 'AI 接口地址格式不正确' })
    return
  }
  if (upstreamUrl.protocol !== 'https:' && upstreamUrl.protocol !== 'http:') {
    sendJson(res, 400, { error: 'invalid_base_url', message: 'AI 接口地址仅支持 HTTP 或 HTTPS' })
    return
  }
  if (!AI_PROXY_HOSTS.has(upstreamUrl.hostname.toLowerCase())) {
    sendJson(res, 403, {
      error: 'host_not_allowed',
      message: '该供应商不在服务端代理白名单中，可通过 AI_PROXY_HOSTS 环境变量添加域名',
    })
    return
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const upstream = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    })
    const text = await upstream.text()
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(text)
  } catch (error) {
    sendJson(res, 502, {
      error: 'ai_upstream_failed',
      message: error instanceof Error ? error.message : 'AI 模型列表请求失败',
    })
  } finally {
    clearTimeout(timer)
  }
}

/** 按用户名查询已绑定的站点域名，用于登录时判断是否需要进入首次配置页。 */
function handleAccountLookup(req, res, searchParams) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'method_not_allowed' })
    return
  }
  const username = (searchParams.get('username') ?? '').trim()
  if (!username || username.length > 128) {
    sendJson(res, 400, { error: 'username 不合法' })
    return
  }
  const row = selectBoundSite.get(usernameHash(username))
  if (!row || !row.site_url) {
    sendJson(res, 404, { error: 'not_found' })
    return
  }
  sendJson(res, 200, { username: unseal(row.username), siteUrl: unseal(row.site_url) })
}

function normalizeAccountItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const kind = raw.kind === 'config' ? 'config' : raw.kind === 'draft' ? 'draft' : null
  if (!kind) return null
  const key = typeof raw.key === 'string' ? raw.key : ''
  if (!key || key.length > 128) return null
  const iv = typeof raw.iv === 'string' ? raw.iv : ''
  const data = typeof raw.data === 'string' ? raw.data : ''
  if (!iv || iv.length > 64 || !data || data.length > MAX_ITEM_DATA) return null
  const updatedAt = Number(raw.updatedAt)
  return { kind, key, iv, data, updatedAt: Number.isFinite(updatedAt) ? Math.trunc(updatedAt) : Date.now() }
}

/**
 * 账号级数据同步：配置与草稿都以密文形式按 fingerprint 归组存放。
 * 服务器只保存 AES-GCM 密文，解密密钥由登录密码在浏览器本地派生，服务端无法还原内容。
 */
async function handleAccountApi(req, res, segments) {
  const fingerprint = decodeURIComponent(segments[2] ?? '')
  if (!FINGERPRINT_PATTERN.test(fingerprint)) {
    sendJson(res, 400, { error: 'fingerprint 不合法' })
    return
  }

  if (req.method === 'GET') {
    const rows = selectAccountItems.all(fingerprint)
    sendJson(res, 200, {
      items: rows.map((row) => ({
        kind: row.kind,
        key: row.item_key,
        iv: unseal(row.iv),
        data: unseal(row.data),
        updatedAt: row.updated_at,
      })),
    })
    return
  }

  if (req.method === 'PUT') {
    const body = await readJson(req, MAX_ACCOUNT_BODY)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { error: '请求体必须是 JSON 对象' })
      return
    }
    const rawItems = Array.isArray(body.items) ? body.items : []
    if (rawItems.length > MAX_ACCOUNT_ITEMS) {
      sendJson(res, 413, { error: `单次最多同步 ${MAX_ACCOUNT_ITEMS} 条数据` })
      return
    }
    const items = rawItems.map(normalizeAccountItem).filter(Boolean)
    const removed = (Array.isArray(body.removed) ? body.removed : [])
      .map((entry) => ({
        kind: entry?.kind === 'config' ? 'config' : entry?.kind === 'draft' ? 'draft' : null,
        key: typeof entry?.key === 'string' ? entry.key : '',
      }))
      .filter((entry) => entry.kind && entry.key && entry.key.length <= 128)

    db.exec('BEGIN')
    try {
      for (const item of items) {
        upsertAccountItem.run(fingerprint, item.kind, item.key, seal(item.iv), seal(item.data), item.updatedAt)
      }
      for (const entry of removed) {
        deleteAccountItem.run(fingerprint, entry.kind, entry.key)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    sendJson(res, 200, { saved: items.length, removed: removed.length })
    return
  }

  if (req.method === 'DELETE') {
    deleteAccountAll.run(fingerprint)
    res.writeHead(204, { 'Cache-Control': 'no-store' })
    res.end()
    return
  }

  sendJson(res, 405, { error: 'method_not_allowed' })
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method Not Allowed')
    return
  }
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    sendText(res, 400, 'Bad Request')
    return
  }
  const candidate = normalize(join(distDir, decoded))
  if (candidate !== distDir && !candidate.startsWith(distDir + sep)) {
    sendText(res, 403, 'Forbidden')
    return
  }
  let filePath = candidate
  let stat = existsSync(filePath) ? statSync(filePath) : null
  if (!stat || stat.isDirectory()) {
    // 只有页面导航才回退到 index.html，缺失的 JS/图片必须返回 404，
    // 否则浏览器会拿到 HTML 却按 JS/图片解析，产生 MIME 错误。
    const isPageRequest = !extname(decoded) || (req.headers.accept ?? '').includes('text/html')
    if (!isPageRequest) {
      sendText(res, 404, 'Not Found')
      return
    }
    filePath = join(distDir, 'index.html')
    stat = existsSync(filePath) ? statSync(filePath) : null
  }
  if (!stat) {
    sendText(res, 404, 'Not Found')
    return
  }
  const relative = filePath.slice(distDir.length).replaceAll('\\', '/')
  const immutable = relative.startsWith('/assets/')
  securityHeaders(res)
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  const stream = createReadStream(filePath)
  stream.on('error', () => {
    if (!res.headersSent) sendText(res, 500, 'Internal Server Error')
    else res.destroy()
  })
  stream.pipe(res)
}

/** Web Push 订阅管理：公钥下发、订阅/退订、状态查询。 */
async function handlePushApi(req, res, segments, searchParams) {
  const action = segments[2]

  if (action === 'public-key' && req.method === 'GET') {
    sendJson(res, 200, { publicKey: vapidKeys.publicKey })
    return
  }

  if (action === 'status' && req.method === 'GET') {
    const fingerprint = decodeURIComponent(searchParams.get('fingerprint') ?? '')
    if (!FINGERPRINT_PATTERN.test(fingerprint)) {
      sendJson(res, 400, { error: 'fingerprint 不合法' })
      return
    }
    const row = countPushSubs.get(fingerprint)
    const subscriptionCount = Number(row?.n ?? 0)
    // 状态必须以「本机端点」为准：只看账号总数会让另一台设备误显示为已开启。
    const endpoint = searchParams.get('endpoint') ?? ''
    let deviceEnabled = false
    if (endpoint) {
      if (!/^https:\/\//i.test(endpoint) || endpoint.length > 2048) {
        sendJson(res, 400, { error: 'endpoint 不合法' })
        return
      }
      deviceEnabled = selectPushSubState.get(fingerprint, endpoint)?.enabled === 1
    }
    sendJson(res, 200, { enabled: deviceEnabled, deviceEnabled, subscriptionCount })
    return
  }

  if (action === 'subscribe' && req.method === 'POST') {
    const body = await readJson(req, 16 * 1024)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { error: '请求体必须是 JSON 对象' })
      return
    }
    const fingerprint = requireString(body.fingerprint, 64, 'fingerprint')
    if (!FINGERPRINT_PATTERN.test(fingerprint)) {
      sendJson(res, 400, { error: 'fingerprint 不合法' })
      return
    }
    const subscription = body.subscription
    const endpoint = subscription?.endpoint
    const p256dh = subscription?.keys?.p256dh
    const auth = subscription?.keys?.auth
    if (typeof endpoint !== 'string' || !/^https:\/\//i.test(endpoint) || endpoint.length > 2048) {
      sendJson(res, 400, { error: 'subscription.endpoint 不合法' })
      return
    }
    if (typeof p256dh !== 'string' || !p256dh || typeof auth !== 'string' || !auth) {
      sendJson(res, 400, { error: 'subscription.keys 不合法' })
      return
    }
    let siteUrl
    try {
      const parsed = new URL(String(body.siteUrl))
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error()
      siteUrl = parsed.href.replace(/\/+$/, '')
    } catch {
      sendJson(res, 400, { error: 'siteUrl 不合法' })
      return
    }
    const token = requireString(body.token, 4096, 'token')
    const now = new Date().toISOString()
    // 已有水位线则保留（避免重推历史）；首次订阅以「订阅时刻」为基准，
    // 这样订阅之后产生的评论下一轮就能推送，不会被首轮轮询的武装动作静默吞掉。
    // 切换了站点则必须重置：两个站点的评论时间没有可比性，沿用旧水位线会漏推。
    const existing = selectPushAccount.get(fingerprint)
    const siteChanged = Boolean(existing) && unseal(existing.site_url) !== siteUrl
    const keepState = Boolean(existing) && !siteChanged
    upsertPushAccount.run(
      fingerprint,
      seal(siteUrl),
      seal(token),
      keepState && existing?.comment_watermark ? existing.comment_watermark : now,
      keepState ? existing?.thread_state ?? null : null,
      now,
    )
    upsertPushSub.run(fingerprint, endpoint, p256dh, auth, now)
    const count = countPushSubs.get(fingerprint)
    sendJson(res, 200, {
      ok: true,
      deviceEnabled: true,
      subscriptionCount: Number(count?.n ?? 0),
    })
    return
  }

  if (action === 'unsubscribe' && req.method === 'POST') {
    const body = await readJson(req, 16 * 1024)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { error: '请求体必须是 JSON 对象' })
      return
    }
    const fingerprint = requireString(body.fingerprint, 64, 'fingerprint')
    if (!FINGERPRINT_PATTERN.test(fingerprint)) {
      sendJson(res, 400, { error: 'fingerprint 不合法' })
      return
    }
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : ''
    if (endpoint) deletePushSubByEndpoint.run(fingerprint, endpoint)
    // 没有活跃订阅时清理账号轮询凭据（含令牌），降低泄露面。
    const remaining = countPushSubs.get(fingerprint)
    if (Number(remaining?.n ?? 0) === 0) {
      deletePushAccount.run(fingerprint)
    }
    sendJson(res, 200, { ok: true, deviceEnabled: false, subscriptionCount: Number(remaining?.n ?? 0) })
    return
  }

  // 主动发一条测试通知：让用户在系统通知栏确认推送是否真的能显示。
  if (action === 'test' && req.method === 'POST') {
    if (!rateLimit(req, res, 'push-test', 10)) return
    const body = await readJson(req, 8 * 1024)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { error: '请求体必须是 JSON 对象' })
      return
    }
    const fingerprint = requireString(body.fingerprint, 64, 'fingerprint')
    if (!FINGERPRINT_PATTERN.test(fingerprint)) {
      sendJson(res, 400, { error: 'fingerprint 不合法' })
      return
    }
    const endpoint = requireString(body.endpoint, 2048, 'endpoint')
    if (!/^https:\/\//i.test(endpoint)) {
      sendJson(res, 400, { error: 'endpoint 不合法' })
      return
    }
    const sub = selectPushSubByEndpoint.get(endpoint)
    if (!sub || sub.fingerprint !== fingerprint || sub.enabled !== 1) {
      sendJson(res, 404, {
        error: 'subscription_not_found',
        message: '服务器没有本机的推送订阅，请先关闭再重新开启推送',
      })
      return
    }
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({
          title: 'HaloQuill 测试通知',
          body: '如果你在系统通知栏看到这条消息，说明推送工作正常。',
          // test: true 让 Service Worker 跳过「页面在前台就用应用内提示」的分支，
          // 始终弹出系统通知；tag 带时间戳避免多次测试互相替换而看起来「没反应」。
          data: { url: '/comments', tag: `push-test-${Date.now()}`, test: true },
        }),
        { TTL: 600, urgency: 'high' },
      )
      sendJson(res, 200, { ok: true })
    } catch (error) {
      const status = error?.statusCode
      if (status === 404 || status === 410) {
        try { disablePushSub.run(sub.id) } catch { /* ignore */ }
        sendJson(res, 410, {
          error: 'subscription_expired',
          message: '本机推送订阅已失效，请关闭后重新开启推送',
        })
        return
      }
      sendJson(res, 502, {
        error: 'push_failed',
        message: `推送服务返回错误：${error instanceof Error ? error.message : error}`,
      })
    }
    return
  }

  // 浏览器轮换推送端点后，由 Service Worker 上报新旧端点对应关系，把订阅原地迁移。
  if (action === 'resubscribe' && req.method === 'POST') {
    const body = await readJson(req, 16 * 1024)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, { error: '请求体必须是 JSON 对象' })
      return
    }
    const oldEndpoint = requireString(body.oldEndpoint, 2048, 'oldEndpoint')
    const subscription = body.subscription
    const endpoint = subscription?.endpoint
    const p256dh = subscription?.keys?.p256dh
    const auth = subscription?.keys?.auth
    if (typeof endpoint !== 'string' || !/^https:\/\//i.test(endpoint) || endpoint.length > 2048) {
      sendJson(res, 400, { error: 'subscription.endpoint 不合法' })
      return
    }
    if (typeof p256dh !== 'string' || !p256dh || typeof auth !== 'string' || !auth) {
      sendJson(res, 400, { error: 'subscription.keys 不合法' })
      return
    }
    const existing = selectPushSubByEndpoint.get(oldEndpoint)
    if (!existing) {
      sendJson(res, 404, { error: 'not_found' })
      return
    }
    const now = new Date().toISOString()
    if (oldEndpoint !== endpoint) deletePushSubByEndpoint.run(existing.fingerprint, oldEndpoint)
    upsertPushSub.run(existing.fingerprint, endpoint, p256dh, auth, now)
    sendJson(res, 200, { ok: true })
    return
  }

  sendJson(res, 404, { error: 'not_found' })
}

const server = createServer((req, res) => {
  Promise.resolve()
    .then(() => {
      let url
      try {
        url = new URL(req.url ?? '/', 'http://localhost')
      } catch {
        throw httpError(400, '非法的请求路径')
      }
      const pathname = url.pathname
      if (pathname === '/healthz') {
        sendText(res, 200, 'ok\n')
        return
      }
      if (pathname === '/app-api' || pathname.startsWith('/app-api/')) {
        const segments = pathname.split('/').filter(Boolean)
        if (segments.length === 3 && segments[1] === 'account' && segments[2] === 'lookup') {
          // 用户名查询最容易被用来枚举账号，单独收紧限流。
          if (!rateLimit(req, res, 'lookup', 30)) return
          return handleAccountLookup(req, res, url.searchParams)
        }
        if (segments.length === 3 && segments[1] === 'ai' && segments[2] === 'chat') {
          if (!rateLimit(req, res, 'ai', 40)) return
          return handleAiChat(req, res)
        }
        if (segments.length === 3 && segments[1] === 'ai' && segments[2] === 'public-key') {
          if (!rateLimit(req, res, 'ai-key', 60)) return
          // 只暴露公钥，私钥始终留在服务器数据目录。
          sendJson(res, 200, { publicKey: aiTransportKeys.publicKey })
          return
        }
        if (segments.length === 3 && segments[1] === 'ai' && segments[2] === 'models') {
          if (!rateLimit(req, res, 'ai-models', 30)) return
          return handleAiModels(req, res)
        }
        if (segments.length === 3 && segments[1] === 'ai' && segments[2] === 'providers') {
          if (!rateLimit(req, res, 'ai-providers', 60)) return
          return handleAiProviders(req, res, url)
        }
        if (segments.length === 3 && segments[1] === 'push' && segments[2] === 'public-key') {
          if (!rateLimit(req, res, 'push-key', 60)) return
          return handlePushApi(req, res, segments, url.searchParams)
        }
        if (!rateLimit(req, res, 'app-api', 120)) return
        if (segments.length === 3 && segments[1] === 'pat') {
          return handlePatApi(req, res, segments)
        }
        if (segments.length === 3 && segments[1] === 'account') {
          return handleAccountApi(req, res, segments)
        }
        if (segments.length >= 2 && segments[1] === 'push') {
          return handlePushApi(req, res, segments, url.searchParams)
        }
        sendJson(res, 404, { error: 'not_found' })
        return
      }
      if (pathname.startsWith('/halo-api/')) {
        sendJson(res, 502, { error: 'halo_api_not_configured', message: '请由外层 Nginx 将 /halo-api/ 代理到 Halo' })
        return
      }
      serveStatic(req, res, pathname)
    })
    .catch((error) => {
      const status = error?.status ?? 500
      if (res.headersSent) {
        res.destroy()
        return
      }
      sendJson(res, status, { error: error?.message ?? 'internal_error' })
    })
})

server.listen(port, host, () => {
  console.log(`[haloquill] listening on http://${host}:${port}`)
  console.log(`[haloquill] static dir: ${distDir}`)
  console.log(`[haloquill] data dir: ${dataDir}`)
})

function shutdown() {
  server.close(() => {
    try {
      db.close()
    } catch {
      // ignore
    }
    process.exit(0)
  })
  setTimeout(() => process.exit(0), 3000).unref()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
