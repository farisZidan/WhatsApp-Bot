// sticker/compressor.js

const { exec } = require("child_process")
const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const util = require("util")

const execPromise = util.promisify(exec)
const MAX_STICKER_SIZE = 800 * 1024
const MAX_AUDIO_SIZE = 1024 * 1024
const MAX_AUDIO_DURATION = 30

// Profil kualitas, dari tertinggi ke terendah
const COMPRESSION_PROFILES = [
  { fps: 15, q: 60, name: "Optimal Sultan" },
  { fps: 12, q: 40, name: "Optimal Menengah" },
  { fps: 10, q: 25, name: "Optimal Standar" },
  { fps: 8, q: 12, name: "Mode Bertahan Hidup" },
]

// Tahap pemangkasan durasi (rasio terhadap durasi asli)
const DURATION_TRIM_STAGES = [0.9, 0.75, 0.6, 0.5, 0.4, 0.3]

// Bitrate audio bertahap
const AUDIO_BITRATES = [32, 24, 16, 12, 8]

function ensureTmpDir() {
  const tmpDir = path.join(__dirname, "../tmp")
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true })
  return tmpDir
}

async function getDuration(filePath) {
  try {
    const { stdout } = await execPromise(
      `ffprobe -v error -show_entries format=duration -of csv=p=0 "${filePath}"`,
    )
    return parseFloat(stdout.trim()) || 0
  } catch (e) {
    return 0
  }
}

/**
 * Encode satu percobaan WebP dengan profil & durasi tertentu.
 * Mengembalikan { buffer, size, duration } atau null kalau gagal.
 */
async function encodeWebpAttempt(
  rawInputPath,
  outputPath,
  profile,
  maxDurationSec,
) {
  const webpCommand = `ffmpeg -i "${rawInputPath}" -an -vcodec libwebp -vf "fps=${profile.fps},scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000@0.0" -lossless 0 -compression_level 6 -q:v ${profile.q} -loop 0 -preset picture -pix_fmt yuva420p -t ${maxDurationSec} "${outputPath}" -y`

  await execPromise(webpCommand)
  if (!fs.existsSync(outputPath)) return null

  const stats = fs.statSync(outputPath)
  const buffer = fs.readFileSync(outputPath)

  // WebP animasi tidak menyimpan durasi total di metadata format,
  // jadi kita pakai durasi yang diminta sebagai acuan (dibatasi durasi sumber).
  const sourceDuration = await getDuration(rawInputPath)
  const effectiveDuration = Math.min(
    maxDurationSec,
    sourceDuration > 0 ? sourceDuration : maxDurationSec,
  )

  return { buffer, size: stats.size, duration: effectiveDuration }
}

/**
 * Kompres video ke sticker WebP.
 * Fase 1: durasi penuh, profil tertinggi → terendah.
 * Fase 2: kalau semua gagal, pangkas durasi bertahap dan ulangi dari profil tertinggi.
 * Mengembalikan { buffer, duration } — duration adalah durasi visual final.
 */
async function compressVideoToSticker(videoBuffer) {
  const tmpDir = ensureTmpDir()
  const filename = crypto.randomBytes(6).toString("hex")
  const rawInputPath = path.join(tmpDir, `${filename}_raw.mp4`)
  const outputPath = path.join(tmpDir, `${filename}.webp`)

  fs.writeFileSync(rawInputPath, videoBuffer)
  let finalResult = null

  try {
    const sourceDuration = await getDuration(rawInputPath)
    const baseDuration = Math.min(
      sourceDuration > 0 ? sourceDuration : 30,
      MAX_AUDIO_DURATION,
    )
    console.log(
      `[FFMPEG] Durasi sumber: ${sourceDuration.toFixed(2)}s, base: ${baseDuration.toFixed(2)}s`,
    )

    // ---------- FASE 1: durasi penuh, profil bertahap ----------
    for (const profile of COMPRESSION_PROFILES) {
      console.log(
        `[FFMPEG PRO] Fase 1 - ${profile.name} (FPS: ${profile.fps}, Q: ${profile.q}, dur: ${baseDuration.toFixed(1)}s)...`,
      )
      const attempt = await encodeWebpAttempt(
        rawInputPath,
        outputPath,
        profile,
        baseDuration,
      )
      if (!attempt) continue

      const sizeKB = (attempt.size / 1024).toFixed(2)
      if (attempt.size <= MAX_STICKER_SIZE) {
        console.log(
          `[FFMPEG SUCCESS] Fase 1 lolos dengan ${profile.name}! Size: ${sizeKB} KB, dur: ${attempt.duration.toFixed(2)}s`,
        )
        finalResult = attempt
        break
      } else {
        console.log(`[FFMPEG REJECT] Fase 1 ${sizeKB} KB > limit, lanjut...`)
      }
    }

    // ---------- FASE 2: pangkas durasi, ulangi dari profil tertinggi ----------
    if (!finalResult) {
      console.log(
        "[FFMPEG] Fase 1 gagal semua. Masuk Fase 2: pangkas durasi bertahap.",
      )
      for (const ratio of DURATION_TRIM_STAGES) {
        const trimmedDuration = Math.max(1, baseDuration * ratio)
        console.log(
          `[FFMPEG TRIM] Coba durasi ${trimmedDuration.toFixed(2)}s (${(ratio * 100).toFixed(0)}% dari base)`,
        )

        for (const profile of COMPRESSION_PROFILES) {
          console.log(
            `[FFMPEG PRO] Fase 2 - ${profile.name} @ ${trimmedDuration.toFixed(1)}s...`,
          )
          const attempt = await encodeWebpAttempt(
            rawInputPath,
            outputPath,
            profile,
            trimmedDuration,
          )
          if (!attempt) continue

          const sizeKB = (attempt.size / 1024).toFixed(2)
          if (attempt.size <= MAX_STICKER_SIZE) {
            console.log(
              `[FFMPEG SUCCESS] Fase 2 lolos dengan ${profile.name} @ ${attempt.duration.toFixed(2)}s! Size: ${sizeKB} KB`,
            )
            finalResult = attempt
            break
          } else {
            console.log(
              `[FFMPEG REJECT] Fase 2 ${sizeKB} KB > limit, lanjut...`,
            )
          }
        }

        if (finalResult) break
      }
    }

    if (!finalResult) {
      throw new Error(
        "Video terlalu kompleks bahkan setelah pemangkasan durasi. Coba video yang lebih pendek.",
      )
    }

    return { buffer: finalResult.buffer, duration: finalResult.duration }
  } catch (error) {
    console.error("[FFMPEG FATAL ERROR]", error.message)
    throw error
  } finally {
    if (fs.existsSync(rawInputPath)) fs.unlinkSync(rawInputPath)
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath)
  }
}

/**
 * Ekstrak audio dari video buffer menjadi Ogg Opus.
 * maxDurationSec menentukan batas durasi audio (mengikuti durasi visual final).
 * Mengembalikan { buffer, duration, bitrate } atau null kalau tidak ada audio.
 */
async function extractAudioForSticker(
  videoBuffer,
  maxDurationSec = MAX_AUDIO_DURATION,
) {
  if (!maxDurationSec || maxDurationSec <= 0) {
    console.warn("[FFMPEG AUDIO] maxDurationSec tidak valid:", maxDurationSec)
    return null
  }
  const tmpDir = ensureTmpDir()
  const filename = crypto.randomBytes(6).toString("hex")
  const rawInputPath = path.join(tmpDir, `${filename}_raw.mp4`)
  const audioPath = path.join(tmpDir, `${filename}.ogg`)

  fs.writeFileSync(rawInputPath, videoBuffer)
  let audioResult = null

  try {
    let hasAudio = false
    try {
      const { stdout } = await execPromise(
        `ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "${rawInputPath}"`,
      )
      hasAudio = stdout.trim().length > 0
    } catch (e) {
      hasAudio = false
    }

    if (!hasAudio) {
      console.log("[FFMPEG AUDIO] Video tidak memiliki audio track, skip.")
      return null
    }

    const sourceDuration = await getDuration(rawInputPath)
    const targetDuration = Math.min(sourceDuration, maxDurationSec)
    console.log(
      `[FFMPEG AUDIO] Durasi sumber: ${sourceDuration.toFixed(2)}s, target audio: ${targetDuration.toFixed(2)}s`,
    )

    for (const bitrate of AUDIO_BITRATES) {
      const audioCommand = `ffmpeg -i "${rawInputPath}" -vn -ac 1 -ar 48000 -c:a libopus -b:a ${bitrate}k -vbr on -application voip -af "aresample=async=1:first_pts=0" -t ${targetDuration} "${audioPath}" -y`
      await execPromise(audioCommand)

      if (!fs.existsSync(audioPath)) continue

      const stats = fs.statSync(audioPath)
      const sizeKB = (stats.size / 1024).toFixed(2)

      if (stats.size <= MAX_AUDIO_SIZE) {
        const audioDuration = await getDuration(audioPath)
        console.log(
          `[FFMPEG AUDIO] Sukses ${bitrate}k: ${sizeKB} KB, durasi ${audioDuration.toFixed(2)}s`,
        )
        audioResult = {
          buffer: fs.readFileSync(audioPath),
          duration: audioDuration,
          bitrate,
        }
        break
      } else {
        console.log(
          `[FFMPEG AUDIO] ${bitrate}k -> ${sizeKB} KB > 1 MB, turunkan bitrate...`,
        )
      }
    }

    if (!audioResult) {
      console.warn("[FFMPEG AUDIO] Semua bitrate masih >1 MB, audio dilewati.")
    }
  } catch (error) {
    console.error("[FFMPEG AUDIO ERROR]", error.message)
    return null
  } finally {
    if (fs.existsSync(rawInputPath)) fs.unlinkSync(rawInputPath)
    if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath)
  }

  return audioResult
}

module.exports = { compressVideoToSticker, extractAudioForSticker }
