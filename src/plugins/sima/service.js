// src/plugins/sima/service.js
const api = require('./api');

// Memori lokal untuk cooldown / penangguhan per jadwal (2 jam)
const suspensionMap = new Map();

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function formatJadwalList(token, kodeKhusus) {
    const jadwalResult = await api.getJadwalHariIni(token, kodeKhusus || "G21A");
    if (!jadwalResult || !jadwalResult.jadwal || jadwalResult.jadwal.length === 0) {
        return `📭 Tidak ada jadwal atau data presensi yang ditemukan untuk hari ini.`;
    }

    let msg = `🏛️ *JADWAL & PRESENSI HARI INI*\n`;
    msg += `👤 ${jadwalResult.mahasiswa?.nama_mahasiswa || '-'} (${jadwalResult.mahasiswa?.nim || '-'})\n\n`;

    jadwalResult.jadwal.forEach((item, idx) => {
        const statusPresensi = item.st_presensi?.st_presensi || "Belum Presensi";
        const badge = statusPresensi === "On Time" ? "✅" : "⏳";
        
        msg += `${idx + 1}. *${item.nm_makul}* (${item.kelas})\n`;
        msg += `   ├ ⏰ Jam: ${item.jam} | Ruang: ${item.ruang}\n`;
        msg += `   ├ 👨‍🏫 Dosen: ${item.nm_dosen1}\n`;
        msg += `   └ 🔴 Status: ${badge} ${statusPresensi}\n\n`;
    });

    return msg.trim();
}

async function executeManualAbsen(token, kodeKhusus) {
    const jadwalResult = await api.getJadwalHariIni(token, kodeKhusus || "G21A");
    if (!jadwalResult || !jadwalResult.jadwal || jadwalResult.jadwal.length === 0) {
        return `📭 Tidak ada jadwal presensi untuk hari ini.`;
    }

    let successCount = 0;
    let failCount = 0;
    let report = `📋 *LAPORAN PRESENSI MANUAL*\n\n`;

    for (const kelas of jadwalResult.jadwal) {
        const idPresensi = kelas.id_presensi || kelas.id_jadwal;
        const namaMk = kelas.nm_makul;
        const statusHadir = kelas.st_presensi?.st_hadir;

        if (statusHadir === "1" || kelas.st_presensi?.st_presensi === "On Time") {
            report += `⚠️ *${namaMk}*: Sudah presensi sebelumnya.\n`;
            continue;
        }

        // Jeda 3 detik antar request agar aman dari anti-bot
        await sleep(3000);

        try {
            const res = await api.pressPresensi(token, idPresensi, kodeKhusus || "G21A");
            if (res.status === "200" || res.st === "1") {
                successCount++;
                report += `✅ *${namaMk}*: Berhasil Check-in!\n`;
            } else {
                failCount++;
                report += `❌ *${namaMk}*: Belum dibuka dosen\n`;
            }
        } catch (err) {
            failCount++;
            report += `❌ *${namaMk}*: Gagal (${err.message})\n`;
        }
    }

    report += `\n✨ Selesai! Berhasil: ${successCount}, Gagal/Belum: ${failCount}`;
    return report;
}

module.exports = { formatJadwalList, executeManualAbsen, suspensionMap, sleep };