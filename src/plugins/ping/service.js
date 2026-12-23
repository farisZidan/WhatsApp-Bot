// src/core/ping/service.js
const fs = require("fs")
const path = require("path")

const stickerFilePath = path.join(__dirname, "../../../data/pingSticker.webp")
const audioFilePath = path.join(__dirname, "../../../data/pingStickerAudio.ogg")
const metaFilePath = path.join(__dirname, "../../../data/pingStickerMeta.json")

// Helper membaca metadata tersimpan
function getStoredMeta() {
  try {
    if (fs.existsSync(metaFilePath)) {
      return JSON.parse(fs.readFileSync(metaFilePath, "utf8"))
    }
  } catch (e) {
    console.error("[Ping Service] Gagal membaca metadata:", e)
  }
  return { isVoiceSticker: false }
}

// Helper menyimpan metadata
function setStoredMeta(meta) {
  const dir = path.dirname(metaFilePath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  fs.writeFileSync(metaFilePath, JSON.stringify(meta))
}

// Helper menghapus metadata
function unsetStoredMeta() {
  try {
    if (fs.existsSync(metaFilePath)) {
      fs.unlinkSync(metaFilePath)
    }
  } catch (e) {
    console.error("[Ping Service] Gagal menghapus metadata:", e)
  }
}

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

// Helper membaca buffer audio tersimpan (untuk voice sticker)
function getStoredAudioBuffer() {
  try {
    if (fs.existsSync(audioFilePath)) {
      return fs.readFileSync(audioFilePath)
    }
  } catch (e) {
    console.error("[Ping Service] Gagal membaca file audio:", e)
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

// Helper menyimpan buffer audio ke file lokal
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

// Helper menghapus file audio
function unsetStoredAudio() {
  try {
    if (fs.existsSync(audioFilePath)) {
      fs.unlinkSync(audioFilePath)
    }
  } catch (e) {
    console.error("[Ping Service] Gagal menghapus file audio:", e)
  }
}

// Logika Bisnis: Set Stiker Ping (regular atau voice sticker)
async function handleSetSticker(ctx) {
  // if (!ctx.isAdmin) {
  //   return { success: false, message: "❌ Perintah ini khusus untuk admin." }
  // }

  let mediaData = null
  let isVoiceSticker = false
  let audioBuffer = null
  
  try {
    // Check if it's a voice sticker (audioSticker)
    if (ctx.hasAudioSticker) {
      isVoiceSticker = true
      const { sticker: stickerBuffer, audio: audioBuf } = await ctx.downloadAudioSticker()
      mediaData = { buffer: stickerBuffer }
      audioBuffer = audioBuf
    } else {
      mediaData = await ctx.downloadMedia()
    }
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
  
  if (isVoiceSticker && audioBuffer) {
    setStoredAudioBuffer(audioBuffer)
    setStoredMeta({ isVoiceSticker: true })
    return { success: true, message: "✅ Voice Stiker balasan ping berhasil diset!" }
  }
  
  setStoredMeta({ isVoiceSticker: false })
  return { success: true, message: "✅ Stiker balasan ping berhasil diset!" }
}

// Logika Bisnis: Unset Stiker Ping
async function handleUnsetSticker(ctx) {
  // if (!ctx.isAdmin) {
  //   return { success: false, message: "❌ Perintah ini khusus untuk admin." }
  // }

  unsetStoredSticker()
  unsetStoredAudio()
  unsetStoredMeta()
  return {
    success: true,
    message: "✅ Stiker ping dihapus. Bot kembali membalas 'pong' biasa.",
  }
}

// Logika Bisnis: Ambil Respons Ping (Stiker, Voice Stiker, atau Teks)
function getPingResponse() {
  const meta = getStoredMeta()
  const stickerBuffer = getStoredStickerBuffer()
  
  if (stickerBuffer) {
    if (meta.isVoiceSticker) {
      const audioBuffer = getStoredAudioBuffer()
      if (audioBuffer) {
        return { buffer: stickerBuffer, audio: audioBuffer, type: "audioSticker" }
      }
    }
    return { buffer: stickerBuffer, type: "sticker" }
  }
  return "pong! 🏓"
}

module.exports = {
  handleSetSticker,
  handleUnsetSticker,
  getPingResponse,
}
