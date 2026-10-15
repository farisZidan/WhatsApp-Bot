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

            // Ekstrak otomatis kode khusus dari NIM (misal: G.211)
            const kodeKhusus = service.extractKodeKhusus(username);

            try {
                const jadwalResult = await api.getJadwalHariIni(token, kodeKhusus);
                if (!jadwalResult || !jadwalResult.jadwal) continue;

                for (const kelas of jadwalResult.jadwal) {
                    const idJadwal = kelas.id_jadwal;
                    const idPresensi = kelas.id_presensi || idJadwal;
                    const suspensionKey = `${jid}_${idJadwal}`;

                    // Cek cooldown 2 jam
                    if (service.suspensionMap.has(suspensionKey) && service.suspensionMap.get(suspensionKey) > now) {
                        continue;
                    }

                    // Hanya proses jika presensi sudah dibuka dosen (status_presensi === "1") dan belum diabsen
                    if (kelas.status_presensi !== "1" || kelas.st_presensi === "On Time") {
                        continue;
                    }

                    // Eksekusi presensi otomatis
                    const res = await api.pressPresensi(token, idPresensi, kodeKhusus);

                    if (res.status === "200" || res.st === "1") {
                        // Berhasil! Set cooldown 2 jam
                        service.suspensionMap.set(suspensionKey, now + (2 * 60 * 60 * 1000));

                        // Kirim notifikasi PM ke WhatsApp
                        const successMsg = 
                            `✅ *Presensi Otomatis Berhasil!*\n\n` +
                            `📚 Mata Kuliah: *${kelas.nm_makul}*\n` +
                            `⏰ Jam: ${kelas.jam}\n` +
                            `🏛️ Ruang: ${kelas.ruang}\n` +
                            `💬 Status: Berhasil *Check-in* otomatis oleh Bot.`;

                        await sock.sendMessage(jid, { text: successMsg });
                    }
                }
            } catch (error) {
                console.error(`[SIMA CRON ERROR] JID ${jid}:`, error.message);
            }
        }
    }, { jitterMin: 2, jitterMax: 10 });
}

module.exports = { initSimaTasks };