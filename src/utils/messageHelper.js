// src/utils/messageHelper.js

/**
 * Mengirim pesan secara aman dengan mekanisme percobaan ulang (retry) jika koneksi terputus.
 * @param {Object} sock - Instance socket WhatsApp
 * @param {String} jid - Target JID (Bisa JID Personal atau Group JID @g.us)
 * @param {Object} content - Konten pesan (misal: { text: "Halo" } atau { sticker: ... })
 * @param {Object} [quotedMessage] - (Opsional) Objek pesan asli jika ingin melakukan reply / quote
 * @param {Number} [maxAttempts=12] - Maksimal percobaan (default: 12)
 * @param {Number} [intervalMs=5000] - Jeda antar percobaan dalam milidetik (default: 5000)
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

  // Jika ada objek pesan yang ingin dikutip (reply), masukkan ke options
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
        `[WA Safe Send] Socket belum siap/terputus untuk ${jid} (Percobaan ${attempt}/${maxAttempts}). Menunggu ${intervalMs / 1000} detik...`,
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
 * Mengirim pesan umum secara aman ke chat personal maupun grup.
 */
async function sendMessage(sock, jid, content, quotedMessage = null) {
  return await sendSafeMessage(sock, jid, content, quotedMessage)
}

/**
 * Khusus untuk mengirim pesan ke dalam Grup WhatsApp dengan mekanisme retry.
 */
async function sendGroupMessage(sock, groupJid, content, quotedMessage = null) {
  return await sendSafeMessage(sock, groupJid, content, quotedMessage)
}

/**
 * Khusus untuk membalas (reply) pesan tertentu secara aman dengan mengutip pesan target.
 * @param {Object} sock - Instance socket WhatsApp
 * @param {String} jid - Target JID
 * @param {Object} content - Konten pesan
 * @param {Object} quotedMessage - Objek pesan asli yang akan di-reply
 */
async function replyMessage(sock, jid, content, quotedMessage) {
  if (!quotedMessage) {
    console.warn(
      "[replyMessage] Peringatan: Memanggil replyMessage tanpa objek quotedMessage. Pesan akan dikirim normal.",
    )
  }
  return await sendSafeMessage(sock, jid, content, quotedMessage)
}

/**
 * Khusus untuk mengirim stiker secara aman (mendukung buffer stiker).
 * @param {Object} sock - Instance socket WhatsApp
 * @param {String} jid - Target JID
 * @param {Buffer} stickerBuffer - Buffer WebP stiker
 * @param {Object} [quotedMessage] - (Opsional) Pesan yang ingin di-reply
 */
async function sendSticker(sock, jid, stickerBuffer, quotedMessage = null) {
  return await sendSafeMessage(
    sock,
    jid,
    { sticker: stickerBuffer },
    quotedMessage,
  )
}

module.exports = {
  sendSafeMessage,
  sendMessage,
  sendGroupMessage,
  replyMessage,
  sendSticker,
}
