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

module.exports = { destroyMedia }
