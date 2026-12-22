// src/plugins/elearning/format.js
// Formatting logic for E-Learning plugin - task lists, dates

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
  formatDate,
  formatTaskList,
}