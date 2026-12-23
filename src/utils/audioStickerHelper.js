// src/utils/audioStickerHelper.js
// Stiker suara = stickerMessage yang punya audioMessage di dalamnya.
// WhatsApp mengirimnya dalam dua bentuk (input: objek `message`, bukan wrapper `m`):
//   1. Bentuk wrapper (Baileys >= 7.3, mengikuti WA Web):
//        { audioStickerMessage: { message: { stickerMessage: { ..., audioMessage } } } }
//   2. Bentuk langsung (juga terbaca oleh Baileys 7.0.0-rc14):
//        { stickerMessage: { ..., audioMessage } }
// Keduanya dinormalisasi ke { stickerMessage, audioMessage }.

const WRAPPER_KEYS = [
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "ephemeralMessage",
  "documentWithCaptionMessage",
]

function getType(obj) {
  if (!obj || typeof obj !== "object") return null
  return Object.keys(obj).find(
    (key) => key !== "messageContextInfo" && key !== "senderKeyDistributionMessage",
  )
}

// Membuka wrapper viewOnce / ephemeral / documentWithCaption
function unwrapMessage(message) {
  let curr = message
  for (let i = 0; i < 5 && curr; i++) {
    const type = getType(curr)
    if (!type || !WRAPPER_KEYS.includes(type)) break
    curr = curr[type]?.message
  }
  return curr
}

// Mengekstrak pasangan { stickerMessage, audioMessage } dari objek message.
// Dipakai untuk pesan langsung, pesan yang di-quote, cache, dan reaksi.
function extractAudioSticker(message) {
  const inner = unwrapMessage(message)
  if (!inner) return null

  const wrapped = inner.audioStickerMessage?.message
  const stickerMessage = wrapped?.stickerMessage || inner.stickerMessage
  if (!stickerMessage) return null

  const audioMessage = stickerMessage.audioMessage || wrapped?.audioMessage
  if (!audioMessage) return null

  return { stickerMessage, audioMessage }
}

// Bentuk payload yang disimpan ke cache & dipakai downloader: audio tetap nested
function toAudioStickerPayload(pair) {
  return {
    stickerMessage: { ...pair.stickerMessage, audioMessage: pair.audioMessage },
  }
}

/**
 * Pola balasan: stiker (pesan sekarang) me-reply audio (pesan yang di-quote).
 * Dipakai saat membuat stiker suara dari audio.
 */
function extractAudioStickerFromReply(message) {
  const inner = unwrapMessage(message)
  const stickerMessage = inner?.stickerMessage
  const quoted = stickerMessage?.contextInfo?.quotedMessage
  if (!quoted) return null

  const audioMessage = unwrapMessage(quoted)?.audioMessage
  if (!audioMessage) return null

  return { stickerMessage, audioMessage }
}

function isAudioStickerMessage(message) {
  return !!extractAudioSticker(message)
}

module.exports = {
  unwrapMessage,
  isAudioStickerMessage,
  extractAudioSticker,
  extractAudioStickerFromReply,
  toAudioStickerPayload,
}
