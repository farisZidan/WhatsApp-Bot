// src/plugins/elearning/taskService.js
const api = require('./api');
const db = require('../../core/database');

/**
 * Sinkronisasi tugas & kuis dalam 1 request tunggal menggunakan Calendar Action Events API
 */
async function syncUserTasks(jid, token) {
    try {
        const newTasks = [];
        const currentTimestamp = Math.floor(Date.now() / 1000);
        
        // Ambil event mulai dari 30 hari yang lalu agar tugas yang belum lewat tetap terambil
        const timesortfrom = currentTimestamp - (30 * 86400);

        // 🎯 1 KALI TEMBAK API UNTUK SEMUA MATKUL SEKALIGUS
        const response = await api.getActionEvents(token, timesortfrom);
        
        if (!response || !Array.isArray(response.events)) {
            console.log(`[TASK SYNC] Tidak ada event tugas yang ditemukan dari API.`);
            return [];
        }

        for (const event of response.events) {
            // Filter modul: Hanya ambil assign (tugas) atau quiz (kuis)
            if (!['assign', 'quiz'].includes(event.modulename)) continue;

            const eventId = event.id;
            const title = event.name;
            const courseName = event.course?.fullname || 'Mata Kuliah';
            const description = event.description || '';
            const deadline = event.timesort || event.timestart || (currentTimestamp + (14 * 86400));

            const eventData = {
                id: eventId,
                course: { fullname: courseName },
                name: title,
                description: description,
                timesort: deadline
            };

            // Masukkan ke database lokal (cek apakah tugas baru)
            const isNew = await db.upsertAssignment(jid, eventData);
            if (isNew) {
                newTasks.push(eventData);
            }
        }

        return newTasks;
    } catch (error) {
        console.error(`[TASK SYNC ERROR] JID ${jid}:`, error.message);
        return [];
    }
}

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

function formatTaskList(tasks, titleHeader = "📌 *DAFTAR TUGAS BARU / BELUM SELESAI*") {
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

    msg += `💡 _Ketik \`.tugas selesai <ID1> <ID2> ...\` jika tugas sudah dikerjakan._`;
    return msg.trim();
}

module.exports = {
    SEMESTER_START_TIMESTAMP: Math.floor(new Date('2026-09-01T00:00:00').getTime() / 1000),
    syncUserTasks,
    formatDate,
    formatTaskList
};