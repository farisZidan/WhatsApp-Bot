// src/core/normalizer.js
const downloader = require('./media/downloader');
const mediaStore = require('./media/mediaStore'); 
const messageHelper = require('../utils/messageHelper');
const { extractAudioSticker } = require('../utils/audioStickerHelper');
const { handleAlbumMessage } = require('./media/albumAggregator');


// 🛡️ FUNGSI UNIVERSAL: Pembersih JID (Menghapus Device ID & Menyamakan Domain)
const cleanJid = (jid) => {
    if (!jid) return '';
    return jid.replace(/:\d+/, '').replace(/@c\.us/, '@s.whatsapp.net');
};

const getMsgType = (msgObj) => {
    return Object.keys(msgObj).find(key => key !== 'messageContextInfo' && key !== 'senderKeyDistributionMessage');
};

async function buildContext(sock, m) {
  const rawChat = m.key.remoteJid
  const isGroup = rawChat.endsWith("@g.us")

  // ==========================================
  // 🎯 EKSTRAKSI JID UNIVERSAL & BERSIH
  // ==========================================
  const chat = cleanJid(rawChat) // ID Ruangan (Group JID / Personal JID)

  // Cari participant di m.key.participant ATAU m.participant
  const rawParticipant = m.key.participant || m.participant
  const sender = isGroup ? cleanJid(rawParticipant) : chat // Selalu JID Individu Pengirim

  // 🎯 EKSTRAKSI NOMOR TELEPON BERSIH (Mendukung @lid & @s.whatsapp.net)
  // Jika ada remoteJidAlt (biasanya berisi 628xxx@s.whatsapp.net), ambil itu. Jika tidak, bersihkan dari sender.
  const rawAlt =
    m.key.remoteJidAlt || (isGroup ? m.key.participantAlt || "" : "")
  const cleanPhoneSource = rawAlt || sender
  const senderPhone = cleanPhoneSource.replace(/\D/g, "") // Ambil digit angkanya saja (misal: 628995700653)
  const chatPhone = chat.replace(/\D/g, "")

  const msgType = getMsgType(m.message)
  if (!msgType) return null

  const audioSticker = extractAudioSticker(m)
  const isAudioSticker = !!audioSticker

  let realMessage = m.message
  let realMsgType = msgType

  if (isAudioSticker) {
    realMessage = {
      stickerMessage: audioSticker.stickerMessage,
      audioMessage: audioSticker.audioMessage,
    }
    realMsgType = "stickerMessage"
  } else if (msgType === "viewOnceMessageV2") {
    realMessage = m.message.viewOnceMessageV2.message
    realMsgType = getMsgType(realMessage)
  }

  const contextInfo =
    realMessage.extendedTextMessage?.contextInfo ||
    realMessage.imageMessage?.contextInfo ||
    realMessage.videoMessage?.contextInfo ||
    {}
  const quotedMessage = contextInfo.quotedMessage
  const stanzaId = contextInfo.stanzaId

  // ==========================================
  // SIMPAN MEDIA KE DALAM CACHE & DISK
  // ==========================================
  const hasMedia = [
    "imageMessage",
    "videoMessage",
    "documentMessage",
    "stickerMessage",
    "audioMessage",
  ].includes(realMsgType)
  const hasQuotedMedia = quotedMessage
    ? [
        "imageMessage",
        "videoMessage",
        "documentMessage",
        "stickerMessage",
        "audioMessage",
      ].includes(getMsgType(quotedMessage))
    : false

  if (isAudioSticker) {
    // simpan dua payload sekaligus di bawah satu message id
    await mediaStore.saveMedia(m.key.id, realMessage)
  } else if (hasMedia) {
    await mediaStore.saveMedia(m.key.id, realMessage)
  }

  if (hasQuotedMedia && stanzaId) {
    await mediaStore.saveMedia(stanzaId, quotedMessage)
  }

  let text =
    realMessage.conversation ||
    realMessage.extendedTextMessage?.text ||
    realMessage.imageMessage?.caption ||
    realMessage.videoMessage?.caption ||
    realMessage.documentMessage?.caption ||
    ""

  const isReaction = realMsgType === "reactionMessage"
  let reactionTargetId = null
  let reactionEmoji = null
  let reactedMessagePayload = null

  if (isReaction) {
    reactionEmoji = realMessage.reactionMessage.text
    reactionTargetId = realMessage.reactionMessage.key.id
    reactedMessagePayload = await mediaStore.getMediaPayload(reactionTargetId)
  }

  const hasReactedMedia = reactedMessagePayload
    ? [
        "imageMessage",
        "videoMessage",
        "documentMessage",
        "stickerMessage",
        "audioMessage",
      ].includes(getMsgType(reactedMessagePayload))
    : false

  const albumMessage = realMessage.albumMessage
  const isAlbumParent = !!albumMessage
  const albumMediaCount = isAlbumParent
    ? (albumMessage.expectedImageCount || 0) +
      (albumMessage.expectedVideoCount || 0)
    : 0

  const messageAssociation = realMessage.messageContextInfo?.messageAssociation
  const isAlbumChild =
    messageAssociation &&
    (messageAssociation.associationType === 1 ||
      messageAssociation.associationType === "MEDIA_ALBUM")
  const albumParentId = isAlbumChild
    ? messageAssociation.parentMessageKey?.id
    : null

  // ==========================================
  // SUSUN CONTEXT DASAR (TERALOKASI LENGKAP)
  // ==========================================
  const baseCtx = {
    sock,
    raw: m,
    chat, // 📍 JID Ruangan Asli (bisa @lid / @g.us)
    sender, // 👤 JID Individu Asli Pengirim
    senderPhone, // 📱 Nomor telepon bersih pengirim (untuk whitelist/pembacaan mudah)
    chatPhone, // 📱 Nomor telepon bersih ruangan
    isGroup,
    messageId: m.key.id,
    text: String(text).trim(),
    hasMedia: hasMedia || isAlbumChild || hasQuotedMedia || hasReactedMedia,
    hasAudioSticker: isAudioSticker,
    quoted: quotedMessage,
    stanzaId: stanzaId || reactionTargetId,
    isReaction,
    reactionEmoji: reactionEmoji,

    isAlbumParent,
    albumMediaCount,
    albumParentId,
    isCompleteAlbum: false,
    albumChildren: [],

    downloadMedia: async () => {
      if (isAudioSticker) {
        const payload = await mediaStore.getMediaPayload(m.key.id)
        return await downloader.downloadMedia({
          stickerMessage: payload.stickerMessage,
        })
      }
      if (baseCtx.isReaction && reactedMessagePayload) {
        return await downloader.downloadMedia(reactedMessagePayload)
      }
      if (hasQuotedMedia) {
        if (stanzaId) {
          const fullQuotedPayload = await mediaStore.getMediaPayload(stanzaId)
          if (fullQuotedPayload) {
            return await downloader.downloadMedia(fullQuotedPayload)
          }
        }
        return await downloader.downloadMedia(quotedMessage)
      }
      return await downloader.downloadMedia(realMessage)
    },

    downloadAudioSticker: async () => {
      if (!isAudioSticker) return null
      const payload = await mediaStore.getMediaPayload(m.key.id)
      if (!payload?.stickerMessage || !payload?.audioMessage) {
        throw new Error("Payload audio sticker tidak ditemukan di cache")
      }
      const [sticker, audio] = await Promise.all([
        downloader.downloadMedia({ stickerMessage: payload.stickerMessage }),
        downloader.downloadMedia({ audioMessage: payload.audioMessage }),
      ])
      return {
        sticker: sticker.buffer,
        audio: audio.buffer,
        stickerMime: sticker.mime,
        audioMime: audio.mime,
      }
    },

    // Balasan cepat (tetap dipertahankan agar kompatibel dengan pemanggilan lama)
    reply: async (teks) => {
      return await messageHelper.replyMessage(sock, chat, { text: teks }, m)
    },

    // Pengiriman terpadu dengan preprocessing otomatis & retry
    send: async (input, extraOpts = {}) => {
      if (
        typeof input === "object" &&
        input !== null &&
        !Buffer.isBuffer(input)
      ) {
        return await messageHelper.sendSmartMessage(sock, chat, input, m)
      }
      return await messageHelper.sendSmartMessage(
        sock,
        chat,
        { text: input, ...extraOpts },
        m,
      )
    },
  }

  const finalCtx = await handleAlbumMessage(baseCtx)
  if (!finalCtx) return null

  if (finalCtx.isCompleteAlbum) {
    console.log(
      `[NORMALIZER] ✂️ Memecah 1 Album menjadi ${finalCtx.albumChildren.length} Context Terpisah.`,
    )
    const { albumChildren, ...cleanCtx } = finalCtx

    return finalCtx.albumChildren.map((payload) => ({
      ...cleanCtx,
      isCompleteAlbum: false,
      hasMedia: true,
      downloadMedia: async () => await downloader.downloadMedia(payload),
    }))
  }

  if (stanzaId) {
    const pastAlbumPayloads =
      await mediaStore.getAlbumChildrenPayloads(stanzaId)

    if (pastAlbumPayloads) {
      console.log(
        `[NORMALIZER] 🔗 Menemukan Relasi Parent! Menarik ${pastAlbumPayloads.length} media lama dari reply.`,
      )
      const { albumChildren, ...cleanCtx } = finalCtx

      return pastAlbumPayloads.map((payload) => ({
        ...cleanCtx,
        hasMedia: true,
        downloadMedia: async () => await downloader.downloadMedia(payload),
      }))
    }
  }

  if (isReaction && reactionTargetId) {
    const reactedAlbumPayloads =
      await mediaStore.getAlbumChildrenPayloads(reactionTargetId)

    if (reactedAlbumPayloads) {
      console.log(
        `[NORMALIZER] 🖼️ Reaksi pada Album Parent! Menarik ${reactedAlbumPayloads.length} media dari album.`,
      )
      const { albumChildren, ...cleanCtx } = finalCtx

      return reactedAlbumPayloads.map((payload) => ({
        ...cleanCtx,
        hasMedia: true,
        downloadMedia: async () => await downloader.downloadMedia(payload),
      }))
    }
  }

  return finalCtx
}

module.exports = { buildContext, cleanJid };
