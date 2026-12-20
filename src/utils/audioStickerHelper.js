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

module.exports = { isAudioStickerMessage, extractAudioSticker }
