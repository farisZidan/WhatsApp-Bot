// src/plugins/sima/simaScheduler.js
const scheduler = require('../../core/scheduler');
const db = require('../../core/database');
const api = require('./api');
const service = require('./service');

function initSimaTasks(sock) {
    // -------------------------------------------------------------
    // OTOMATISASI PRESENSI (Jam 08:00 - 15:00, tiap 15 menit, Jitter 2-10 mnt)
    // -------------------------------------------------------------
    scheduler.register('*/15 8-15 * * *', 'SIMA: Auto Presensi', async () => {
        const users = await db.getAllSimaUsers(); // Pastikan fungsi database ini tersedia
        const now = Date.now();

        for (const user of users) {
            const token = user.sima_token;
            const jid = user.jid;
            const kodeKhusus = user.kode_khusus || "G21A";

            if (!token) continue;

            try {
                const jadwalResult = await api.getJadwalHariIni(token, kodeKhusus);
                if (!jadwalResult || !jadwalResult.jadwal) continue;

                for (const kelas of jadwalResult.jadwal) {
                    const idJadwal = kelas.id_jadwal;
                    const idPresensi = kelas.id_presensi || idJadwal;
                    const suspensionKey = `${jid}_${idJadwal}`;

                    // Cek apakah jadwal ini sedang ditangguhkan (Cooldown 2 jam)
                    if (service.suspensionMap.has(suspensionKey) && service.suspensionMap.get(suspensionKey) > now) {
                        continue;
                    }

                    // Deteksi apakah sudah presensi (otomatis atau manual)
                    const statusHadir = kelas.st_presensi?.st_hadir;
                    const statusText = kelas.st_presensi?.st_presensi;
                    if (statusHadir === "1" || statusText === "On Time") {
                        // Tangguhkan pengecekan selama 2 jam ke depan
                        service.suspensionMap.set(suspensionKey, now + (2 * 60 * 60 * 1000));
                        continue;
                    }

                    // Eksekusi presensi otomatis
                    const res = await api.pressPresensi(token, idPresensi, kodeKhusus);

                    if (res.status === "200" || res.st === "1") {
                        // Berhasil! Set cooldown 2 jam
                        service.suspensionMap.set(suspensionKey, now + (2 * 60 * 60 * 1000));

                        // Kirim notifikasi pesan pribadi ke WhatsApp
                        const successMsg = 
                            `✅ *Presensi Otomatis Berhasil!*\n\n` +
                            `📚 Mata Kuliah: *${kelas.nm_makul}*\n` +
                            `⏰ Jam: ${kelas.jam}\n` +
                            `🏛️ Ruang: ${kelas.ruang}\n` +
                            `💬 Status: Berhasil *Check-in* oleh Bot.`;

                        await sock.sendMessage(jid, { text: successMsg });
                    }
                    // Jika gagal/belum dibuka, cron akan otomatis mencobanya kembali 15 menit kemudian (mengatasi dosen telat)
                }
            } catch (error) {
                console.error(`[SIMA CRON ERROR] JID ${jid}:`, error.message);
            }
        }
    }, { jitterMin: 2, jitterMax: 10 });
}

module.exports = { initSimaTasks };