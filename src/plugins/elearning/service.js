// src/plugins/elearning/service.js
const api = require("./api")
const db = require("../../core/database")

/**
 * Sinkronisasi tugas & kuis menggunakan Calendar Action Events API.
 * Aman dari penghapusan data otomatis yang keliru (false positive).
 */
async function syncUserTasks(jid, token) {
  try {
    const newTasks = []
    const currentTimestamp = Math.floor(Date.now() / 1000)

    // 1. Ambil daftar mata kuliah aktif user dari database
    const activeCourses = await db.getActiveUserCourses(jid)
    if (!activeCourses || activeCourses.length === 0) {
      console.log(`[TASK SYNC] User ${jid} tidak memiliki mata kuliah aktif.`)
      return []
    }

    const activeCourseNames = new Set(
      activeCourses.map((c) => c.course_name.trim().toLowerCase()),
    )

    const timesortfrom = currentTimestamp - 30 * 86400

    // 2. Tembak API Moodle untuk mendapatkan event kalender aktif
    const response = await api.getActionEvents(token, timesortfrom)
    const events = response.events

    if (!response || !Array.isArray(events)) {
      console.log(`[TASK SYNC] Tidak ada event tugas yang ditemukan dari API.`)
      return []
    }

    for (const event of events) {
      if (!["assign", "quiz"].includes(event.modulename)) continue

      const courseName = event.course?.fullname || ""

      // Filter matakuliah aktif
      if (!activeCourseNames.has(courseName.trim().toLowerCase())) {
        continue
      }

      const eventData = {
        id: event.id,
        course: { fullname: courseName },
        name: event.name,
        description: event.description || "",
        timesort:
          event.timesort || event.timestart || currentTimestamp + 14 * 86400,
      }

      // Masukkan atau perbarui data tugas ke database lokal
      const isNew = await db.upsertAssignment(jid, eventData)
      if (isNew) {
        newTasks.push(eventData)
      }
    }

    activeEventIds = new Set(events.map((e) => e.id))
    pendingTasks = await db.getPendingAssignments(jid)
    for (const task of pendingTasks) {
      if (!activeEventIds.has(task.event_id)) {
        console.log(
          `[TASK SYNC] Tugas "${task.title}" (${task.event_id}) sudah tidak ada di Moodle. Menandai selesai...`,
        )
        await db.markAssignmentCompleted(jid, task.event_id)
      }
    }

    return newTasks
  } catch (error) {
    console.error(`[TASK SYNC ERROR] JID ${jid}:`, error.message)
    return []
  }
}

function formatDate(unixTimestamp) {
  const date = new Date(unixTimestamp * 1000)
  return date.toLocaleString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  })
}

function formatTaskList(
  tasks,
  titleHeader = "📌 *DAFTAR TUGAS BARU / BELUM SELESAI*",
) {
  if (!tasks || tasks.length === 0) {
    return `✅ *Semua Tugas Selesai!*\nTidak ada penugasan tertunda saat ini.`
  }

  const now = Math.floor(Date.now() / 1000)
  let msg = `${titleHeader}\n\n`

  tasks.forEach((task, idx) => {
    const isOverdue = task.deadline < now
    const statusBadge = isOverdue
      ? "⚠️ *[TERLEWAT DEADLINE]*"
      : "⏳ *[MENDATANG]*"

    const title = String(task.title || "")
    .replace(/\s+is due$/i, "")
    .trim()

    const raw = task.course_name || ""
    const course =
      raw.length <= 28
        ? raw
        : raw
            .slice(0, 29)
            .replace(/(?:^|\s+)\S*$/, "")
            .trim()

    msg += `*${idx + 1}. ${title}*\n`
    msg += `├ 📚 ${course}\n`
    msg += `├ 📅 Deadline: ${formatDate(task.deadline)}\n`
    msg += `├ 🔴 Status: ${statusBadge}\n`
    msg += `└ 🆔 ID Tugas: \`${task.id}\`\n\n`
  })

  msg += `💡 _Ketik \`.tugas selesai <ID1> <ID2> ...\` jika tugas sudah dikerjakan._`
  return msg.trim()
}

module.exports = {
  SEMESTER_START_TIMESTAMP: Math.floor(
    new Date("2026-09-01T00:00:00").getTime() / 1000,
  ),
  syncUserTasks,
  formatDate,
  formatTaskList,
}
