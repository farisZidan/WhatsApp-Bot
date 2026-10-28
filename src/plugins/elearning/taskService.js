// src/plugins/elearning/taskService.js
const api = require('./api');
const db = require('../../core/database');

/**
 * Sinkronisasi tugas & kuis dalam 1 request tunggal menggunakan Calendar Action Events API,
 * difilter berdasarkan mata kuliah aktif user di database lokal.
 */
async function syncUserTasks(jid, token) {
    try {
        const newTasks = [];
        const currentTimestamp = Math.floor(Date.now() / 1000);
        
        // 1. Ambil daftar mata kuliah aktif user dari database
        const activeCourses = await db.getActiveUserCourses(jid);
        if (!activeCourses || activeCourses.length === 0) {
            console.log(`[TASK SYNC] User ${jid} tidak memiliki mata kuliah aktif.`);
            return [];
        }

        // Buat Set berisi nama mata kuliah aktif (normalisasi lowercase & trim agar akurat)
        const activeCourseNames = new Set(
            activeCourses.map(c => c.course_name.trim().toLowerCase())
        );
        
        // Ambil event mulai dari 30 hari yang lalu agar tugas yang belum lewat tetap terambil
        const timesortfrom = currentTimestamp - (30 * 86400);

        // 2. Tembak API Moodle 1 kali untuk mendapatkan semua event kalender
        const response = await api.getActionEvents(token, timesortfrom);
        
        if (!response || !Array.isArray(response.events)) {
            console.log(`[TASK SYNC] Tidak ada event tugas yang ditemukan dari API.`);
            return [];
        }

        for (const event of response.events) {
            // Filter modul: Hanya ambil assign (tugas) atau quiz (kuis)
            if (!['assign', 'quiz'].includes(event.modulename)) continue;

            const courseName = event.course?.fullname || '';

            // 3. 🎯 FILTER MATAKULIAH AKTIF: Lewati jika matkul dinonaktifkan oleh user
            if (!activeCourseNames.has(courseName.trim().toLowerCase())) {
                continue;
            }

            const eventId = event.id;
            const title = event.name;
            const description = event.description || '';
            const deadline = event.timesort || event.timestart || (currentTimestamp + (14 * 86400));

            const eventData = {
                id: eventId,
                course: { fullname: courseName },
                name: title,
                description: description,
                timesort: deadline
            };

            // 4. Masukkan ke database lokal (cek apakah tugas baru)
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