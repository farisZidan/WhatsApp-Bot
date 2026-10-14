// src/plugins/sima/handler.js
const service = require('./service');

async function handleListJadwal(ctx) {
    await ctx.reply("⏳ Sedang memuat jadwal dan presensi hari ini...");

    try {
        const token = ctx.userAuth?.sima_token;
        if (!token) return await ctx.reply("❌ Token SIMA tidak ditemukan. Silakan login ulang via *.login*.");

        const kodeKhusus = ctx.userAuth?.kode_khusus || "G21A";
        const text = await service.formatJadwalList(token, kodeKhusus);
        await ctx.reply(text);

    } catch (error) {
        if (error.message === 'TOKEN_INVALID') {
            await ctx.reply("❌ Sesi login SIMA kedaluwarsa. Silakan login ulang via *.login*.");
        } else {
            console.error("[SIMA LIST ERROR]:", error);
            await ctx.reply("❌ Terjadi kesalahan saat mengambil data jadwal SIMA.");
        }
    }
}

async function handleManualAbsen(ctx) {
    await ctx.reply("⏳ Memproses presensi manual untuk semua kelas hari ini...");

    try {
        const token = ctx.userAuth?.sima_token;
        if (!token) return await ctx.reply("❌ Token SIMA tidak ditemukan. Silakan login ulang via *.login*.");

        const kodeKhusus = ctx.userAuth?.kode_khusus || "G21A";
        const resultText = await service.executeManualAbsen(token, kodeKhusus);
        await ctx.reply(resultText);

    } catch (error) {
        if (error.message === 'TOKEN_INVALID') {
            await ctx.reply("❌ Sesi login SIMA kedaluwarsa. Silakan login ulang via *.login*.");
        } else {
            console.error("[SIMA MANUAL ABSEN ERROR]:", error);
            await ctx.reply("❌ Gagal menjalankan presensi manual.");
        }
    }
}

async function execute(ctx) {
    const subCommand = ctx.args[0]?.toLowerCase();

    if (!subCommand && ctx.text == '.absen') {
        return await handleManualAbsen(ctx);
    }

    switch (subCommand) {
        case 'list':
        case 'jadwal':
            await handleListJadwal(ctx);
            break;
            
        case 'manual':
        case 'absen':
            await handleManualAbsen(ctx);
            break;
            
        default:
            await ctx.reply(
                `🏛️ *MENU SIMA (ABSENSI & JADWAL)*\n\n` +
                `Gunakan perintah berikut:\n` +
                `> \`.absen jadwal\` - Melihat jadwal & status presensi hari ini\n` +
                `> \`.absen manual\` - Melakukan presensi manual serentak hari ini`
            );
    }
}

module.exports = { execute };