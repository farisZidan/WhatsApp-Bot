// src/core/normalizer.js
const downloader = require("./media/downloader")
const mediaStore = require("./media/mediaStore")
const messageHelper = require("../utils/messageHelper")
const { extractAudioSticker, extractAudioStickerFromReply } = require("../utils/audioStickerHelper")
const { handleAlbumMessage } = require("./media/albumAggregator")

const MEDIA_KEYS = [
  "imageMessage",
  "videoMessage",
  "documentMessage",
  "stickerMessage",
  "audioMessage",
]

const WRAPPER_KEYS = [
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "ephemeralMessage",
  "documentWithCaptionMessage",
]

// 🛡️ FUNGSI UNIVERSAL: Pembersih JID (Menghapus Device ID & Menyamakan Domain)
const cleanJid = (jid) => {
  if (!jid) return ""
  return jid.replace(/:\d+/, "").replace(/@c\.us/, "@s.whatsapp.net")
}

const getMsgType = (msgObj) => {
  if (!msgObj || typeof msgObj !== "object") return null
  return Object.keys(msgObj).find(
    (key) =>
      key !== "messageContextInfo" && key !== "senderKeyDistributionMessage",
  )
}

// Membuka wrapper Baileys (viewOnce, ephemeral, documentWithCaption)
const unwrapMessage = (msgObj) => {
  let curr = msgObj
  for (let i = 0; i < 5 && curr; i++) {
    const type = getMsgType(curr)
    if (!type || !WRAPPER_KEYS.includes(type)) break
    curr = curr[type]?.message
  }
  return curr
}

// Mengambil payload media bersih dalam bentuk { [mediaKey]: payload }
const extractMediaPayload = (msgObj) => {
  const unwrapped = unwrapMessage(msgObj)
  if (!unwrapped) return null
  const type = getMsgType(unwrapped)
  if (!type || !MEDIA_KEYS.includes(type)) return null
  return { [type]: unwrapped[type] }
}

// Sticker Audio Helper: Mengekstrak pasangan stickerMessage & audioMessage dari pesan
const extractAudioStickerPair = (msgObj) => {
  const unwrapped = unwrapMessage(msgObj)
  if (!unwrapped) return null

  const stickerMessage =
    unwrapped.stickerMessage ||
    unwrapped.stickerAudioMessage?.stickerMessage ||
    null
  const audioMessage =
    unwrapped.audioMessage ||
    unwrapped.stickerAudioMessage?.audioMessage ||
    null

  if (!stickerMessage || !audioMessage) return null
  return { stickerMessage, audioMessage }
}



async function buildContext(sock, m) {
  const rawChat = m.key.remoteJid
  const isGroup = rawChat.endsWith("@g.us")

  // ==========================================
  // 🎯 EKSTRAKSI JID UNIVERSAL & BERSIH
  // ==========================================
  const chat = cleanJid(rawChat)
  const rawParticipant = m.key.participant || m.participant
  const sender = isGroup ? cleanJid(rawParticipant) : chat

  const rawAlt =
    m.key.remoteJidAlt || (isGroup ? m.key.participantAlt || "" : "")
  const cleanPhoneSource = rawAlt || sender
  const senderPhone = cleanPhoneSource.replace(/\D/g, "")
  const chatPhone = chat.replace(/\D/g, "")

  const msgType = getMsgType(m.message)
  if (!msgType) return null

  const audioSticker = extractAudioSticker(m)
  // Check for reply-based audio sticker: stickerMessage that quotes an audioMessage
  const replyAudioSticker = extractAudioStickerFromReply(m)
  const isAudioSticker = !!audioSticker || !!replyAudioSticker

  let realMessage = unwrapMessage(m.message) || m.message
  let realMsgType = getMsgType(realMessage)

  if (isAudioSticker) {
    if (audioSticker) {
      // Native audioStickerMessage wrapper
      realMessage = {
        stickerMessage: audioSticker.stickerMessage,
        audioMessage: audioSticker.audioMessage,
      }
    } else if (replyAudioSticker) {
      // Reply-based: current message is sticker, quoted message is audio
      realMessage = {
        stickerMessage: replyAudioSticker.stickerMessage,
        audioMessage: replyAudioSticker.audioMessage,
      }
    }
    realMsgType = "stickerMessage"
  }

  const contextInfo =
    realMessage.extendedTextMessage?.contextInfo ||
    realMessage.imageMessage?.contextInfo ||
    realMessage.videoMessage?.contextInfo ||
    realMessage.documentMessage?.contextInfo ||
    realMessage.audioMessage?.contextInfo ||
    {}

  const rawQuoted = contextInfo.quotedMessage
  const quotedMessage = rawQuoted ? unwrapMessage(rawQuoted) : null
  const quotedMediaPayload = quotedMessage
    ? extractMediaPayload(quotedMessage)
    : null
  const hasQuotedMedia = !!quotedMediaPayload
  const stanzaId = contextInfo.stanzaId

  // ==========================================
  // SIMPAN MEDIA KE DALAM CACHE & DISK
  // ==========================================
  const hasMedia = MEDIA_KEYS.includes(realMsgType)

  if (isAudioSticker || hasMedia) {
    await mediaStore.saveMedia(m.key.id, realMessage)
  }

  // Simpan media dari reply hanya jika belum ada cache untuk stanzaId tersebut
  if (stanzaId && quotedMediaPayload) {
    const existing = await mediaStore.getMediaPayload(stanzaId)
    if (!existing) {
      await mediaStore.saveMedia(stanzaId, quotedMediaPayload)
    }
  }

  const text =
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
    ? !!extractMediaPayload(reactedMessagePayload)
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
  // AUDIO STICKER RESOLVER (closure over buildContext variables)
  // ==========================================
  const resolveAudioStickerPayload = async () => {
    // 1. Jika ini reply-based audio sticker (sticker quoting audio), audio is in quoted message
    if (replyAudioSticker) {
      // The sticker is in the current message, audio is in the quoted message
      // We already have both from extractAudioStickerFromReply
      return replyAudioSticker
    }

    // 2. Native audioStickerMessage wrapper - check current message
    if (audioSticker) {
      const ownCached = await mediaStore.getMediaPayload(m.key.id)
      const pairFromOwn =
        extractAudioStickerPair(ownCached) || extractAudioStickerPair(realMessage)
      if (pairFromOwn) return pairFromOwn
    }

    // 3. Jika ini reply, cek cache stanzaId dulu lalu quotedMessage
    if (stanzaId) {
      const cachedQuoted = await mediaStore.getMediaPayload(stanzaId)
      const pairFromCache = extractAudioStickerPair(cachedQuoted)
      if (pairFromCache) return pairFromCache
    }

    if (quotedMessage) {
      const pairFromQuoted = extractAudioStickerPair(quotedMessage)
      if (pairFromQuoted) return pairFromQuoted
    }

    // 4. Jika reaction ke pesan audio-sticker
    if (isReaction && reactedMessagePayload) {
      const pairFromReaction = extractAudioStickerPair(reactedMessagePayload)
      if (pairFromReaction) return pairFromReaction
    }

    return null
  }

  // ==========================================
  // SUSUN CONTEXT DASAR (TERALOKASI LENGKAP)
  // ==========================================
  const baseCtx = {
    sock,
    raw: m,
    chat,
    sender,
    senderPhone,
    chatPhone,
    isGroup,
    messageId: m.key.id,
    text: String(text).trim(),
    hasMedia: hasMedia || isAlbumChild || hasQuotedMedia || hasReactedMedia,
    hasAudioSticker: isAudioSticker,
    quoted: quotedMessage,
    stanzaId: stanzaId || reactionTargetId,
    isReaction,
    reactionEmoji,

    isAlbumParent,
    albumMediaCount,
    albumParentId,
    isCompleteAlbum: false,
    albumChildren: [],

    downloadMedia: async () => {
      // 1. Prioritas utama: jika command dikirim lewat reply ke pesan lain
      if (stanzaId || quotedMessage) {
        const cachedQuoted = stanzaId
          ? await mediaStore.getMediaPayload(stanzaId)
          : null
        const targetPayload =
          extractMediaPayload(cachedQuoted) ||
          quotedMediaPayload ||
          cachedQuoted

        if (targetPayload) {
          return await downloader.downloadMedia(targetPayload)
        }
      }

      // 2. Jika berasal dari reaction pada pesan media
      if (isReaction && reactedMessagePayload) {
        return await downloader.downloadMedia(
          extractMediaPayload(reactedMessagePayload) || reactedMessagePayload,
        )
      }

      // 3. Jika audio sticker pada pesan ini sendiri
      if (isAudioSticker) {
        const payload = await mediaStore.getMediaPayload(m.key.id)
        const stickerPayload = payload?.stickerMessage
          ? { stickerMessage: payload.stickerMessage }
          : extractMediaPayload(realMessage)
        return await downloader.downloadMedia(stickerPayload)
      }

      // 4. Fallback: media pada pesan ini sendiri
      const ownPayload = extractMediaPayload(realMessage) || realMessage
      return await downloader.downloadMedia(ownPayload)
    },

    downloadAudioSticker: async () => {
      const pair = await resolveAudioStickerPayload()
      if (!pair?.stickerMessage || !pair?.audioMessage) {
        return null // atau throw Error jika command mewajibkan audio-sticker
      }

      const [sticker, audio] = await Promise.all([
        downloader.downloadMedia({ stickerMessage: pair.stickerMessage }),
        downloader.downloadMedia({ audioMessage: pair.audioMessage }),
      ])

      return {
        sticker: sticker.buffer,
        audio: audio.buffer,
        stickerMime: sticker.mime,
        audioMime: audio.mime,
      }
    },

    reply: async (teks) => {
      return await messageHelper.replyMessage(sock, chat, { text: teks }, m)
    },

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

module.exports = { buildContext, cleanJid }
