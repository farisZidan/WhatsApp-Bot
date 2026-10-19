// src/plugins/sima/simaScheduler.js
const scheduler = require('../../core/scheduler');
const db = require('../../core/database');
const api = require('./api');
const service = require('./service');

function initSimaTasks(sock) {
    scheduler.register('*/15 8-15 * * *', 'SIMA: Auto Presensi', async () => {
        const users = await db.getAllSimaUsers();
        const now = Date.now();

        for (const user of users) {
            const token = user.sima_token;
            const username = user.sima_user;
            const jid = user.jid;

            if (!token || !username) continue;

            // Gunakan string valid atau fungsi ekstrak kode khusus
            const kodeKhusus = service.extractKodeKhusus(username);

            try {
                const jadwalResult = await api.getJadwalHariIni(token, kodeKhusus);
                
                // 🎯 PERBAIKAN: Tangani respons baik berupa Array langsung maupun objek
                const daftarJadwal = Array.isArray(jadwalResult) ? jadwalResult : (jadwalResult?.result || jadwalResult?.jadwal || []);

                if (!daftarJadwal || daftarJadwal.length === 0) {
                    continue;
                }

                for (const kelas of daftarJadwal) {
                    const idJadwal = kelas.id_jadwal;
                    const idPresensi = kelas.id_presensi || idJadwal;
                    const suspensionKey = `${jid}_${idJadwal}`;

                    // Cek cooldown 1 jam (diubah dari 2 jam agar lebih fleksibel)
                    if (service.suspensionMap.has(suspensionKey) && service.suspensionMap.get(suspensionKey) > now) {
                        continue;
                    }

                    // Hanya proses jika presensi sudah dibuka dosen (status_presensi === "1") dan belum diabsen
                    if (kelas.status_presensi !== "1" || kelas.st_presensi === "On Time" || kelas.status_presensi === "2") {
                        continue;
                    }

                    // 🎯 PERBAIKAN: Sertakan idJadwal secara eksplisit saat menembak pressPresensi
                    const res = await api.pressPresensi(token, idPresensi, idJadwal, kodeKhusus);

                    if (res.status === "200" || res.st === "1") {
                        // Berhasil! Set cooldown 1 jam (1 * 60 * 60 * 1000)
                        service.suspensionMap.set(suspensionKey, now + (2 * 60 * 60 * 1000));
                        console.log(`[SIMA CRON] JID ${jid}: Presensi otomatis berhasil untuk ${kelas.nm_makul}.`);

                        // Kirim notifikasi PM ke WhatsApp
                        const successMsg = 
                            `✅ *Presensi Otomatis Berhasil!*\n\n` +
                            `📚 Mata Kuliah: *${kelas.nm_makul}*\n` +
                            `⏰ Jam: ${kelas.jam}\n` +
                            `🏛️ Ruang: ${kelas.ruang}\n` +
                            `💬 Status: Berhasil *Check-in* otomatis oleh Bot.`;

                        await sock.sendMessage(jid, { text: successMsg });
                    } else {
                        console.error(`[SIMA CRON ERROR] JID ${jid}: Gagal presensi otomatis ${kelas.nm_makul}.`);
                    }
                }
            } catch (error) {
                console.error(`[SIMA CRON ERROR] JID ${jid}:`, error.message);
            }
        }
    }, { jitterMin: 2, jitterMax: 10 });
}

module.exports = { initSimaTasks };