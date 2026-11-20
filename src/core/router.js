// src/core/router.js
const { sessionManager } = require("./session")
const authPlugin = require("./authUniversal")
const db = require("./database")
const stickerPlugin = require("../plugins/sticker/handler")
const mediaPlugin = require("../plugins/media/handler")
const elearningPlugin = require("../plugins/elearning/handler")
const simaPlugin = require("../plugins/sima/handler")
const whitelistPlugin = require("../plugins/whitelist/handler")
const pingHandler = require("../plugins/ping/handler")
const spamHandler = require("../plugins/spam/handler")

const admin = (process.env.ADMIN || "").split(",").map((id) => id.trim())

// RUTE UNTUK COMMAND TEKS
const commandRoutes = {
  ping: { handler: pingHandler.handlePing, auth: false, scope: "all" },
  spam: { handler: spamHandler.execute, auth: false, scope: "all" },

  s: { handler: stickerPlugin.execute, auth: false, scope: "all" },
  sticker: { handler: stickerPlugin.execute, auth: false, scope: "all" },

  save: { handler: mediaPlugin.saveMedia, auth: false, scope: "whitelist" },
  ambil: { handler: mediaPlugin.saveMedia, auth: false, scope: "whitelist" },

  burik: { handler: mediaPlugin.downgradeMedia, auth: false, scope: "all" },
  rusak: { handler: mediaPlugin.downgradeMedia, auth: false, scope: "all" },

  info: { handler: mediaPlugin.extractInfo, auth: false, scope: "all" },
  exif: { handler: mediaPlugin.extractInfo, auth: false, scope: "all" },

  login: { handler: authPlugin.execute, auth: false, scope: "whitelist" },
  logout: { handler: authPlugin.logout, auth: false, scope: "whitelist" },

  // Rute E-Learning & Tugas
  elearning: { handler: elearningPlugin.execute, auth: true, scope: "whitelist" },
  tugas: { handler: elearningPlugin.execute, auth: true, scope: "whitelist" },

  // Rute SIMA & Presensi
  sima: { handler: simaPlugin.execute, auth: true, scope: "whitelist" },
  absen: { handler: simaPlugin.execute, auth: true, scope: "whitelist" },
  jadwal: { handler: simaPlugin.execute, auth: true, scope: "whitelist" },

  // Rute WHITELIST (Admin-only)
  whitelist: { handler: whitelistPlugin.execute, auth: false, scope: "admin" },
}

// RUTE KHUSUS UNTUK REACTION
const reactionRoutes = {
  "🖼️": { handler: stickerPlugin.execute, auth: false, scope: "all" },
  "🎨": { handler: stickerPlugin.execute, auth: false, scope: "all" },
  "🔥": { handler: mediaPlugin.saveMedia, auth: false, scope: "admin" },
  "🏓": { handler: pingHandler.handlePing, auth: false, scope: "all" },
}

const hijackRoutes = [
  {
    name: "auth-wizard",
    privateOnly: true,
    match: (ctx) => !ctx.isGroup && authPlugin.isHijacked(ctx.sender),
    handler: (ctx, helpers) => authPlugin.handleHijack(ctx, helpers),
  },
  {
    name: "whitelist-wizard",
    privateOnly: true,
    match: (ctx) => !ctx.isGroup && whitelistPlugin.isHijacked(ctx.sender),
    handler: (ctx, helpers) => whitelistPlugin.handleHijack(ctx, helpers),
  },
]

function resolveHijackRoute(ctx) {
  for (const entry of hijackRoutes) {
    if (entry.privateOnly !== false && ctx.isGroup) continue
    if (typeof entry.match === "function" && entry.match(ctx)) {
      return entry
    }
  }
  return null
}

async function handleMessage(ctx) {
  if (!ctx.text || typeof ctx.text !== "string") {
    ctx.text = "" // Fallback aman
  }

  const sessionHelpers = {
    endSession: () => sessionManager.end(ctx),
  }

  // 1. Jika sesi hijack sudah berjalan di sessionManager (TTL 5 menit), langsung jalankan
  const activeSession = sessionManager.get(ctx)
  if (activeSession) {
    return await activeSession.handler(ctx, sessionHelpers)
  }

  // 2. Cek apakah pesan memicu/masuk ke salah satu hijackRoute terdaftar
  const hijackRoute = resolveHijackRoute(ctx)
  if (hijackRoute) {
    sessionManager.start(ctx, hijackRoute.handler, {
      privateOnly: hijackRoute.privateOnly !== false,
      meta: { routeName: hijackRoute.name },
    })
    return await hijackRoute.handler(ctx, sessionHelpers)
  }

  let route = null
  let commandName = ""

  if (ctx.isReaction) {
    const cleanEmoji = ctx.reactionEmoji?.replace(/\uFE0F/g, "")
    route = reactionRoutes[cleanEmoji]
    commandName = `Reaction [${cleanEmoji}]`
  } else if (ctx.text.startsWith(".")) {
    const [cmd, ...args] = ctx.text.slice(1).trim().split(/ +/)
    commandName = cmd.toLowerCase()
    route = commandRoutes[commandName]
    ctx.args = args
  } else if (ctx.text.toLowerCase().startsWith("ping")) {
    const [cmd, ...args] = ctx.text.trim().split(/ +/)
    commandName = cmd.toLowerCase()
    route = commandRoutes[commandName]
    ctx.args = args
  }

  if (!route) return

  // ==========================================
  // 🛡️ FILTER CAKUPAN (SCOPE LAYER)
  // ==========================================
  const scope = route.scope || "all"

  if (Array.isArray(scope)) {
    const isFromMe = ctx.raw.key.fromMe

    // Cek whitelisting terhadap ID Chat maupun ID Sender
    const isWhitelisted =
      isFromMe || scope.includes(ctx.chat) || scope.includes(ctx.sender)

    if (!isWhitelisted) {
      return // SILENT DROP
    }
  } else {
    switch (scope) {
      case "private":
        if (ctx.isGroup)
          return await ctx.reply(
            "⚠️ Perintah ini hanya bisa digunakan melalui Chat Pribadi (DM).",
          )
        break
      case "group":
        if (!ctx.isGroup)
          return await ctx.reply(
            "⚠️ Perintah ini hanya bisa digunakan di dalam Grup.",
          )
        break
      case "admin":
        if (!admin.includes(ctx.senderPhone)) {
          return
        }
        break
      case "whitelist":
        if (admin.includes(ctx.senderPhone)) {
          break // Admin selalu diizinkan
        }
        if (!whitelistPlugin.isMember(ctx.senderPhone)) {
          return
        }
        break
      case "all":
      default:
        break
    }
  }

  // ==========================================
  // MIDDLEWARE AUTH (DATABASE)
  // ==========================================
  if (route.auth) {
    // 🎯 BERSIH & RAPI: ctx.sender dijamin berisi JID individu asli pengirim
    const userDb = await db.getUserAuth(ctx.sender)

    if (!userDb) {
      if (!ctx.isReaction) {
        return await ctx.reply(
          "❌ Kamu belum terdaftar. Silakan ketik *.login* melalui Chat Pribadi (DM) terlebih dahulu.",
        )
      }
      return
    }
    ctx.userAuth = userDb
  }

  // ==========================================
  // EKSEKUSI FINAL
  // ==========================================
  try {
    await route.handler(ctx)
  } catch (err) {
    console.error(`[Command Error ${commandName}]:`, err)
    if (!ctx.isReaction) {
      await ctx.reply("Terjadi kesalahan internal saat memproses perintah.")
    }
  }
}

module.exports = { handleMessage }
