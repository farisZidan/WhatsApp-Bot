// src/plugins/spam/service.js
const messageHelper = require("../../utils/messageHelper")

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function handleSpamMessage(ctx) {
  // Pastikan ctx memiliki struktur pesan yang valid (bukan array)
  if (Array.isArray(ctx)) {
    throw new Error("Kontek album tidak didukung untuk perintah ini.")
  }

  const mentionedJids =
    ctx.raw?.message?.extendedTextMessage?.contextInfo?.mentionedJid || []
  const targetUser = mentionedJids[0] || ctx.args[0]
  let spamCount = parseInt(ctx.args[1], 10)

  if (!targetUser) {
    await messageHelper.replyMessage(
      ctx.sock,
      ctx.chat,
      { text: "⚠️ Tag target spam! Contoh: `.spam @user 10`" },
      ctx.raw,
    )
    return
  }

  if (isNaN(spamCount) || spamCount <= 0) spamCount = 5
  if (spamCount > 20) spamCount = 20 // Batas aman anti-banned

  const tagTarget = targetUser.includes("@")
    ? `@${targetUser.split("@")[0]}`
    : targetUser

  await messageHelper.replyMessage(
    ctx.sock,
    ctx.chat,
    { text: `🚀 Memulai ping sebanyak ${spamCount} kali ke ${tagTarget}...` },
    ctx.raw,
  )

  for (let i = 1; i <= spamCount; i++) {
    try {
      await messageHelper.sendSafeMessage(ctx.sock, ctx.chat, {
        text: `Woi ${tagTarget} (${i}/${spamCount})`,
        mentions: targetUser.includes("@") ? [targetUser] : [],
      })
      if (i < spamCount) await sleep(1000)
    } catch (err) {
      console.error(`[Spam Error] Gagal mengirim pesan ke-${i}:`, err.message)
    }
  }
}

// ⚠️ PASTIKAN EKSPOR INI ADA DAN NAMANYA SAMA PERSIS
module.exports = {
  handleSpamMessage,
}
