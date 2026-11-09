// src/plugins/sima/simaScheduler.js
const scheduler = require("../../core/scheduler")
const db = require("../../core/database")
const api = require("./api")
const service = require("./service")
const messageHelper = require("../../utils/messageHelper")

function initSimaTasks(sock) {
  // -------------------------------------------------------------
  // 1. SCHEDULER ABSEN OTOMATIS (Berjalan tiap 15 menit, jam 8-15)
  // -------------------------------------------------------------
  scheduler.register(
    "*/15 8-15 * * *",
    "SIMA: Auto Presensi",
    async () => {
      const users = await db.getAllSimaUsers()
      const now = Date.now()

      for (const user of users) {
        const token = user.sima_token
        const username = user.sima_user
        const jid = user.jid

        if (!token || !username) continue

        const kodeKhusus = service.extractKodeKhusus(username)

        try {
          const jadwalResult = await api.getJadwalHariIni(token, kodeKhusus)
          const daftarJadwal = Array.isArray(jadwalResult)
            ? jadwalResult
            : jadwalResult?.result || jadwalResult?.jadwal || []

          if (!daftarJadwal || daftarJadwal.length === 0) {
            continue
          }

          for (const kelas of daftarJadwal) {
            const idJadwal = kelas.id_jadwal
            const idPresensi = kelas.id_presensi || idJadwal
            const suspensionKey = `${jid}_${idJadwal}`

            if (
              service.suspensionMap.has(suspensionKey) &&
              service.suspensionMap.get(suspensionKey) > now
            ) {
              continue
            }

            if (
              kelas.status_presensi !== "1" ||
              kelas.st_presensi === "On Time" ||
              kelas.status_presensi === "2"
            ) {
              continue
            }

            const res = await api.pressPresensi(
              token,
              idPresensi,
              idJadwal,
              kodeKhusus,
            )

            const isSuccess =
              res &&
              (res.status === "200" ||
                res.status === 200 ||
                res.st === "1" ||
                res.st === 1 ||
                res.success === true)

            if (isSuccess) {
              service.suspensionMap.set(suspensionKey, now + 2 * 60 * 60 * 1000)
              console.log(
                `[SIMA CRON] JID ${jid}: Presensi otomatis berhasil untuk ${kelas.nm_makul}.`,
              )

              const successMsg = service.formatAttendanceSuccess(kelas)
              await messageHelper.sendSafeMessage(sock, jid, {
                text: successMsg,
              })
            } else {
              console.error(
                `[SIMA CRON ERROR] JID ${jid}: Gagal presensi otomatis ${kelas.nm_makul}.`,
                res,
              )

              const failMsg = service.formatAttendanceFail(kelas)
              await messageHelper.sendSafeMessage(sock, jid, { text: failMsg })
            }
          }
        } catch (error) {
          console.error(`[SIMA CRON ERROR] JID ${jid}:`, error.message)
        }
      }
    },
    { jitterMin: 2, jitterMax: 10 },
  )

  // -------------------------------------------------------------
  // 2. SCHEDULER JADWAL HARIAN (Berjalan sekali pada jam 07:00 WIB)
  // -------------------------------------------------------------
  scheduler.register(
    "0 7 * * *",
    "SIMA: Daily Schedule Notifier",
    async () => {
      console.log(
        "[SIMA DAILY SCHEDULE] Memulai pemeriksaan jadwal harian pengguna...",
      )
      const users = await db.getAllSimaUsers()

      for (const user of users) {
        const token = user.sima_token
        const username = user.sima_user
        const jid = user.jid

        if (!token || !username) continue

        try {
          // Mengambil jadwal langsung melalui service terpusat
          const scheduleMsg = await service.getSchedule(username, token)

          // Jika tidak ada jadwal (null), lewati tanpa mengirim pesan apa pun
          if (!scheduleMsg) {
            continue
          }

          // Kirim notifikasi jadwal ke WhatsApp pengguna
          await messageHelper.sendSafeMessage(sock, jid, { text: scheduleMsg })
          console.log(
            `[SIMA DAILY SCHEDULE] Notifikasi jadwal harian terkirim ke JID ${jid}.`,
          )
        } catch (error) {
          console.error(
            `[SIMA DAILY SCHEDULE ERROR] JID ${jid}:`,
            error.message,
          )
        }
      }
    },
    { jitterMin: 1, jitterMax: 5 },
  )
}

module.exports = { initSimaTasks }
