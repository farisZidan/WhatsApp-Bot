// src/plugins/sima/simaScheduler.js
const scheduler = require('../../core/scheduler');
const db = require('../../core/database');
const api = require('./api');
const service = require('./service');
const { messageHelper } = require('../../utils/messageHelper');

function initSimaTasks(sock) {
    scheduler.register('*/15 8-15 * * *', 'SIMA: Auto Presensi', async () => {
        const users = await db.getAllSimaUsers();
        const now = Date.now();

        for (const user of users) {
            const token = user.sima_token;
            const username = user.sima_user;
            const jid = user.jid;

            if (!token || !username) continue;

            const kodeKhusus = service.extractKodeKhusus(username);

            try {
                const jadwalResult = await api.getJadwalHariIni(token, kodeKhusus);
                const daftarJadwal = Array.isArray(jadwalResult) ? jadwalResult : (jadwalResult?.result || jadwalResult?.jadwal || []);

                if (!daftarJadwal || daftarJadwal.length === 0) {
                    continue;
                }

                for (const kelas of daftarJadwal) {
                    const idJadwal = kelas.id_jadwal;
                    const idPresensi = kelas.id_presensi || idJadwal;
                    const suspensionKey = `${jid}_${idJadwal}`;

                    // Cek cooldown 2 jam
                    if (service.suspensionMap.has(suspensionKey) && service.suspensionMap.get(suspensionKey) > now) {
                        continue;
                    }

                    // Hanya proses jika presensi sudah dibuka dosen (status_presensi === "1") dan belum diabsen
                    if (kelas.status_presensi !== "1" || kelas.st_presensi === "On Time" || kelas.status_presensi === "2") {
                        continue;
                    }

                    // Eksekusi presensi otomatis
                    const res = await api.pressPresensi(token, idPresensi, idJadwal, kodeKhusus);

                    // 🎯 PERBAIKAN: Validasi sukses lebih fleksibel (mendukung string/number)
                    const isSuccess = res && (
                        res.status === "200" || res.status === 200 || 
                        res.st === "1" || res.st === 1 || 
                        res.success === true
                    );

                    if (isSuccess) {
                        // Set cooldown 2 jam
                        service.suspensionMap.set(suspensionKey, now + (2 * 60 * 60 * 1000));
                        console.log(`[SIMA CRON] JID ${jid}: Presensi otomatis berhasil untuk ${kelas.nm_makul}.`);

                        // Kirim notifikasi sukses ke WhatsApp
                        const successMsg = 
                            `✅ *Presensi Otomatis Berhasil!*\n\n` +
                            `📚 Mata Kuliah: *${kelas.nm_makul}*\n` +
                            `⏰ Jam: ${kelas.jam}\n` +
                            `🏛️ Ruang: ${kelas.ruang}\n` +
                            `💬 Status: Berhasil *Check-in* otomatis oleh Bot.`;

                        await messageHelper.sendSafeMessage(sock, jid, { text: successMsg });
                    } else {
                        console.error(`[SIMA CRON ERROR] JID ${jid}: Gagal presensi otomatis ${kelas.nm_makul}.`, res);

                        // 🎯 FITUR BARU: Kirim notifikasi gagal ke WhatsApp user
                        const failMsg = 
                            `❌ *Presensi Otomatis Gagal!*\n\n` +
                            `📚 Mata Kuliah: *${kelas.nm_makul}*\n` +
                            `⏰ Jam: ${kelas.jam}\n` +
                            `🏛️ Ruang: ${kelas.ruang}\n` +
                            `⚠️ Keterangan: Bot gagal melakukan check-in otomatis. Silakan lakukan absen manual via perintah *.absen*.`;

                        await messageHelper.sendSafeMessage(sock, jid, { text: failMsg });
                    }
                }
            } catch (error) {
                console.error(`[SIMA CRON ERROR] JID ${jid}:`, error.message);
            }
        }
    }, { jitterMin: 2, jitterMax: 10 });
}

module.exports = { initSimaTasks };
