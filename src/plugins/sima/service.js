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

const DEFAULT_STYLE = {
  leftPad: 0, // spasi di kiri ikon
  gap: 2, // spasi antara ikon dan teks
  overflowIndent: 8, // spasi kiri baris lanjutan (null = otomatis: leftPad + 6 + gap)
  maxChars: 32, // batas karakter default per baris
  detailMaxChars: 30, // batas karakter ket_jadwal (⚒️)
  lecturerMaxChars: 28, // batas karakter dosen (🗣️ / 🤸)
  noteMaxChars: 32, // batas karakter keterangan (⚠️)
}

/**
 * Menghasilkan string spasi sebanyak `count` (aman jika nilai negatif/bukan angka).
 */
function spaces(count = 0) {
  const n = Number(count)
  if (!Number.isFinite(n) || n <= 0) return ""
  return "\u00A0".repeat(Math.floor(n))
}

/**
 * Membungkus teks menjadi array baris (`string[]`) berdasarkan `maxChars`.
 * Tidak menambahkan spasi indentasi agar pemanggil bisa mengatur sendiri per baris.
 */
function wrapText(text, maxChars = 32) {
  if (!text) return []

  const limit = Math.max(1, Math.floor(Number(maxChars) || 32))
  const paragraphs = String(text).split(/\x0d?\n/)
  const lines = []

  // ponytail: hanya pecah kata di spasi, '/' dan chunk panjang; cukup untuk layar HP tanpa hyphenation penuh
  const tokenize = (word) => {
    if (word.length <= limit) return [word]
    const parts = word.includes("/")
      ? word.split(/(?<=\/)/).filter(Boolean)
      : [word]
    const out = []
    for (const part of parts) {
      for (let i = 0; i < part.length; i += limit) {
        out.push(part.slice(i, i + limit))
      }
    }
    return out
  }

  for (const para of paragraphs) {
    const cleanPara = para.trim()
    if (!cleanPara) continue

    const rawWords = cleanPara.split(/\s+/)
    let current = ""

    const pushToken = (token) => {
      const next = current ? `${current} ${token}` : token
      if (next.length <= limit) {
        current = next
      } else {
        if (current) lines.push(current)
        current = token
      }
    }

    for (const word of rawWords) {
      const next = current ? `${current} ${word}` : word
      if (next.length <= limit) {
        current = next
      } else if (word.includes("/") || word.length > limit) {
        const subTokens = word.includes("/")
          ? word
              .split(/(?<=\/)/)
              .filter(Boolean)
              .flatMap(tokenize)
          : tokenize(word)
        for (let i = 0; i < subTokens.length; i++) {
          const tok = subTokens[i]
          if (i === 0) {
            pushToken(tok)
          } else if (
            current.endsWith("/") &&
            current.length + tok.length <= limit
          ) {
            current += tok
          } else {
            if (current) lines.push(current)
            current = tok
          }
        }
      } else {
        if (current) lines.push(current)
        current = word
      }
    }

    if (current) lines.push(current)
  }

  return lines
}

/**
 * Memformat baris ber-ikon dengan jumlah spasi yang diatur lewat angka:
 * - `leftPad`: jumlah spasi di kiri ikon pada baris pertama
 * - `gap`: jumlah spasi antara ikon dan teks baris pertama
 * - `overflowIndent`: jumlah spasi di kiri pada baris lanjutan (`null` = auto `leftPad + 6 + gap`)
 */
function formatIconLine(
  icon,
  text,
  {
    leftPad = DEFAULT_STYLE.leftPad,
    gap = DEFAULT_STYLE.gap,
    overflowIndent = DEFAULT_STYLE.overflowIndent,
    maxChars = DEFAULT_STYLE.maxChars,
  } = {},
) {
  const wrapped = wrapText(text, maxChars)
  if (!wrapped.length) return ""

  const resolvedIndent =
    overflowIndent == null ? Number(leftPad) + 6 + Number(gap) : overflowIndent
  const leftSpace = spaces(leftPad)
  const iconGap = spaces(gap)
  const nextLineSpace = spaces(resolvedIndent)

  return wrapped
    .map((line, idx) =>
      idx === 0
        ? `${leftSpace}${icon}${iconGap}${line}`
        : `${nextLineSpace}${line}`,
    )
    .join("\n")
}

function formatScheduleList(schedules, styleOverrides = {}) {
  if (!Array.isArray(schedules) || schedules.length === 0) {
    return "🏛️ *JADWAL & PRESENSI HARI INI*\n\n✅ Tidak ada jadwal kuliah hari ini. Selamat beristirahat!"
  }

  const STYLE = { ...DEFAULT_STYLE, ...styleOverrides }

  const blocks = schedules.map((item, idx) => {
    const matkul = (item.nm_makul || item.matkul || "-").trim()
    const kelas = (item.kelas || "").trim()

    const rawJam = (item.jam || item.jam_mulai || "").trim()
    const jamStr = rawJam ? rawJam.slice(0, 5) : "-"

    let statusBadge = "⏳ Belum Presensi"
    if (item.st_presensi === "On Time") {
      statusBadge = "✅ On Time"
    } else if (item.st_presensi && String(item.st_presensi).trim() !== "") {
      statusBadge = String(item.st_presensi).trim()
    }

    const metaParts = [
      `${jamStr} WIB`,
      item.ruang && String(item.ruang).trim(),
      kelas,
    ].filter(Boolean)
    const metaLine = metaParts.join(" - ")

    const dosen1 = (item.nm_dosen1 || item.dosen || "").trim()
    const dosen2 = (item.nm_dosen2 || "").trim()
    const keterangan = item.keterangan ? String(item.keterangan).trim() : ""

    const lines = [
      `*${idx + 1}. ${matkul}*`,
      formatIconLine("📌", `Status: ${statusBadge}`, STYLE),
      formatIconLine("🏷️", metaLine, STYLE),
    ]

    if (item.ket_jadwal && String(item.ket_jadwal).trim() !== "") {
      lines.push(
        formatIconLine("⚒️", String(item.ket_jadwal).trim(), {
          ...STYLE,
          maxChars: STYLE.detailMaxChars,
          overflowIndent: STYLE.detailOverflowIndent ?? STYLE.overflowIndent,
        }),
      )
    }

    if (dosen1) {
      lines.push(
        formatIconLine("🗣️", dosen1, {
          ...STYLE,
          maxChars: STYLE.lecturerMaxChars,
          overflowIndent: STYLE.lecturerOverflowIndent ?? STYLE.overflowIndent,
        }),
      )
    }

    if (dosen2) {
      lines.push(
        formatIconLine("🤸", dosen2, {
          ...STYLE,
          maxChars: STYLE.lecturerMaxChars,
          overflowIndent: STYLE.lecturerOverflowIndent ?? STYLE.overflowIndent,
        }),
      )
    }

    if (!dosen1 && !dosen2) {
      lines.push(
        `${spaces(STYLE.leftPad)}Siapa yang ngajar woilah${spaces(STYLE.gap)}-`,
      )
    }

    if (keterangan) {
      if (keterangan.length > 35 || keterangan.includes("\n")) {
        lines.push(`\n ${keterangan}`)
      } else {
        lines.push(
          formatIconLine("⚠️", keterangan, {
            ...STYLE,
            maxChars: STYLE.noteMaxChars,
            overflowIndent: STYLE.noteOverflowIndent ?? STYLE.overflowIndent,
          }),
        )
      }
    }

    return lines.filter(Boolean).join("\n")
  })

  return `🏛️ *JADWAL & PRESENSI HARI INI*\n\n${blocks.join("\n\n")}`
}

// Format Pesan Presensi Otomatis Sukses
function formatAttendanceSuccess(kelas) {
  const STYLE = DEFAULT_STYLE
  
  let msg =
    `✅ *Presensi Otomatis Berhasil!*\n\n` +
    `📚 Mata Kuliah: *${kelas.nm_makul || kelas.matkul}*\n` +
    `⏰ Jam: ${kelas.jam || kelas.jam_mulai || "-"}\n` +
    `🏛️ Ruang: ${kelas.ruang || "-"}\n`

  const keterangan = kelas.keterangan ? String(kelas.keterangan).trim() : ""
  if (keterangan && keterangan.trim() !== "") {
    if (keterangan.length > 35 || keterangan.includes("\n")) {
      msg += `\n ${keterangan}`
    } else {
      msg += formatIconLine("⚠️", keterangan, {
        ...STYLE,
        maxChars: STYLE.noteMaxChars,
        overflowIndent: STYLE.noteOverflowIndent ?? STYLE.overflowIndent,
      })
    }
  }

  return msg
}

// Format Pesan Presensi Otomatis Gagal
function formatAttendanceFail(kelas) {
  const STYLE = DEFAULT_STYLE
  
  let msg =
    `❌ *Presensi Otomatis Gagal!*\n\n` +
    `📚 Mata Kuliah: *${kelas.nm_makul || kelas.matkul}*\n` +
    `⏰ Jam: ${kelas.jam || kelas.jam_mulai || "-"}\n` +
    `🏛️ Ruang: ${kelas.ruang || "-"}\n`

  const keterangan = kelas.keterangan ? String(kelas.keterangan).trim() : ""
  if (keterangan && keterangan.trim() !== "") {
    if (keterangan.length > 35 || keterangan.includes("\n")) {
      msg += `\n ${keterangan}`
    } else {
      msg += formatIconLine("⚠️", keterangan, {
        ...STYLE,
        maxChars: STYLE.noteMaxChars,
        overflowIndent: STYLE.noteOverflowIndent ?? STYLE.overflowIndent,
      })
    }
  }

  msg += `❗ Status: Bot gagal melakukan check-in otomatis. Silakan lakukan absen manual via perintah *.absen*.`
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
  DEFAULT_STYLE,
  wrapText,
  formatIconLine,
  extractKodeKhusus,
  formatScheduleList,
  formatAttendanceSuccess,
  formatAttendanceFail,
  executeManualAbsen,
  suspensionMap,
  sleep,
  getSchedule,
}
