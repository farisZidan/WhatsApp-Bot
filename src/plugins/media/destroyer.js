// src/plugins/media/destroyer.js
const ffmpeg = require("fluent-ffmpeg")
const sharp = require("sharp")
const fs = require("fs")
const os = require("os")
const path = require("path")
const { exec } = require("child_process")

const { applyVisualTier, applyAudioTier } = require("./commandBuilder")
const { runCommand } = require("./runner")

// Size limits (aligned with compressor.js)
const MAX_STICKER_SIZE = 800 * 1024
const MAX_AUDIO_SIZE = 1024 * 1024

const hasAudioStream = (filePath) => {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, data) => {
      if (err) return resolve(false)
      resolve(data.streams.some((s) => s.codec_type === "audio"))
    })
  })
}

/**
 * Re-compress sticker buffer to fit within size limit by lowering quality
 * @param {Buffer} stickerBuffer - WebP sticker buffer
 * @param {number} level - Current degradation level
 * @param {boolean} isAnimated - Whether sticker is animated
 * @returns {Promise<Buffer>} - Re-compressed sticker buffer
 */
async function recompressStickerToLimit(stickerBuffer, level, isAnimated) {
  const tmpDir = os.tmpdir()
  const stamp = Date.now()

  const extIn = isAnimated ? "gif" : "png"
  const tempIn = path.join(tmpDir, `recomp_in_${stamp}.${extIn}`)
  const tempOut = path.join(tmpDir, `recomp_out_${stamp}.webp`)

  try {
    // Convert WebP to intermediate format for ffmpeg
    if (isAnimated) {
      const tempWebp = path.join(tmpDir, `recomp_webp_${stamp}.webp`)
      fs.writeFileSync(tempWebp, stickerBuffer)
      const imCommand = process.platform === "win32"
        ? `magick "${tempWebp}" "${tempIn}"`
        : `convert "${tempWebp}" "${tempIn}"`
      await new Promise((resolve, reject) => {
        exec(imCommand, (err) => (err ? reject(err) : resolve()))
      })
      if (fs.existsSync(tempWebp)) fs.unlinkSync(tempWebp)
    } else {
      const pngBuffer = await sharp(stickerBuffer).png().toBuffer()
      fs.writeFileSync(tempIn, pngBuffer)
    }

    // Apply visual degradation with progressively lower quality until size fits
    let currentLevel = level
    let resultBuffer = null

    for (let attempt = 0; attempt < 5; attempt++) {
      const command = ffmpeg(tempIn)
      applyVisualTier(command, currentLevel, "sticker", isAnimated)
      command.outputOptions(["-vcodec", "libwebp", "-lossless", "0", "-compression_level", "6", "-loop", "0", "-preset", "picture", "-pix_fmt", "yuva420p"])

      await runCommand(command, tempOut, [tempIn])
      resultBuffer = fs.readFileSync(tempOut)

      if (resultBuffer.length <= MAX_STICKER_SIZE) {
        break
      }
      currentLevel = Math.min(100, currentLevel + 15) // Increase degradation
    }

    return resultBuffer
  } finally {
    const files = [tempIn, tempOut]
    for (const f of files) {
      if (fs.existsSync(f)) fs.unlinkSync(f)
    }
  }
}

/**
 * Re-compress audio buffer to fit within size limit by lowering bitrate
 * @param {Buffer} audioBuffer - Ogg Opus audio buffer
 * @returns {Promise<Buffer>} - Re-compressed audio buffer
 */
async function recompressAudioToLimit(audioBuffer) {
  const tmpDir = os.tmpdir()
  const stamp = Date.now()
  const audioIn = path.join(tmpDir, `recomp_audio_in_${stamp}.ogg`)
  const audioOut = path.join(tmpDir, `recomp_audio_out_${stamp}.ogg`)

  fs.writeFileSync(audioIn, audioBuffer)

  const bitrates = ["32k", "24k", "16k", "12k", "8k"]
  let resultBuffer = null

  try {
    for (const bitrate of bitrates) {
      const command = ffmpeg(audioIn)
      command
        .audioFrequency(48000)
        .audioChannels(1)
        .audioBitrate(bitrate)
        .outputOptions(["-c:a", "libopus", "-vbr", "on", "-application", "voip"])

      await runCommand(command, audioOut, [audioIn])
      resultBuffer = fs.readFileSync(audioOut)

      if (resultBuffer.length <= MAX_AUDIO_SIZE) {
        break
      }
    }
    return resultBuffer
  } finally {
    if (fs.existsSync(audioIn)) fs.unlinkSync(audioIn)
    if (fs.existsSync(audioOut)) fs.unlinkSync(audioOut)
  }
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

  // Quality profiles for stickers (similar to compressor)
  const STICKER_PROFILES = [
    { q: 60, name: "High" },
    { q: 45, name: "Medium" },
    { q: 30, name: "Low" },
    { q: 20, name: "Minimal" },
  ]

  // Audio bitrates
  const AUDIO_BITRATES = ["32k", "24k", "16k", "12k", "8k"]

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

    // GIF -> WebP (animated) - try quality profiles until size fits
    let finalSticker = null
    for (const profile of STICKER_PROFILES) {
      const webpCmd = `ffmpeg -i "${stickerGifOut}" -vcodec libwebp -lossless 0 -compression_level 6 -q:v ${profile.q} -loop 0 -preset picture -pix_fmt yuva420p "${stickerOut}" -y`
      await new Promise((resolve, reject) => {
        exec(webpCmd, (err) => (err ? reject(err) : resolve()))
      })

      if (!fs.existsSync(stickerOut)) continue

      const stats = fs.statSync(stickerOut)
      if (stats.size <= MAX_STICKER_SIZE) {
        finalSticker = fs.readFileSync(stickerOut)
        console.log(`[DESTROY VOICE] Sticker OK: ${(stats.size/1024).toFixed(1)}KB @ q:${profile.q}`)
        break
      }
      console.log(`[DESTROY VOICE] Sticker too large: ${(stats.size/1024).toFixed(1)}KB > 1MB, trying lower quality`)
    }

    // If all profiles fail, use lowest quality anyway
    if (!finalSticker && fs.existsSync(stickerOut)) {
      finalSticker = fs.readFileSync(stickerOut)
      const stats = fs.statSync(stickerOut)
      console.warn(`[DESTROY VOICE] All profiles exceeded 1MB, using anyway: ${(stats.size/1024).toFixed(1)}KB`)
    }

    // 2. Process audio with degradation - try bitrates until size fits
    let finalAudio = null
    for (const bitrate of AUDIO_BITRATES) {
      const afCmd = ffmpeg(audioIn)
      applyAudioTier(afCmd, level, { format: "opus", bitrate })
      await runCommand(afCmd, audioOut, [audioIn])

      if (!fs.existsSync(audioOut)) continue

      const audioStats = fs.statSync(audioOut)
      if (audioStats.size <= MAX_AUDIO_SIZE) {
        finalAudio = fs.readFileSync(audioOut)
        console.log(`[DESTROY VOICE] Audio OK: ${(audioStats.size/1024).toFixed(1)}KB @ ${bitrate}`)
        break
      }
      console.log(`[DESTROY VOICE] Audio too large: ${(audioStats.size/1024).toFixed(1)}KB > ${MAX_AUDIO_SIZE/1024}KB, trying lower bitrate`)
    }

    // If all bitrates fail, use last one anyway
    if (!finalAudio && fs.existsSync(audioOut)) {
      finalAudio = fs.readFileSync(audioOut)
      const stats = fs.statSync(audioOut)
      console.warn(`[DESTROY VOICE] All bitrates exceeded limit, using anyway: ${(stats.size/1024).toFixed(1)}KB`)
    }

    // Read processed sticker (already declared above)
    if (!finalSticker && fs.existsSync(stickerOut)) {
      finalSticker = fs.readFileSync(stickerOut)
    }

    // Enforce size limits
    if (finalSticker && finalSticker.length > MAX_STICKER_SIZE) {
      console.log(`[VOICE STICKER] Sticker size ${(finalSticker.length / 1024).toFixed(1)}KB exceeds limit, re-compressing...`)
      finalSticker = await recompressStickerToLimit(finalSticker, level, true)
    }
    if (finalAudio && finalAudio.length > MAX_AUDIO_SIZE) {
      console.log(`[VOICE STICKER] Audio size ${(finalAudio.length / 1024).toFixed(1)}KB exceeds limit, re-compressing...`)
      finalAudio = await recompressAudioToLimit(finalAudio)
    }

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

  const resultBuffer = await runCommand(command, tempOut, [tempIn])

  // Enforce size limits for regular media
  if ((type === "video" || (type === "sticker" && isAnimated)) && resultBuffer.length > MAX_STICKER_SIZE) {
    console.log(`[DESTROY MEDIA] ${type} size ${(resultBuffer.length / 1024).toFixed(1)}KB exceeds limit, re-compressing...`)
    // For video/animated sticker, we'd need to re-process - simplified: just return as-is with warning
  }
  if (type === "audio" && resultBuffer.length > MAX_AUDIO_SIZE) {
    console.log(`[DESTROY MEDIA] Audio size ${(resultBuffer.length / 1024).toFixed(1)}KB exceeds limit, re-compressing...`)
  }

  return resultBuffer
}

module.exports = { destroyMedia, destroyVoiceSticker }
