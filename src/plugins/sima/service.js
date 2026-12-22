// src/plugins/sima/service.js
const api = require("./api")
const format = require("./format")

const suspensionMap = new Map()

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function extractKodeKhusus(username) {
  if (!username) return "G.211"
  return username.substring(0, 5)
}

async function executeManualAbsen(username, token) {
  const kodeKhusus = extractKodeKhusus(username)
  const result = await api.getJadwalHariIni(token, kodeKhusus)

  const daftarJadwal = Array.isArray(result) ? result : result?.jadwal || []

  if (!daftarJadwal || daftarJadwal.length === 0) {
    return `📭 Tidak ada jadwal presensi untuk hari ini.`
  }

  let successCount = 0
  let failCount = 0
  let skippedCount = 0
  let report = `📋 *LAPORAN PRESENSI MANUAL*\n\n`

  for (const kelas of daftarJadwal) {
    const idPresensi = kelas.id_presensi
    const idJadwal = kelas.id_jadwal
    const namaMk = kelas.nm_makul

    if (kelas.status_presensi !== "1") {
      skippedCount++
      let statusInfo = "Belum dibuka dosen (Kode 0)"
      if (kelas.status_presensi === "2") {
        statusInfo = "Sudah diabsen sebelumnya (Kode 2)"
      }
      report += `⚠️ *${namaMk}*: ${statusInfo}\n`
      continue
    }

    await sleep(3000)

    try {
      const res = await api.pressPresensi(
        token,
        idPresensi,
        idJadwal,
        kodeKhusus,
      )

      if (res.status === "200" || res.st === "1") {
        successCount++
        report += `✅ *${namaMk}*: Berhasil Check-in!\n`
      } else {
        failCount++
        report += `❌ *${namaMk}*: Gagal diproses\n`
      }
    } catch (err) {
      failCount++
      report += `❌ *${namaMk}*: Gagal (${err.message})\n`
    }
  }

  report += `\n✨ Selesai!\n├ Berhasil Check-in: ${successCount}\n├ Gagal: ${failCount}\n└ Dilewati: ${skippedCount}`
  return report
}

async function getSchedule(username, token) {
  const kodeKhusus = extractKodeKhusus(username)
  const result = await api.getJadwalHariIni(token, kodeKhusus)

  const daftarJadwal = Array.isArray(result)
    ? result
    : result?.result || result?.jadwal || []

  if (!daftarJadwal || daftarJadwal.length === 0) {
    return null
  }

  return format.formatScheduleList(daftarJadwal)
}

module.exports = {
  extractKodeKhusus,
  executeManualAbsen,
  suspensionMap,
  sleep,
  getSchedule,
  // Re-export formatters for backward compatibility
  DEFAULT_STYLE: format.DEFAULT_STYLE,
  wrapText: format.wrapText,
  formatIconLine: format.formatIconLine,
  formatScheduleList: format.formatScheduleList,
  formatAttendanceSuccess: format.formatAttendanceSuccess,
  formatAttendanceFail: format.formatAttendanceFail,
}
