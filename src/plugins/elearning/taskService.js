// src/plugins/elearning/taskService.js
const api = require('./api');
const db = require('../../core/database');

const SEMESTER_START_TIMESTAMP = Math.floor(new Date('2026-02-01T00:00:00').getTime() / 1000);

/**
 * Sinkronisasi tugas Moodle user ke Database lokal dengan metode rekonsiliasi pembanding
 */
async function syncUserTasks(jid, token) {
    try {
        const result = await api.getActionEvents(token, SEMESTER_START_TIMESTAMP);
        const events = result?.events || [];
        const newTasks = [];
        
        // Buat Set berisi ID event aktif dari Moodle untuk pencarian cepat (O(1))
        const moodleEventIds = new Set(events.map(e => e.id));

        // 1. Masukkan atau perbarui tugas aktif yang dikirim Moodle
        for (const event of events) {
            if (event.course?.hidden) continue;

            const isNew = await db.upsertAssignment(jid, event);
            if (isNew) {
                newTasks.push(event);
            }
        }

        // 2. REKONSILIASI: Cek tugas pending di DB lokal
        const pendingTasks = await db.getPendingAssignments(jid);
        for (const task of pendingTasks) {
            // Jika tugas di DB lokal TIDAK ADA lagi di respons Moodle, berarti sudah selesai/hilang
            if (!moodleEventIds.has(task.event_id)) {
                console.log(`[TASK SYNC] Tugas "${task.title}" (${task.event_id}) sudah tidak ada di Moodle. Menandai selesai...`);
                await db.markAssignmentCompleted(jid, task.event_id);
            }
        }

        return newTasks;
    } catch (error) {
        console.error(`[TASK SYNC ERROR] JID ${jid}:`, error.message);
        return [];
    }
}

/**
 * Format timestamp ke format string Indonesia
 */
function formatDate(unixTimestamp) {
    const date = new Date(unixTimestamp * 1000);
    return date.toLocaleString('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta'
    });
}

/**
 * Menyusun daftar tugas menjadi pesan siap kirim
 */
function formatTaskList(tasks, titleHeader = "📌 *DAFTAR TUGAS BELUM SELESAI*") {
    if (!tasks || tasks.length === 0) {
        return `✅ *Semua Tugas Selesai!*\nTidak ada penugasan tertunda saat ini.`;
    }

    const now = Math.floor(Date.now() / 1000);
    let msg = `${titleHeader}\n\n`;

    tasks.forEach((task, idx) => {
        const isOverdue = task.deadline < now;
        const statusBadge = isOverdue ? "⚠️ *[TERLEWAT DEADLINE]*" : "⏳ *[MENDATANG]*";
        
        msg += `*${idx + 1}. ${task.title}*\n`;
        msg += `├ 📚 Matkul: ${task.course_name}\n`;
        msg += `├ 📅 Deadline: ${formatDate(task.deadline)}\n`;
        msg += `├ 🔴 Status: ${statusBadge}\n`;
        msg += `└ 🆔 ID Tugas: \`${task.id}\`\n\n`;
    });

    msg += `💡 _Ketik \`.tugas selesai <ID>\` jika tugas sudah kamu kerjakan._`;
    return msg.trim();
}

module.exports = {
    SEMESTER_START_TIMESTAMP,
    syncUserTasks,
    formatDate,
    formatTaskList
};