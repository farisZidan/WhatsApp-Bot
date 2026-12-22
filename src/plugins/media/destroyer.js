// src/plugins/media/destroyer.js
const ffmpeg = require("fluent-ffmpeg")
const sharp = require("sharp")
const fs = require("fs")
const os = require("os")
const path = require("path")
const { exec } = require("child_process")

const { applyVisualTier, applyAudioTier } = require("./commandBuilder")
const { runCommand } = require("./runner")

const hasAudioStream = (filePath) => {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, data) => {
      if (err) return resolve(false)
      resolve(data.streams.some((s) => s.codec_type === "audio"))
    })
  })
}

/**
 * Destroy voice sticker (sticker + audio) - apply visual degradation to sticker,
 * audio degradation to audio, then re-combine as voice sticker.
 * @param {Buffer} stickerBuffer - WebP sticker buffer
 * @param {Buffer} audioBuffer - Ogg Opus audio buffer
 * @param {number} level - Degradation level 1-100
 * @returns {Promise<{sticker: Buffer, audio: Buffer}>}
 */
async function destroyVoiceSticker(stickerBuffer, audioBuffer, level) {
  const tmpDir = os.tmpdir()
  const stamp = Date.now()
  
  // Save sticker as WebP
  const stickerIn = path.join(tmpDir, `vs_sticker_in_${stamp}.webp`)
  const stickerOut = path.join(tmpDir, `vs_sticker_out_${stamp}.webp`)
  fs.writeFileSync(stickerIn, stickerBuffer)
  
  // Save audio as Ogg
  const audioIn = path.join(tmpDir, `vs_audio_in_${stamp}.ogg`)
  const audioOut = path.join(tmpDir, `vs_audio_out_${stamp}.ogg`)
  fs.writeFileSync(audioIn, audioBuffer)

  try {
    // 1. Process sticker visual (convert to GIF for ffmpeg, apply filters, back to WebP)
    const stickerGifIn = path.join(tmpDir, `vs_sticker_gif_in_${stamp}.gif`)
    const stickerGifOut = path.join(tmpDir, `vs_sticker_gif_out_${stamp}.gif`)
    
    // WebP -> GIF
    const imCommand = process.platform === "win32"
      ? `magick "${stickerIn}" "${stickerGifIn}"`
      : `convert "${stickerIn}" "${stickerGifIn}"`
    await new Promise((resolve, reject) => {
      exec(imCommand, (err) => (err ? reject(err) : resolve()))
    })

    // Apply visual degradation to GIF
    const vfCmd = ffmpeg(stickerGifIn)
    applyVisualTier(vfCmd, level, "sticker", true) // isVideoProcess = true for animated
    await runCommand(vfCmd, stickerGifOut, [stickerGifIn])

    // GIF -> WebP (animated)
    const webpCmd = `ffmpeg -i "${stickerGifOut}" -vcodec libwebp -lossless 0 -compression_level 6 -q:v 50 -loop 0 -preset picture -pix_fmt yuva420p "${stickerOut}" -y`
    await new Promise((resolve, reject) => {
      exec(webpCmd, (err) => (err ? reject(err) : resolve()))
    })

    // 2. Process audio with degradation
    const afCmd = ffmpeg(audioIn)
    applyAudioTier(afCmd, level, { format: "opus", bitrate: "32k" })
    await runCommand(afCmd, audioOut, [audioIn])

    const finalSticker = fs.readFileSync(stickerOut)
    const finalAudio = fs.readFileSync(audioOut)
    
    return { sticker: finalSticker, audio: finalAudio }
  } finally {
    // Cleanup
    const files = [stickerIn, stickerOut, audioIn, audioOut, stickerGifIn, stickerGifOut]
    for (const f of files) {
      if (fs.existsSync(f)) fs.unlinkSync(f)
    }
  }
}

/**
 * Destroy regular media (image, video, audio, sticker)
 */
async function destroyMedia(buffer, type, level, isAnimated = false) {
  let extIn =
    type === "video"
      ? "mp4"
      : type === "audio"
        ? "mp3"
        : type === "sticker"
          ? isAnimated
            ? "gif"
            : "png"
          : "jpg"
  let extOut = "jpg"
  switch (type) {
    case "image":
      extOut = "jpg"
      break
    case "video":
      extOut = "mp4"
      break
    case "audio":
      extOut = "mp3"
      break
    case "sticker":
      extOut = isAnimated ? "gif" : "png"
      break
    default:
      extOut = "jpg"
  }

  if (type === "sticker") {
    try {
      if (isAnimated) {
        const tempWebp = path.join(os.tmpdir(), `temp_im_in_${Date.now()}.webp`)
        const tempGif = path.join(os.tmpdir(), `temp_im_out_${Date.now()}.gif`)
        fs.writeFileSync(tempWebp, buffer)
        const imCommand =
          process.platform === "win32"
            ? `magick "${tempWebp}" "${tempGif}"`
            : `convert "${tempWebp}" "${tempGif}"`
        await new Promise((resolve, reject) => {
          exec(imCommand, (err) => (err ? reject(err) : resolve()))
        })
        buffer = fs.readFileSync(tempGif)
        if (fs.existsSync(tempWebp)) fs.unlinkSync(tempWebp)
        if (fs.existsSync(tempGif)) fs.unlinkSync(tempGif)
      } else {
        buffer = await sharp(buffer).png().toBuffer()
      }
    } catch (err) {
      console.error("❌ Gagal mendekode WebP:", err.message)
      throw err
    }
  }

  const tempIn = path.join(os.tmpdir(), `in_destroy_${Date.now()}.${extIn}`)
  const tempOut = path.join(os.tmpdir(), `out_destroy_${Date.now()}.${extOut}`)
  fs.writeFileSync(tempIn, buffer)

  const hasAudio =
    type === "audio" || (type === "video" && (await hasAudioStream(tempIn)))
  const isVideoProcess = type === "video" || (type === "sticker" && isAnimated)

  const command = ffmpeg(tempIn)
  if (type === "audio") command.noVideo()

  if (type === "image" || type === "video" || type === "sticker") {
    applyVisualTier(command, level, type, isVideoProcess)
  }

  if (hasAudio) {
    applyAudioTier(command, level) // default: format lama
  }

  return await runCommand(command, tempOut, [tempIn])
}

module.exports = { destroyMedia, destroyVoiceSticker }
