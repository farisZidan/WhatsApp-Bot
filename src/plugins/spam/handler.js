// src/plugins/spam/handler.js
const service = require("./service")

async function execute(ctx) {
  try {
    await service.handleSpamMessage(ctx)
  } catch (error) {
    console.error("[Spam Handler Error]:", error.message)
    // Gunakan messageHelper agar dijamin aman meskipun ctx bermasalah
    await ctx.reply(`❌ Terjadi kesalahan: ${error.message}`)
  }
}

module.exports = { execute }
