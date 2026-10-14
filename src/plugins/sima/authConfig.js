// src/plugins/sima/authConfig.js
const api = require('./api');
const db = require('../../core/database');

module.exports = {
    id: 'sima',
    name: '🏛️ SIMA (Absensi & Jadwal)',
    
    checkAuth: (userDb) => !!userDb?.sima_token,
    deleteAuth: async (jid) => await db.deleteAuth(jid, 'sima'),

    prompts: [
        { key: 'username', text: '🏛️ *LOGIN SIMA*\n\nTuliskan NIM kamu dengan format: _G.211.xx.xxx_' },
        { key: 'password', text: '🔑 Mantap. Sekarang kirimkan *Password SIMA* kamu:' }
    ],
    
    executeLogin: async (credentials) => {
        const startTime = Date.now();
        try {
            const result = await api.loginSia(credentials.username, credentials.password);
            const duration = Date.now() - startTime;
            console.log(`[DEBUG LOGIN SIMA] ✅ Sukses (${duration}ms)`);
            return result;
        } catch (error) {
            const duration = Date.now() - startTime;
            console.error(`[DEBUG LOGIN SIMA] ❌ Gagal (${duration}ms):`, error.message);
            return null;
        }
    },

    onSuccess: async (jid, credentials, result, ctx) => {
        if (result && result.result?.token) {
            const token = result.result.token;
            // Simpan token ke database lokal (Pastikan method DB sudah disesuaikan)
            await db.saveSimaAuth(jid, credentials.username, credentials.password, token);
            await ctx.reply(`✅ *Login SIMA Berhasil!*\nHalo *${result.result.nama}*\n\n⚠️ _Segera hapus pesan passwordmu di atas._`);
            return true;
        }
        await ctx.reply(`❌ *Gagal Login SIMA:*\nUsername/Password salah atau server SIMA sedang gangguan.`);
        return false;
    }
};