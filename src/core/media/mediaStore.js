const { createClient } = require("redis")
const fs = require("fs")
const fsp = require("fs/promises")
const path = require("path")

const redis = createClient()
let redisErrorLogged = false
redis.on("error", () => {
  if (!redisErrorLogged) {
    console.error(
      "[REDIS WARNING] Gagal terhubung ke Redis. Beralih ke RAM Lokal (Log selanjutnya dibisukan).",
    )
    redisErrorLogged = true
  }
})
redis.connect().catch(() => console.log("[REDIS] Memulai bot tanpa Redis."))

const MAX_REDIS_CACHE = 50
const MAX_DISK_CACHE = 500
const REDIS_TTL_SEC = 60 * 60 * 24 // 24 jam
const BACKUP_FILE = path.join(__dirname, "../../../media_backup.json")

let diskCache = new Map()
let albumLinks = new Map()
let needsSync = false
let isWriting = false

// JSON mengubah Buffer menjadi { type: "Buffer", data: [...] }. Baileys menurunkan
// kunci enkripsi media dari mediaKey, jadi bentuk itu menghasilkan "Media MAC mismatch".
// Reviver ini mengembalikan Buffer saat payload dibaca dari Redis atau backup disk.
function reviveBuffers(_key, value) {
  return value && value.type === "Buffer" && Array.isArray(value.data)
    ? Buffer.from(value.data)
    : value
}

if (fs.existsSync(BACKUP_FILE)) {
  try {
    const data = JSON.parse(fs.readFileSync(BACKUP_FILE, "utf-8"), reviveBuffers)
    diskCache = new Map(Object.entries(data.media || {}))
    albumLinks = new Map(Object.entries(data.albums || {}))
  } catch (err) {
    console.error("[MEDIA STORE] Gagal membaca backup:", err.message)
  }
}

setInterval(async () => {
  if (!needsSync || isWriting) return
  isWriting = true
  needsSync = false

  const tmpFile = `${BACKUP_FILE}.tmp`
  const payload = JSON.stringify({
    media: Object.fromEntries(diskCache),
    albums: Object.fromEntries(albumLinks),
  })

  try {
    await fsp.writeFile(tmpFile, payload, "utf-8")
    await fsp.rename(tmpFile, BACKUP_FILE)
  } catch (err) {
    needsSync = true
    console.error("[MEDIA STORE] Gagal sync ke disk:", err.message)
  } finally {
    isWriting = false
  }
}, 5000)

function setDiskCache(key, value) {
  if (diskCache.has(key)) diskCache.delete(key)
  diskCache.set(key, value)
  while (diskCache.size > MAX_DISK_CACHE) {
    const oldestKey = diskCache.keys().next().value
    diskCache.delete(oldestKey)
  }
}

async function saveMedia(messageId, payload) {
  if (!messageId || !payload) return
  setDiskCache(messageId, payload)
  needsSync = true

  if (redis.isReady) {
    try {
      const key = `media:${messageId}`
      await redis.set(key, JSON.stringify(payload), { EX: REDIS_TTL_SEC })
      await redis.lRem("media_tracker", 0, messageId)
      await redis.lPush("media_tracker", messageId)
      while ((await redis.lLen("media_tracker")) > MAX_REDIS_CACHE) {
        const oldestId = await redis.rPop("media_tracker")
        if (oldestId) await redis.del(`media:${oldestId}`)
      }
    } catch (_) {}
  }
}

async function getMediaPayload(messageId) {
  if (!messageId) return null
  if (redis.isReady) {
    try {
      const cached = await redis.get(`media:${messageId}`)
      if (cached) return JSON.parse(cached, reviveBuffers)
    } catch (_) {}
  }
  return diskCache.get(messageId) ?? null
}

function saveAlbumLink(parentId, childrenIds) {
  if (!parentId || !Array.isArray(childrenIds)) return
  albumLinks.set(parentId, childrenIds)
  needsSync = true
}

async function getAlbumChildrenPayloads(parentId) {
  if (!parentId || !albumLinks.has(parentId)) return null
  const childrenIds = albumLinks.get(parentId)
  const payloads = []
  for (const id of childrenIds) {
    const payload = await getMediaPayload(id)
    if (payload) payloads.push(payload)
  }
  return payloads.length > 0 ? payloads : null
}

module.exports = {
  saveMedia,
  getMediaPayload,
  redisClient: redis,
  saveAlbumLink,
  getAlbumChildrenPayloads,
  reviveBuffers,
}
