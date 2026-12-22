// src/utils/messageHelper.js

const DEFAULT_EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "application/pdf": "pdf",
}

function normalizeJid(jid) {
  if (!jid || typeof jid !== "string") return jid
  const trimmed = jid.trim()
  if (!trimmed) return trimmed
  // Jika sudah punya domain (@s.whatsapp.net, @lid, @g.us, dll), biarkan
  if (trimmed.includes("@")) return trimmed
  // Jika hanya digit / nomor telepon, jadikan JID WhatsApp standar
  const digitsOnly = trimmed.replace(/\D/g, "")
  return digitsOnly ? `${digitsOnly}@s.whatsapp.net` : trimmed
}

function resolveFileName(fileName, mimetype) {
  if (fileName) return fileName
  const ext = DEFAULT_EXT_BY_MIME[mimetype] || "bin"
  return `file_${Date.now()}.${ext}`
}

function buildPayload({
  text = "",
  caption = "",
  media = null,
  type = null,
  mimetype = null,
  fileName = null,
  mentions = null,
  sound = null,
}) {
  const bodyText =
    typeof text === "string" && text.length > 0 ? text : caption || ""
  const extra =
    Array.isArray(mentions) && mentions.length > 0 ? { mentions } : {}

  if (!media) {
    if (typeof text === "object" && text !== null) {
      return { ...text, ...extra }
    }
    return { text: bodyText, ...extra }
  }

  const resolvedMime = mimetype || "application/octet-stream"
  const normalizedType = (type || "").toLowerCase()

  switch (normalizedType) {
    case "document":
      return {
        document: media,
        mimetype: resolvedMime,
        fileName: resolveFileName(fileName, resolvedMime),
        ...(bodyText ? { caption: bodyText } : {}),
        ...extra,
      }

    case "sticker":
      return {
        sticker: media,
        ...extra,
      }

    case "audiosticker":
    case "voiceSticker":
    case "audioSticker":
      return {
        sticker: media,
        sound: sound || null,
        ...extra,
      }

    case "video":
      return {
        video: media,
        ...(bodyText ? { caption: bodyText } : {}),
        ...extra,
      }

    case "audio":
      return {
        audio: media,
        mimetype:
          resolvedMime === "application/octet-stream"
            ? "audio/mpeg"
            : resolvedMime,
        ...extra,
      }

    case "image":
    default:
      return {
        image: media,
        ...(bodyText ? { caption: bodyText } : {}),
        ...extra,
      }
  }
}

/**
 * Mengirim pesan secara aman dengan mekanisme percobaan ulang (retry) jika koneksi terputus.
 */
async function sendSafeMessage(
  sock,
  jid,
  content,
  quotedMessage = null,
  maxAttempts = 12,
  intervalMs = 5000,
) {
  let attempt = 0
  const options = {}

  if (quotedMessage) {
    options.quoted = quotedMessage
  }

  while (attempt < maxAttempts) {
    attempt++
    try {
      const result = await sock.sendMessage(jid, content, options)
      if (attempt > 1) {
        console.log(
          `[WA Safe Send] Pesan berhasil terkirim ke ${jid} setelah percobaan ke-${attempt}`,
        )
      }
      return result
    } catch (error) {
      console.warn(
        `[WA Safe Send] Socket belum siap/terputus untuk ${jid} (Percobaan ${attempt}/${maxAttempts}) [${error?.message || error}]. Menunggu ${intervalMs / 1000} detik...`,
      )
      await new Promise((resolve) => setTimeout(resolve, intervalMs))
    }
  }

  console.error(
    `[WA Safe Send] Gagal total mengirim pesan ke ${jid} setelah ${maxAttempts} percobaan.`,
  )
  throw new Error(
    `Gagal mengirim pesan ke ${jid} setelah ${maxAttempts} percobaan.`,
  )
}

/**
 * Wrapper pengiriman cerdas dengan preprocessing otomatis berdasarkan opsi.
 */
async function sendSmartMessage(sock, jid, opts = {}, defaultQuoted = null) {
  const {
    text = "",
    caption = "",
    media = null,
    type = null,
    reply = false,
    to = null,
    fileName = null,
    mimetype = null,
    mentions = null,
    sound = null,
    maxAttempts = 12,
    intervalMs = 5000,
  } = opts

  const targetJid = normalizeJid(to || jid)
  const payload = buildPayload({
    text,
    caption,
    media,
    type,
    mimetype,
    fileName,
    mentions,
    sound,
  })

  let quotedMessage = null
  if (typeof reply === "object" && reply !== null) {
    quotedMessage = reply
  } else if (reply === true) {
    quotedMessage = defaultQuoted
  }

  return await sendSafeMessage(
    sock,
    targetJid,
    payload,
    quotedMessage,
    maxAttempts,
    intervalMs,
  )
}

async function sendMessage(sock, jid, content, quotedMessage = null) {
  return await sendSafeMessage(sock, jid, content, quotedMessage)
}

async function sendGroupMessage(sock, groupJid, content, quotedMessage = null) {
  return await sendSafeMessage(sock, groupJid, content, quotedMessage)
}

async function replyMessage(sock, jid, content, quotedMessage) {
  if (!quotedMessage) {
    console.warn(
      "[replyMessage] Peringatan: Memanggil replyMessage tanpa objek quotedMessage. Pesan akan dikirim normal.",
    )
  }
  return await sendSafeMessage(sock, jid, content, quotedMessage)
}

async function sendSticker(sock, jid, stickerContent, quotedMessage = null) {
  return await sendSafeMessage(
    sock,
    jid,
    { sticker: stickerContent },
    quotedMessage,
  )
}

async function sendAudioSticker(
  sock,
  jid,
  stickerBuf,
  audioBuf,
  quotedMessage = null,
  maxAttempts = 12,
  intervalMs = 5000,
) {
  try {
    return await sendSafeMessage(
      sock,
      jid,
      { sticker: stickerBuf, sound: audioBuf },
      quotedMessage,
      maxAttempts,
      intervalMs,
    )
  } catch (err) {
    console.error("[sendAudioSticker] ERROR ASLI:", err?.message || err)
    console.error("[sendAudioSticker] Stack:", err?.stack)
    throw err
  }
}

module.exports = {
  sendSafeMessage,
  sendSmartMessage,
  sendMessage,
  sendGroupMessage,
  replyMessage,
  sendSticker,
  sendAudioSticker,
}
