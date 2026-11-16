// src/plugins/spam/handler.js
const service = require("./service")
const messageHelper = require("../../utils/messageHelper")

async function execute(ctx) {
  try {
    await service.handleSpamMessage(ctx)
  } catch (error) {
    console.error("[Spam Handler Error]:", error.message)
    // Gunakan messageHelper agar dijamin aman meskipun ctx bermasalah
    await messageHelper.replyMessage(
      ctx.sock,
      ctx.chat,
      { text: `❌ Terjadi kesalahan: ${error.message}` },
      ctx.raw,
    )
  }
}

module.exports = { execute }
