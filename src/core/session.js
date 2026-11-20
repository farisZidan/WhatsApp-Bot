// src/core/session.js

const DEFAULT_TTL_MS = 5 * 60 * 1000 // 5 menit

class HijackSessionManager {
  constructor(ttlMs = DEFAULT_TTL_MS) {
    this.ttlMs = ttlMs
    this.sessions = new Map() // key: `${sender}::${chat}` -> { handler, expiresAt, timer, privateOnly }
  }

  _makeKey(ctx) {
    return `${ctx.sender}::${ctx.chat}`
  }

  _clearTimer(entry) {
    if (entry?.timer) {
      clearTimeout(entry.timer)
      entry.timer = null
    }
  }

  _scheduleExpiry(key, entry, onExpire) {
    this._clearTimer(entry)
    entry.expiresAt = Date.now() + this.ttlMs
    entry.timer = setTimeout(() => {
      const current = this.sessions.get(key)
      if (current === entry) {
        this.sessions.delete(key)
        if (typeof onExpire === "function") {
          onExpire(entry)
        }
      }
    }, this.ttlMs)
  }

  start(ctx, handler, options = {}) {
    const privateOnly = options.privateOnly !== false // default: hanya chat pribadi
    if (privateOnly && ctx.isGroup) {
      return false
    }

    const key = this._makeKey(ctx)
    const existing = this.sessions.get(key)
    if (existing) {
      this._clearTimer(existing)
    }

    const entry = {
      sender: ctx.sender,
      chat: ctx.chat,
      handler,
      privateOnly,
      meta: options.meta || {},
      expiresAt: Date.now() + this.ttlMs,
      timer: null,
    }

    this.sessions.set(key, entry)
    this._scheduleExpiry(key, entry, options.onExpire)
    return true
  }

  get(ctx) {
    const key = this._makeKey(ctx)
    const entry = this.sessions.get(key)
    if (!entry) return null

    if (entry.privateOnly && ctx.isGroup) {
      return null
    }

    if (Date.now() > entry.expiresAt) {
      this.end(ctx)
      return null
    }

    // Reset batas waktu 5 menit setiap ada interaksi di sesi ini
    this._scheduleExpiry(key, entry, entry.onExpire)
    return entry
  }

  end(ctx) {
    const key = this._makeKey(ctx)
    const entry = this.sessions.get(key)
    if (!entry) return false
    this._clearTimer(entry)
    this.sessions.delete(key)
    return true
  }
}

const sessionManager = new HijackSessionManager()

module.exports = {
  HijackSessionManager,
  sessionManager,
}
