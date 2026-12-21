// src/plugins/media/commandBuilder.js
const { buildVisualFilter, buildAudioFilter } = require("./filterBuilder")

/**
 * Terapkan tier visual ke objek command fluent-ffmpeg.
 * @param {object} command instance ffmpeg()
 * @param {number} level
 * @param {'image'|'video'|'sticker'} type
 * @param {boolean} isVideoProcess true untuk video atau sticker animasi
 */
function applyVisualTier(command, level, type, isVideoProcess) {
  const vf = buildVisualFilter(level, type)
  command.videoFilters(vf)

  if (type === "video") {
    const crfValue = Math.min(51, 32 + Math.floor(level / 2))
    command.outputOptions([
      "-vcodec",
      "libx264",
      "-profile:v",
      "baseline",
      "-preset",
      "ultrafast",
      "-crf",
      `${crfValue}`,
    ])
    command.fps(Math.max(4, 20 - Math.floor(level / 5)))
  } else if (isVideoProcess) {
    command.fps(Math.max(4, 20 - Math.floor(level / 5)))
    command.outputOptions(["-loop", "0"])
  } else if (type === "image") {
    command.outputOptions([
      "-q:v",
      String(Math.max(1, Math.floor(level / 2.5))),
    ])
  }
}

/**
 * Terapkan tier audio ke objek command fluent-ffmpeg.
 * @param {object} command
 * @param {number} level
 * @param {object} opts
 * @param {'default'|'opus'} [opts.format='default']
 * @param {string} [opts.bitrate='32k'] untuk format opus
 */
function applyAudioTier(command, level, opts = {}) {
  const af = buildAudioFilter(level)
  const format = opts.format || "default"

  if (format === "opus") {
    command
      .audioFrequency(48000)
      .audioChannels(1)
      .audioFilters(af)
      .audioBitrate(opts.bitrate || "32k")
      .outputOptions(["-c:a", "libopus", "-vbr", "on", "-application", "voip"])
  } else {
    command
      .audioFrequency(8000)
      .audioChannels(1)
      .audioFilters(af)
      .audioBitrate("8k")
  }
}

module.exports = { applyVisualTier, applyAudioTier }
