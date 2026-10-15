// src/plugins/sima/service.js
const api = require('./api');

const suspensionMap = new Map();

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function extractKodeKhusus(username) {
    if(!username) return "G.211";
    return username.substring(0, 5);
}

async function formatJadwalList(username, token) {
    const kodeKhusus = extractKodeKhusus(username);
    const result = await api.getJadwalHariIni(token, kodeKhusus);

    // 🎯 PERBAIKAN: Cek apakah result berupa Array langsung atau objek dengan properti .jadwal
    const daftarJadwal = Array.isArray(result) ? result : (result?.jadwal || []);

    if (!daftarJadwal || daftarJadwal.length === 0) {
        return `📭 Tidak ada jadwal atau data presensi yang ditemukan untuk hari ini.`;
    }

    let msg = `🏛️ *JADWAL & PRESENSI HARI INI*\n\n`;

    daftarJadwal.forEach((item, idx) => {
        const statusText = item.st_presensi || "Belum Presensi";
        
        // Badge visual berdasarkan status presensi
        let badge = "⏳";
        if (statusText === "On Time" || item.status_presensi === "2") {
            badge = "✅";
        } else if (item.status_presensi === "1") {
            badge = "🟢"; // Siap diabsen
        }

        msg += `${idx + 1}. *${item.nm_makul}* (${item.kelas})\n`;
        msg += `   ├ ⏰ Jam: ${item.jam} | Ruang: ${item.ruang}\n`;
        msg += `   ├ 👨‍🏫 Dosen: ${item.nm_dosen1}\n`;
        msg += `   └ 🔴 Status: ${badge} ${statusText}\n\n`;
    });

    return msg.trim();
}

async function executeManualAbsen(username, token) {
    const kodeKhusus = extractKodeKhusus(username);
    const result = await api.getJadwalHariIni(token, kodeKhusus);
    
    const daftarJadwal = Array.isArray(result) ? result : (result?.jadwal || []);

    if (!daftarJadwal || daftarJadwal.length === 0) {
        return `📭 Tidak ada jadwal presensi untuk hari ini.`;
    }

    let successCount = 0;
    let failCount = 0;
    let skippedCount = 0;
    let report = `📋 *LAPORAN PRESENSI MANUAL*\n\n`;

    for (const kelas of daftarJadwal) {
        const idPresensi = kelas.id_presensi;
        const idJadwal = kelas.id_jadwal;
        const namaMk = kelas.nm_makul;
        
        // Hanya proses jika status_presensi === "1" (Tersedia/Sudah dibuka)
        if (kelas.status_presensi !== "1") {
            skippedCount++;
            let statusInfo = "Belum dibuka dosen (Kode 0)";
            if (kelas.status_presensi === "2") {
                statusInfo = "Sudah diabsen sebelumnya (Kode 2)";
            }
            report += `⚠️ *${namaMk}*: ${statusInfo}\n`;
            continue;
        }

        // Jeda 3 detik antar request
        await sleep(3000);

        try {
            // Oper idPresensi dan idJadwal secara eksplisit
            const res = await api.pressPresensi(token, idPresensi, idJadwal, kodeKhusus);
            
            if (res.status === "200" || res.st === "1") {
                successCount++;
                report += `✅ *${namaMk}*: Berhasil Check-in!\n`;
            } else {
                failCount++;
                report += `❌ *${namaMk}*: Gagal diproses\n`;
            }
        } catch (err) {
            failCount++;
            report += `❌ *${namaMk}*: Gagal (${err.message})\n`;
        }
    }

    report += `\n✨ Selesai!\n├ Berhasil Check-in: ${successCount}\n├ Gagal: ${failCount}\n└ Dilewati: ${skippedCount}`;
    return report;
}

module.exports = { extractKodeKhusus, formatJadwalList, executeManualAbsen, suspensionMap, sleep };