const DB_NAME = 'halo-lite-writer-secure'
const STORE_NAME = 'session-keys'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开本地安全存储'))
  })
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode)
      const request = action(transaction.objectStore(STORE_NAME))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('本地安全存储读写失败'))
    })
  } finally {
    database.close()
  }
}

/**
 * 保存不可导出的 AES-GCM CryptoKey 到 IndexedDB。
 * 密钥本身不能被导出为明文，但刷新后仍可用于解密本机 PAT，从而实现免密登录。
 */
export async function saveSessionKey(owner: string, key: CryptoKey): Promise<void> {
  await withStore('readwrite', (store) => store.put(key, owner))
}

export async function loadSessionKey(owner: string): Promise<CryptoKey | null> {
  try {
    const key = await withStore('readonly', (store) => store.get(owner) as IDBRequest<CryptoKey | undefined>)
    return key ?? null
  } catch {
    return null
  }
}

export async function clearSessionKeys(): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.clear() as IDBRequest<undefined>)
  } catch {
    // 忽略清理失败，下次登录会覆盖
  }
}
