// src/plugins/elearning/elearningScheduler.js
const scheduler = require('../../core/scheduler');
const db = require('../../core/database');
const service = require('./service');
const messageHelper = require('../../utils/messageHelper');

function initElearningTasks(sock) {
    // -------------------------------------------------------------
    // 1. PENGECEKAN TUGAS BARU (06:00 - 22:00 tiap 2 jam, Jitter 1-8 mnt)
    // -------------------------------------------------------------

    scheduler.register('0 6-22/1 * * *', 'Elearning: Cek Tugas Baru', async () => {
        console.log('[ELEARNING CRON] 🚀 Memulai pengecekan tugas baru untuk semua user...');
        try {
            const users = await db.getAllElearningUsers();
            if (!users || users.length === 0) {
                console.log('[ELEARNING CRON] ℹ️ Tidak ada user e-learning terdaftar.');
                return;
            }
            console.log(`[ELEARNING CRON] 👥 Total user ditemukan: ${users.length}`);

            for (const user of users) {
                try {
                    if (!user.jid || !user.el_moodle_token) {
                        console.log(`[ELEARNING CRON] ⚠️ User ${user.jid || 'UNKNOWN'} dilewati: JID atau token kosong.`);
                        continue;
                    }

                    console.log(`[ELEARNING CRON] 🔄 Sinkronisasi tugas untuk user: ${user.jid}`);
                    const newTasks = await service.syncUserTasks(user.jid, user.el_moodle_token);
                    
                    if (newTasks && newTasks.length > 0) {
                        console.log(`[ELEARNING CRON] ✨ Ditemukan ${newTasks.length} tugas baru untuk ${user.jid}`);
                        let alertMsg = `📢 *TUGAS BARU DITEMUKAN!*\n\n`;
                        newTasks.forEach(t => {
                            alertMsg += `📌 *${t.name}*\n└ 📚 ${t.course?.fullname || 'Mata Kuliah'}\n└ 📅 Deadline: ${service.formatDate(t.timesort)}\n\n`;
                        });
                        alertMsg += `_Gunakan \`.tugas cek\` untuk melihat seluruh daftar._`;

                        await messageHelper.sendSafeMessage(sock, user.jid, { text: alertMsg });
                    } else {
                        console.log(`[ELEARNING CRON] ✅ Sinkronisasi selesai untuk ${user.jid}, tidak ada tugas baru.`);
                    }
                } catch (userErr) {
                    console.error(`[ELEARNING CRON ERROR] Gagal memproses user ${user.jid}:`, userErr.message);

                    // 🎯 KIRIM PESAN KE USER JIKA TOKEN INVALID / KADALUARSA
                    if (userErr.message.includes('TOKEN_INVALID') || userErr.message.includes('401')) {
                        try {
                            await messageHelper.sendSafeMessage(sock, user.jid, {
                                text: `❌ *SESI E-LEARNING BERAKHIR*\n\nToken Moodle kamu sudah tidak valid atau kedaluwarsa. Silakan lakukan login ulang agar bot dapat kembali memantau tugasmu secara otomatis.`
                            });
                            console.log(`[ELEARNING CRON] 📨 Notifikasi token invalid berhasil dikirim ke ${user.jid}`);
                        } catch (msgErr) {
                            console.error(`[ELEARNING CRON ERROR] Gagal mengirim pesan peringatan token ke ${user.jid}:`, msgErr.message);
                        }
                    }
                }
            }
        } catch (err) {
            console.error('[ELEARNING CRON ERROR] Gagal mengambil daftar user e-learning:', err.message);
        }
    }, { jitterMin: 1, jitterMax: 8 });

    // -------------------------------------------------------------
    // 2. NOTIFIKASI RUTIN PAGI & SORE (06:00 & 18:00, Jitter 1-5 mnt)
    // -------------------------------------------------------------
    scheduler.register('0 6,18 * * *', 'Elearning: Notifikasi Rutin', async () => {
        console.log('[ELEARNING CRON] 🚀 Memulai Notifikasi Rutin Pagi/Sore...');
        try {
            const users = await db.getAllElearningUsers();
            if (!users || users.length === 0) return;

            for (const user of users) {
                try {
                    if (!user.jid || !user.el_moodle_token) continue;

                    await service.syncUserTasks(user.jid, user.el_moodle_token);
                    const pendingTasks = await db.getPendingAssignments(user.jid);

                    if (pendingTasks && pendingTasks.length > 0) {
                        const text = service.formatTaskList(pendingTasks, "🔔 *RINGKASAN TUGAS RUTIN*");
                        await messageHelper.sendSafeMessage(sock, user.jid, { text });
                        console.log(`[ELEARNING CRON] 📨 Ringkasan tugas dikirim ke ${user.jid}`);
                    }
                } catch (userErr) {
                    console.error(`[ELEARNING CRON ERROR] Gagal notifikasi rutin user ${user.jid}:`, userErr.message);
                    if (userErr.message.includes('TOKEN_INVALID') || userErr.message.includes('401')) {
                        await messageHelper.sendSafeMessage(sock, user.jid, {
                            text: `❌ *SESI E-LEARNING BERAKHIR*\n\nToken Moodle kamu sudah tidak valid atau kedaluwarsa. Silakan lakukan login ulang.`
                        }).catch(() => {});
                    }
                }
            }
        } catch (err) {
            console.error('[ELEARNING CRON ERROR] Gagal pada notifikasi rutin:', err.message);
        }
    }, { jitterMin: 1, jitterMax: 5 });

    // -------------------------------------------------------------
    // 3. MONITOR DEADLINE < 3 JAM (Tiap 15 Menit)
    // -------------------------------------------------------------
    scheduler.register('*/15 * * * *', 'Elearning: Monitor Urgent', async () => {
        try {
            const urgentTasks = await db.getAssignmentsNearDeadline();
            if (!urgentTasks || urgentTasks.length === 0) return;

            for (const task of urgentTasks) {
                try {
                    const raw = task.course_name || ""
                    const course =
                      raw.length <= 28
                        ? raw
                        : raw
                            .slice(0, 29)
                            .replace(/(?:^|\s+)\S*$/, "")
                            .trim()
                    const alertText = 
                        `🚨 *PERINGATAN DEADLINE (< 3 JAM)!*\n\n` +
                        `📌 *${task.title}*\n` +
                        `├ 📚 Matkul: ${course}\n` +
                        `└ ⏰ Deadline: ${service.formatDate(task.deadline)}\n\n` +
                        `Segera selesaikan tugas ini sebelum ditutup!`;

                    await messageHelper.sendSafeMessage(sock, task.jid, { text: alertText });
                    await db.mark3hNotified(task.id);
                } catch (taskErr) {
                    console.error(`[ELEARNING CRON ERROR] Gagal kirim urgent task ID ${task.id}:`, taskErr.message);
                }
            }
        } catch (err) {
            console.error('[ELEARNING CRON ERROR] Gagal pada monitor urgent:', err.message);
        }
    });
}

module.exports = { initElearningTasks };