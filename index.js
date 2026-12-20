require("dotenv").config({ path: "./data/.env" }) // Load variabel lingkungan dari .env
const {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestWaWebVersion
} = require("@whiskeysockets/baileys")
const qrcode = require("qrcode-terminal")
const pino = require("pino")
const { stringify } = require("./src/utils/stringifyHelper")
const normalizer = require("./src/core/normalizer")
const router = require("./src/core/router")
const scheduler = require("./src/core/scheduler")
const {
  initElearningTasks,
} = require("./src/plugins/elearning/elearningScheduler")
const { initSimaTasks } = require("./src/plugins/sima/simaScheduler")

// 1. Buat wadah socket aktif global (Socket Proxy)
let activeSock = null
const sockProxy = {
  get ws() {
    return activeSock
  },
  async sendMessage(jid, content, options) {
    if (!activeSock) throw new Error("Socket WhatsApp belum terhubung!")
    return activeSock.sendMessage(jid, content, options)
  },
  // Teruskan method/property lain jika dibutuhkan plugin
  ev: {
    on(event, listener) {
      if (activeSock) activeSock.ev.on(event, listener)
    },
  },
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./auth_info")
  const { version, isLatest } = await fetchLatestWaWebVersion();
  
  const sock = makeWASocket({
    auth: state,
    version,
    // logger: pino({ level: "trace" }),
  })

  // Perbarui referensi socket aktif setiap kali koneksi baru dibuat
  activeSock = sock

  sock.ev.on("creds.update", saveCreds)

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      console.log("\nScan QR Code di bawah ini menggunakan WhatsApp-mu:")
      qrcode.generate(qr, { small: true })
    }

    if (connection === "close") {
      const shouldReconnect = lastDisconnect.error?.output?.statusCode !== 401
      console.log(
        "Koneksi terputus! Reconnecting dalam 3 detik:",
        shouldReconnect,
      )

      // 2. Gunakan setTimeout agar tidak terjadi penumpukan stack rekursi
      if (shouldReconnect) {
        setTimeout(() => startBot(), 3000)
      }
    } else if (connection === "open") {
      console.log("✅ Bot berhasil terhubung ke WhatsApp!")
    }
  })

  // ============================================================
  // HANDLER 1: Raw node mentah (untuk membongkar protobuf)
  // ============================================================
  // sock.ev.on("messages.upsert", ({ messages, type }) => {
  //   if (type !== "notify") return

  //   const util = require("util")
  //   messages.forEach((msg) => {
  //     console.log("\n========== [FULL MSG OBJECT] ==========")
  //     console.log(
  //       util.inspect(msg, {
  //         depth: null,
  //         colors: false,
  //         maxArrayLength: null,
  //         maxStringLength: null,
  //       }),
  //     )
  //     console.log("======================================\n")
  //   })
  // })

  // ============================================================
  // HANDLER 2: Pesan hasil parsing (untuk diproses bot)
  // ============================================================
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return

    console.log(
      `\n[DEBUG] Menerima ${messages.length} pesan baru (type=${type}). Memproses...`,
    )

    messages.forEach((msg, i) => {
      const key = msg?.key || {}
      const types = Object.keys(msg?.message || {})
      console.log(
        `  [${i}] id=${key.id} from=${key.remoteJid} tipe=${types.join(", ") || "KOSONG"}`,
      )
    })

    for (const m of messages) {
      if (!m?.message) continue

      try {
        const result = await normalizer.buildContext(sock, m)
        if (!result) continue

        if (Array.isArray(result)) {
          for (const ctx of result) await router.handleMessage(ctx)
        } else {
          await router.handleMessage(result)
        }
      } catch (error) {
        console.error("Gagal memproses pesan:", error)
      }
    }
  })
}

// =========================================================================
// 3. INISIALISASI TASK & SCHEDULER HANYA SEKALI DI AWAL APLIKASI
// =========================================================================
// Menggunakan sockProxy memastikan cron/scheduler tidak mendaftarkan task duplikat
// dan selalu otomatis menggunakan socket terbaru saat reconnect.
initElearningTasks(sockProxy)
initSimaTasks(sockProxy)

scheduler.startAll() // Mulai semua task latar belakang

// Jalankan bot pertama kali
startBot()
