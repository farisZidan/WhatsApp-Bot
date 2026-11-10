// src/core/ping/service.js
const fs = require("fs")
const path = require("path")

const stickerFilePath = path.join(__dirname, "../../../data/pingSticker.webp")

// Helper membaca buffer stiker tersimpan
function getStoredStickerBuffer() {
  try {
    if (fs.existsSync(stickerFilePath)) {
      return fs.readFileSync(stickerFilePath)
    }
  } catch (e) {
    console.error("[Ping Service] Gagal membaca file stiker:", e)
  }
  return null
}

// Helper menyimpan buffer stiker ke file lokal
function setStoredStickerBuffer(buffer) {
  const dir = path.dirname(stickerFilePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  fs.writeFileSync(stickerFilePath, buffer)
}

// Helper menghapus file stiker
function unsetStoredSticker() {
  try {
    if (fs.existsSync(stickerFilePath)) {
      fs.unlinkSync(stickerFilePath)
    }
  } catch (e) {
    console.error("[Ping Service] Gagal menghapus file stiker:", e)
  }
}

// Logika Bisnis: Set Stiker Ping
async function handleSetSticker(ctx) {
  // if (!ctx.isAdmin) {
  //   return { success: false, message: "❌ Perintah ini khusus untuk admin." }
  // }

  let mediaData = null
  try {
    mediaData = await ctx.downloadMedia()
  } catch (e) {
    console.error("[Ping Set] Gagal mengunduh media:", e)
  }

  if (!mediaData || !mediaData.buffer) {
    return {
      success: false,
      message:
        "⚠️ Kirim, reply, atau react stiker yang ingin dijadikan balasan ping!",
    }
  }

  setStoredStickerBuffer(mediaData.buffer)
  return { success: true, message: "✅ Stiker balasan ping berhasil diset!" }
}

// Logika Bisnis: Unset Stiker Ping
async function handleUnsetSticker(ctx) {
  // if (!ctx.isAdmin) {
  //   return { success: false, message: "❌ Perintah ini khusus untuk admin." }
  // }

  unsetStoredSticker()
  return {
    success: true,
    message: "✅ Stiker ping dihapus. Bot kembali membalas 'pong' biasa.",
  }
}

// Logika Bisnis: Ambil Respons Ping (Stiker atau Teks)
function getPingResponse() {
  const stickerBuffer = getStoredStickerBuffer()
  if (stickerBuffer) {
    return { type: "sticker", content: stickerBuffer }
  }
  return { type: "text", content: { text: "pong! 🏓" } }
}

module.exports = {
  handleSetSticker,
  handleUnsetSticker,
  getPingResponse,
}
