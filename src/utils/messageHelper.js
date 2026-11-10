// src/utils/messageHelper.js

/**
 * Mengirim pesan secara aman dengan mekanisme percobaan ulang (retry) jika koneksi terputus.
 * @param {Object} sock - Instance socket WhatsApp
 * @param {String} jid - Target JID (Bisa JID Personal atau Group JID @g.us)
 * @param {Object} content - Konten pesan (misal: { text: "Halo" } atau { sticker: ... })
 * @param {Object} [quotedMessage] - (Opsional) Objek pesan asli jika ingin melakukan reply / quote
 * @param {Number} maxAttempts - Maksimal percobaan (default: 12)
 * @param {Number} intervalMs - Jeda antar percobaan dalam milidetik (default: 5000)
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
}

// Alias untuk memperjelas penggunaan di kode lain
async function sendGroupMessage(sock, groupJid, content, quotedMessage = null) {
  return await sendSafeMessage(sock, groupJid, content, quotedMessage)
}

async function replyMessage(sock, jid, content, targetMessageKey) {
  return await sendSafeMessage(sock, jid, content, targetMessageKey)
}

// Helper khusus pengiriman stiker yang aman
async function sendSticker(sock, jid, stickerContent, quotedMessage = null) {
  return await sendSafeMessage(
    sock,
    jid,
    { sticker: stickerContent },
    quotedMessage,
  )
}

module.exports = {
  sendSafeMessage,
  sendGroupMessage,
  replyMessage,
  sendSticker,
}
