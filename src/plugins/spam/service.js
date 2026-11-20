// src/plugins/spam/service.js

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function resolveSpamTargets(ctx) {
  const mentionedJids =
    ctx.raw?.message?.extendedTextMessage?.contextInfo?.mentionedJid || []

  const hasAllKeyword =
    /(?:^|\s)@?all(?:\s|$)/i.test(ctx.text || "") ||
    (ctx.args || []).some((arg) => /^@?all$/i.test(arg))

  // 1. Jika targetnya @all / all di grup
  if (hasAllKeyword) {
    if (!ctx.isGroup) {
      return { error: "⚠️ Perintah `@all` hanya bisa digunakan di dalam grup." }
    }
    const metadata = await ctx.sock.groupMetadata(ctx.chat)
    const jids = (metadata.participants || []).map((p) => p.id).filter(Boolean)
    if (!jids.length) {
      return { error: "❌ Daftar anggota grup kosong atau gagal diambil." }
    }
    return { jids, isAll: true }
  }

  // 2. Jika ada beberapa @mention
  if (mentionedJids.length > 0) {
    return { jids: [...new Set(mentionedJids)], isAll: false }
  }

  // 3. Fallback jika input nomor manual (misal 628xxx atau 628xxx@s.whatsapp.net)
  const rawNumberArgs = (ctx.args || []).filter((arg) =>
    /^\+?\d{6,}$/.test(arg),
  )
  if (rawNumberArgs.length > 0) {
    const jids = rawNumberArgs.map((num) => {
      const clean = num.replace(/\D/g, "")
      return `${clean}@s.whatsapp.net`
    })
    return { jids: [...new Set(jids)], isAll: false }
  }

  return {
    error:
      "⚠️ Tag satu/beberapa user atau gunakan `@all` beserta jumlahnya. Contoh: `.spam @user1 @user2 5` atau `.spam @all 5`",
  }
}

async function handleSpamMessage(ctx) {
  const { jids, error } = await resolveSpamTargets(ctx)
  if (error) {
    await ctx.send(error, { reply: true })
    return
  }

  // Ambil angka jumlah dari argumen terakhir (jika valid), default 5, batas aman maksimal 20
  const lastArg = ctx.args?.[ctx.args.length - 1]
  let spamCount = parseInt(lastArg, 10)
  if (isNaN(spamCount) || spamCount <= 0) spamCount = 5
  spamCount = Math.min(spamCount, 20)

  const mentionTags = jids.map((jid) => `@${jid.split("@")[0]}`).join(" ")

  await ctx.send(
    `🚀 Memulai ping sebanyak ${spamCount}x ke ${jids.length} target...`,
    { reply: true },
  )

  for (let i = 1; i <= spamCount; i++) {
    try {
      await ctx.send({
        text: `Woi ${mentionTags} (${i}/${spamCount})`,
        mentions: jids,
        reply: false,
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
