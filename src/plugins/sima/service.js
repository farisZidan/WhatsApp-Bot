// src/plugins/sima/service.js
const api = require("./api")

const suspensionMap = new Map()

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function extractKodeKhusus(username) {
  if (!username) return "G.211"
  return username.substring(0, 5)
}

function formatScheduleList(schedules) {
  if (!schedules || schedules.length === 0) {
    return `🏛️ *JADWAL & PRESENSI HARI INI*\n\n✅ Tidak ada jadwal kuliah hari ini. Selamat beristirahat!`
  }

  let msg = `🏛️ *JADWAL & PRESENSI HARI INI*\n\n`

  schedules.forEach((item, idx) => {
    const matkul = item.nm_makul || item.matkul || "-"
    const kelas = item.kelas || "-"

    // Format Jam
    const rawJam = item.jam || item.jam_mulai || ""
    const jamStr = rawJam ? rawJam.substring(0, 5) : "-"

    // Header Mata Kuliah + Status Presensi
    msg += `*${idx + 1}. ${matkul}* (${kelas})\n`

    let statusBadge = "⏳ Belum Presensi"
    const stPresensi = item.st_presensi
    if (stPresensi === "On Time") {
      statusBadge = "✅ On Time"
    } else if (stPresensi) {
      statusBadge = stPresensi
    }
    msg += `   📌  Status: ${statusBadge}\n`

    // Detail Jam & Ruang Praktikum
    msg += `   ⏰  ${jamStr} WIB - 🏛️  ${item.ruang || "-"}\n`
    msg += `   ⚒️  ${item.ket_jadwal}\n`

    // Penanganan Dosen Ganda dengan Emoji Sejajar
    const dosen1 = item.nm_dosen1 || item.dosen || ""
    const dosen2 = item.nm_dosen2 || ""

    if (dosen1) {
      msg += `   🗣️  ${dosen1}\n`
    }
    if (dosen2 && dosen2.trim() !== "") {
      // Baris kedua dosen diberi emoji penyeimbang agar sejajar rapi
      msg += `   🤸  ${dosen2}\n`
    }
    if (!dosen1 && !dosen2) {
      msg += `   🏋️  -\n`
    }

    // Keterangan Kondisional Berdasarkan Panjang Karakter
    if (item.keterangan && item.keterangan.trim() !== "") {
      const ketText = item.keterangan.trim()
      const CHAR_LIMIT = 23 // Batas karakter pemisah antara pengumuman singkat vs teks panjang

      if (ketText.length <= CHAR_LIMIT && !ketText.includes("\n")) {
        // Jika pendek (misal: "UAS", "Libur"), tampilkan dengan label pengantar
        msg += `   📝 Keterangan: ${ketText}\n`
      } else {
        // Jika panjang (misal: link Zoom & instruksi), tampilkan bersih tanpa label pengantar
        const formattedKet = ketText
          .split("\n")
          .map((line) => `      │ ${line}`)
          .join("\n")

        msg += `${formattedKet}\n`
      }
    }

    // Jarak antar mata kuliah
    msg += `\n`
  })

  return msg.trim()
}

// Format Pesan Presensi Otomatis Sukses
function formatAttendanceSuccess(kelas) {
  let msg =
    `✅ *Presensi Otomatis Berhasil!*\n\n` +
    `📚 Mata Kuliah: *${kelas.nm_makul || kelas.matkul}*\n` +
    `⏰ Jam: ${kelas.jam || kelas.jam_mulai || "-"}\n` +
    `🏛️ Ruang: ${kelas.ruang || "-"}\n`

  if (kelas.keterangan && kelas.keterangan.trim() !== "") {
    msg += `📝 Keterangan: ${kelas.keterangan.trim()}\n`
  }

  return msg
}

// Format Pesan Presensi Otomatis Gagal
function formatAttendanceFail(kelas) {
  let msg =
    `❌ *Presensi Otomatis Gagal!*\n\n` +
    `📚 Mata Kuliah: *${kelas.nm_makul || kelas.matkul}*\n` +
    `⏰ Jam: ${kelas.jam || kelas.jam_mulai || "-"}\n` +
    `🏛️ Ruang: ${kelas.ruang || "-"}\n`

  if (kelas.keterangan && kelas.keterangan.trim() !== "") {
    msg += `📝 Keterangan: ${kelas.keterangan.trim()}\n`
  }

  msg += `⚠️ Status: Bot gagal melakukan check-in otomatis. Silakan lakukan absen manual via perintah *.absen*.`
  return msg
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

  return formatScheduleList(daftarJadwal)
}

module.exports = {
  extractKodeKhusus,
  formatScheduleList,
  formatAttendanceSuccess,
  formatAttendanceFail,
  executeManualAbsen,
  suspensionMap,
  sleep,
  getSchedule,
}
