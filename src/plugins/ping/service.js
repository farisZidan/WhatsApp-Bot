// src/core/ping/service.js
const fs = require("fs")
const path = require("path")

const stickerFilePath = path.join(__dirname, "../../../data/pingSticker.webp")
const audioFilePath = path.join(__dirname, "../../../data/pingStickerAudio.ogg")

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

// Helper membaca buffer audio stiker tersimpan
function getStoredAudioBuffer() {
  try {
    if (fs.existsSync(audioFilePath)) {
      return fs.readFileSync(audioFilePath)
    }
  } catch (e) {
    console.error("[Ping Service] Gagal membaca file audio stiker:", e)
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

// Helper menyimpan buffer audio stiker ke file lokal
function setStoredAudioBuffer(buffer) {
  const dir = path.dirname(audioFilePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  fs.writeFileSync(audioFilePath, buffer)
}

// Helper menghapus file stiker
function unsetStoredSticker() {
  try {
    if (fs.existsSync(stickerFilePath)) {
      fs.unlinkSync(stickerFilePath)
    }
    if (fs.existsSync(audioFilePath)) {
      fs.unlinkSync(audioFilePath)
    }
  } catch (e) {
    console.error("[Ping Service] Gagal menghapus file stiker:", e)
  }
}

// Logika Bisnis: Set Stiker Ping (mendukung voice sticker)
async function handleSetSticker(ctx) {
  // if (!ctx.isAdmin) {
  //   return { success: false, message: "❌ Perintah ini khusus untuk admin." }
  // }

  let mediaData = null
  try {
    // Handle voice sticker (audioSticker) - has both sticker and audio
    if (ctx.hasAudioSticker) {
      const { sticker: stickerBuffer, audio: audioBuffer } = await ctx.downloadAudioSticker()
      setStoredStickerBuffer(stickerBuffer)
      setStoredAudioBuffer(audioBuffer)
      return { success: true, message: "✅ Stiker bersuara balasan ping berhasil diset!" }
    }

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
  // Clear any existing audio when setting regular sticker
  if (fs.existsSync(audioFilePath)) {
    fs.unlinkSync(audioFilePath)
  }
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
  const audioBuffer = getStoredAudioBuffer()
  
  if (stickerBuffer) {
    if (audioBuffer) {
      // Voice sticker
      return { buffer: stickerBuffer, type: "audioSticker", sound: audioBuffer }
    }
    // Regular sticker
    return { buffer: stickerBuffer, type: "sticker" }
  }
  return "pong! 🏓"
}

module.exports = {
  handleSetSticker,
  handleUnsetSticker,
  getPingResponse,
}
