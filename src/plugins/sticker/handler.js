// plugins/sticker/handler.js

const { Sticker, StickerTypes } = require("wa-sticker-formatter")
const {
  compressVideoToSticker,
  extractAudioForSticker,
} = require("./compressor")
const messageHelper = require("../../utils/messageHelper")

const MUTE_FLAGS = new Set(["mute", "m", "nosound", "noaudio", "tanpasuara"])

function isMuteArg(ctx) {
  if (Array.isArray(ctx.args) && ctx.args.length > 0) {
    return MUTE_FLAGS.has(String(ctx.args[0] || "").toLowerCase())
  }
  const tokens = String(ctx.text || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  const args = tokens.filter(
    (t) => ![".s", "s", "sticker", ".sticker"].includes(t),
  )
  return args.some((t) => MUTE_FLAGS.has(t))
}

module.exports = {
  execute: async (ctx) => {
    if (!ctx.hasMedia) {
      return await ctx.reply(
        "❌ Kirim gambar/video dengan caption .s, atau reply media dengan .s",
      )
    }

    if (ctx.hasAudioSticker) {
      try {
        const { sticker, audio } = await ctx.downloadAudioSticker()
        await messageHelper.sendAudioSticker(
          ctx.sock,
          ctx.chat,
          sticker,
          audio,
          null,
        )
        return
      } catch (e) {
        return await ctx.reply(
          `❌ Gagal menyalin sticker bersuara: ${e.message}`,
        )
      }
    }

    const wantMute = isMuteArg(ctx)

    try {
      const mediaData = await ctx.downloadMedia()
      if (!mediaData?.buffer) throw new Error("Buffer media kosong.")

      // Gambar → sticker biasa
      if (mediaData.type !== "video") {
        const sticker = new Sticker(mediaData.buffer, {
          pack: "Homelab Bot Pack",
          author: "LXC Alpine Bot",
          type: StickerTypes.FULL,
          quality: 70,
        })
        await ctx.send({ media: await sticker.toBuffer(), type: "sticker" })
        return
      }

      // Video → kompres visual dulu
      console.log("[STICKER] Mengompres visual video...")
      const visualResult = await compressVideoToSticker(mediaData.buffer)
      const finalStickerBuffer = visualResult.buffer
      const visualDuration = visualResult.duration
      const audioTarget = Math.max(0.5, visualDuration - 0.1)

      console.log(
        `[STICKER] Visual final: ${(finalStickerBuffer.length / 1024).toFixed(1)} KB, durasi ${visualDuration.toFixed(2)}s`,
      )

      let audioResult = null
      if (!wantMute) {
        // Audio mengikuti durasi visual final
        audioResult = await extractAudioForSticker(
          mediaData.buffer,
          audioTarget,
        )
      }

      if (audioResult?.buffer && !wantMute) {
        console.log(
          `[STIKER SUCCESS] Mengirim sticker bersuara (audio ${(audioResult.buffer.length / 1024).toFixed(1)} KB, ${audioResult.duration.toFixed(2)}s)`,
        )
        await messageHelper.sendAudioSticker(
          ctx.sock,
          ctx.chat,
          finalStickerBuffer,
          audioResult.buffer,
          null,
        )
      } else {
        console.log(`[STIKER SUCCESS] Mengirim sticker biasa`)
        await ctx.send({ media: finalStickerBuffer, type: "sticker" })
      }
    } catch (error) {
      console.error("[STICKER HANDLER ERROR]", error.message)
      await ctx.reply(`❌ Gagal membuat stiker.\nPenyebab: ${error.message}`)
    }
  },
}
