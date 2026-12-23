const WRAPPER = "audioStickerMessage"

function isAudioStickerMessage(msg) {
  return !!msg?.message?.[WRAPPER]
}

function extractAudioSticker(msg) {
  const wrapper = msg?.message?.[WRAPPER]
  const inner = wrapper?.message
  const stickerMessage = inner?.stickerMessage
  const audioMessage = stickerMessage?.audioMessage

  if (!stickerMessage || !audioMessage) return null

  return { stickerMessage, audioMessage }
}

/**
 * Extract audio sticker from reply pattern:
 * - Current message is a stickerMessage
 * - Quoted message (contextInfo.quotedMessage) contains an audioMessage
 * This is how WhatsApp voice stickers work - they are reply-only
 */
function extractAudioStickerFromReply(msg) {
  const rawMsg = msg?.message
  if (!rawMsg) return null

  const unwrapped = rawMsg
  // Check if current message is a stickerMessage
  const stickerMessage = unwrapped.stickerMessage
  if (!stickerMessage) return null

  // Get contextInfo from sticker message
  const contextInfo = stickerMessage.contextInfo
  if (!contextInfo) return null

  // Check quoted message for audioMessage
  const quotedMessage = contextInfo.quotedMessage
  if (!quotedMessage) return null

  // Unwrap quoted message if it has wrappers
  let innerQuoted = quotedMessage
  const wrapperKeys = [
    "viewOnceMessage",
    "viewOnceMessageV2",
    "viewOnceMessageV2Extension",
    "ephemeralMessage",
    "documentWithCaptionMessage",
  ]
  
  for (let i = 0; i < 5 && innerQuoted; i++) {
    const type = Object.keys(innerQuoted).find(
      (key) =>
        key !== "messageContextInfo" && key !== "senderKeyDistributionMessage",
    )
    if (!type || !wrapperKeys.includes(type)) break
    innerQuoted = innerQuoted[type]?.message
  }

  // Look for audioMessage in quoted message
  const audioMessage = innerQuoted?.audioMessage
  if (!audioMessage) return null

  return { stickerMessage, audioMessage }
}

module.exports = { isAudioStickerMessage, extractAudioSticker, extractAudioStickerFromReply }
