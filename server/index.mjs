import { createServer } from 'node:http'
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

let DatabaseSync
try {
  ({ DatabaseSync } = await import('node:sqlite'))
} catch {
  console.error('[halo-lite-writer] 当前 Node 不支持内置 node:sqlite。请使用 Node 24+，或 Node 22.5+ 并加 --experimental-sqlite 参数运行。')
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
const db = new DatabaseSync(join(dataDir, 'pat-store.db'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS pat_store (
    fingerprint TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    salt TEXT NOT NULL,
    iv TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`)
const selectPat = db.prepare('SELECT username, salt, iv, data, updated_at FROM pat_store WHERE fingerprint = ?')
const upsertPat = db.prepare(`
  INSERT INTO pat_store (fingerprint, username, salt, iv, data, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(fingerprint) DO UPDATE SET
    username = excluded.username,
    salt = excluded.salt,
    iv = excluded.iv,
    data = excluded.data,
    updated_at = excluded.updated_at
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
      username: row.username,
      salt: row.salt,
      iv: row.iv,
      data: row.data,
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
    const salt = requireString(body.salt, 64, 'salt')
    const iv = requireString(body.iv, 64, 'iv')
    const data = requireString(body.data, 8192, 'data')
    upsertPat.run(fingerprint, username, salt, iv, data, new Date().toISOString())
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
        iv: row.iv,
        data: row.data,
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
        upsertAccountItem.run(fingerprint, item.kind, item.key, item.iv, item.data, item.updatedAt)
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

const server = createServer((req, res) => {
  Promise.resolve()
    .then(() => {
      let pathname
      try {
        pathname = new URL(req.url ?? '/', 'http://localhost').pathname
      } catch {
        throw httpError(400, '非法的请求路径')
      }
      if (pathname === '/healthz') {
        sendText(res, 200, 'ok\n')
        return
      }
      if (pathname === '/app-api' || pathname.startsWith('/app-api/')) {
        const segments = pathname.split('/').filter(Boolean)
        if (segments.length === 3 && segments[1] === 'pat') {
          return handlePatApi(req, res, segments)
        }
        if (segments.length === 3 && segments[1] === 'account') {
          return handleAccountApi(req, res, segments)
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
  console.log(`[halo-lite-writer] listening on http://${host}:${port}`)
  console.log(`[halo-lite-writer] static dir: ${distDir}`)
  console.log(`[halo-lite-writer] data dir: ${dataDir}`)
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
