// src/plugins/media/runner.js
const fs = require("fs")

/**
 * Jalankan command fluent-ffmpeg dan kembalikan Buffer hasil.
 * Membersihkan file temp setelah selesai.
 * @param {object} command
 * @param {string} tempOut path output
 * @param {string[]} cleanupPaths path yang perlu dihapus setelah selesai
 * @returns {Promise<Buffer>}
 */
function runCommand(command, tempOut, cleanupPaths = []) {
  return new Promise((resolve, reject) => {
    command
      .on("start", () => console.log(`🚀 [FFMPEG] Processing...`))
      .on("end", () => {
        const resultBuffer = fs.readFileSync(tempOut)
        for (const p of [tempOut, ...cleanupPaths]) {
          if (fs.existsSync(p)) fs.unlinkSync(p)
        }
        resolve(resultBuffer)
      })
      .on("error", (err) => {
        for (const p of [tempOut, ...cleanupPaths]) {
          if (fs.existsSync(p)) fs.unlinkSync(p)
        }
        reject(err)
      })
      .save(tempOut)
  })
}

module.exports = { runCommand }
