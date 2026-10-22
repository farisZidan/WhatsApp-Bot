// Contoh rancangan di dalam satu file atau dipecah per fungsi:

// 1. Kategori Kirim ke Kontak Personal
async function sendSafeMessage(sock, jid, content, maxAttempts = 12, intervalMs = 5000) {
    let attempt = 0;
    
    while (attempt < maxAttempts) {
        attempt++;
        try {
            // Coba kirim pesan lewat socket WhatsApp
            const result = await sock.sendMessage(jid, content);
            if (attempt > 1) {
                console.log(`[WA Safe Send] Pesan berhasil terkirim ke ${jid} setelah percobaan ke-${attempt}`);
            }
            return result; // Berhasil, keluar dari fungsi
        } catch (error) {
            console.warn(`[WA Safe Send] Socket belum siap/terputus (Percobaan ${attempt}/${maxAttempts}). Menunggu ${intervalMs / 1000} detik...`);
            
            // Tunggu sebelum mencoba ulang (default: jeda 5 detik per percobaan)
            await new Promise(resolve => setTimeout(resolve, intervalMs));
        }
    }
    
    console.error(`[WA Safe Send] Gagal total mengirim pesan ke ${jid} setelah ${maxAttempts} percobaan.`);
}

// 2. Kategori Kirim ke Grup (Rencana Kedepan)
async function sendGroupMessage(sock, groupJid, content) { console.log('Fungsi masih dalam pengembangan') }

// 3. Kategori Reply Pesan (Rencana Kedepan)
async function replyMessage(sock, jid, content, targetMessageKey) { console.log('Fungsi masih dalam pengembangan') }

module.exports = {
    sendSafeMessage,
    sendGroupMessage,
    replyMessage
};