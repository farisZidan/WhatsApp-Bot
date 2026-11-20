// src/plugins/sima/handler.js
const service = require("./service")

async function handleListJadwal(ctx) {
  try {
    const token = ctx.userAuth?.sima_token
    const username = ctx.userAuth?.sima_user || ctx.userAuth?.username || ctx.userAuth?.nim

    if (!token)
      return await ctx.send(
        "❌ Token SIMA tidak ditemukan. Silakan login ulang via *.login*.",
        { reply: true },
      )

    const text = await service.getSchedule(username, token)
    await ctx.send(text, { reply: true })
  } catch (error) {
    if (error.message === "TOKEN_INVALID") {
      await ctx.send(
        "❌ Sesi login SIMA kedaluwarsa. Silakan login ulang via *.login*.",
        { reply: true },
      )
    } else {
      console.error("[SIMA LIST ERROR]:", error)
      await ctx.send("❌ Terjadi kesalahan saat mengambil data jadwal SIMA.", {
        reply: true,
      })
    }
  }
}

async function handleManualAbsen(ctx) {
  try {
    const token = ctx.userAuth?.sima_token
    const username = ctx.userAuth?.sima_user || ctx.userAuth?.username || ctx.userAuth?.nim

    if (!token)
      return await ctx.send(
        "❌ Token SIMA tidak ditemukan. Silakan login ulang via *.login*.",
        { reply: true },
      )

    const resultText = await service.executeManualAbsen(username, token)
    await ctx.send(resultText, { reply: true })
  } catch (error) {
    if (error.message === "TOKEN_INVALID") {
      await ctx.send(
        "❌ Sesi login SIMA kedaluwarsa. Silakan login ulang via *.login*.",
        { reply: true },
      )
    } else {
      console.error("[SIMA MANUAL ABSEN ERROR]:", error)
      await ctx.send("❌ Gagal menjalankan presensi manual.", { reply: true })
    }
  }
}

async function execute(ctx) {
  const subCommand = ctx.args[0]?.toLowerCase()

  if (!subCommand && ctx.text.trim().toLowerCase() === ".absen") {
    return await handleManualAbsen(ctx)
  }

  if (!subCommand && ctx.text.trim().toLowerCase() === ".jadwal") {
    return await handleListJadwal(ctx)
  }

  switch (subCommand) {
    case "list":
    case "jadwal":
      await handleListJadwal(ctx)
      break

    case "manual":
    case "absen":
      await handleManualAbsen(ctx)
      break

    default:
      await handleListJadwal(ctx)
  }
}

module.exports = { execute }
