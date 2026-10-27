// src/plugins/sima/handler.js
const service = require('./service');
const messageHelper = require('../../utils/messageHelper');

async function handleListJadwal(ctx) {
    await ctx.reply("⏳ Sedang memuat jadwal dan presensi hari ini...");

    try {
        const token = ctx.userAuth?.sima_token;
        const username = ctx.userAuth?.sima_user || ctx.userAuth?.username || ctx.userAuth?.nim;
        
        if (!token) return await ctx.reply("❌ Token SIMA tidak ditemukan. Silakan login ulang via *.login*.");

        const text = await service.formatJadwalList(username, token);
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
        const username = ctx.userAuth?.sima_user || ctx.userAuth?.username || ctx.userAuth?.nim;
        
        if (!token) return await ctx.reply("❌ Token SIMA tidak ditemukan. Silakan login ulang via *.login*.");

        const resultText = await service.executeManualAbsen(username, token);
        await messageHelper.sendSafeMessage(ctx.sock, ctx.sender, { text: resultText });

    } catch (error) {
        if (error.message === 'TOKEN_INVALID') {
            await messageHelper.sendSafeMessage(ctx.sock, ctx.sender, { text: "❌ Sesi login SIMA kedaluwarsa. Silakan login ulang via *.login*." });
        } else {
            console.error("[SIMA MANUAL ABSEN ERROR]:", error);
            await messageHelper.sendSafeMessage(ctx.sock, ctx.sender, { text: "❌ Gagal menjalankan presensi manual." });
        }
    }
}

async function execute(ctx) {
    const subCommand = ctx.args[0]?.toLowerCase();

    if (!subCommand && ctx.text.trim().toLowerCase() === '.absen') {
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
            await handleListJadwal(ctx);
    }
}

module.exports = { execute };