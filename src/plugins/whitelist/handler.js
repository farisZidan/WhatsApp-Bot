// ==========================================
// WHITELIST HANDLER (INTERACTIVE HIJACK MODE)
// ==========================================

const whitelist = require("./service")

// Penyimpanan sesi interaktif sementara (In-Memory Session Map)
const activeSessions = new Map()

/**
 * Cek apakah pengirim adalah admin (Mendukung ADMIN maupun ADMIN_IDS dari .env)
 */
function isAdmin(ctx) {
  if (!ctx || !ctx.sender) return false
  const rawAdminEnv = process.env.ADMIN || process.env.ADMIN || ""
  const adminList = rawAdminEnv
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
  return adminList.includes(ctx.senderPhone)
}

/**
 * Cek apakah nomor ada di whitelist
 * @param {string} number - Nomor untuk dicek
 * @returns {boolean}
 */
function isMember(number) {
  const data = whitelist.loadWhitelist()
  return data.members.some((m) => m.number === number)
}

/**
 * Mengambil daftar anggota whitelist dan merangkainya menjadi teks UI yang rapi
 */
async function getWhitelistMenuText() {
  const members = whitelist.getMembers()
  let text = "🛡️ *MENU INTERAKTIF WHITELIST-ADMIN*\n\n"

  if (members.length === 0) {
    text += "📭 Daftar whitelist saat ini kosong.\n\n"
  } else {
    text += `📋 *DAFTAR WHITELIST (${members.length})*:\n`
    members.forEach((m) => {
      text += `> *[${m.index}]* ${m.displayName || m.number} — \`${m.number}\`\n`
    })
    text += "\n"
  }

  text += "💡 *Cara Penggunaan Langsung:*\n"
  text += "• Ketik `add <nomor> <alias>` (Contoh: `add 628123456789 Budi`)\n"
  text += "• Ketik `remove <index>` (Contoh: `remove 1`)\n"
  text += "• Ketik `exit` atau `batal` untuk keluar dari mode ini."

  return text
}

/**
 * Entry point utama saat user mengetik .whitelist-admin
 */
async function execute(ctx) {
  if (!ctx || !ctx.sender || ctx.isGroup || !isAdmin(ctx)) {
    console.log(
      `[WHITELIST] execute: Akses ditolak untuk ${ctx.sender} pada perintah .whitelist`,
    )
    return
  }

  // Aktifkan sesi hijack untuk user ini
  activeSessions.set(ctx.sender, { step: "interactive" })

  const menuText = await getWhitelistMenuText()
  return await ctx.reply(menuText)
}

/**
 * Pengecekan apakah user sedang dalam sesi interaktif whitelist
 */
function isHijacked(jid) {
  return activeSessions.has(jid)
}

/**
 * Penanganan pesan masuk ketika user terjebak dalam sesi interaktif whitelist
 */
async function handleHijack(ctx) {
  const text = ctx.text.trim()
  const lowerText = text.toLowerCase()

  // Keluar dari sesi
  if (["exit", "batal", "quit", "0"].includes(lowerText)) {
    activeSessions.delete(ctx.sender)
    return await ctx.reply("✅ Keluar dari mode interaktif Whitelist-Admin.")
  }

  const parts = text.trim().split(/ +/)
  const action = parts[0]?.toLowerCase()

  let phoneRaw = ""
  let nameStartIndex = 1

  for (let i = 1; i < parts.length; i++) {
    // Cek apakah token ini masih bagian dari nomor telepon (misal: "+62", "857-2753-5322", "0812")
    if (/^[\d\-+]+$/.test(parts[i])) {
      phoneRaw += parts[i]
      nameStartIndex = i + 1
    } else {
      break
    }
  }

  const phoneArg = phoneRaw.replace(/[\s\-+]+/g, "").trim()
  const displayName = parts.slice(nameStartIndex).join(" ").trim()

  if (action === "add") {
    const number = validateNumber(phoneArg)
    if (!number) {
      return await ctx.reply(
        "⚠️ Format nomor salah!\nContoh: `add 628123456789 Budi`",
      )
    }

    // 🎯 Perbaikan: Kirim nomor dan displayName (bernilai null jika kosong)
    const result = whitelist.addMember(number, displayName || null)
    await ctx.reply(result.message)
  } else if (action === "remove") {
    const index = parseInt(phoneArg, 10)
    if (isNaN(index)) {
      return await ctx.reply("⚠️ Format index salah!\nContoh: `remove 1`")
    }
    const result = whitelist.removeByIndex(index)
    await ctx.reply(result.message)
  } else {
    await ctx.reply(
      "⚠️ Perintah tidak dikenali dalam mode interaktif.\nKetik `add <nomor> <nama>`, `remove <index>`, atau `exit` untuk keluar.",
    )
  }

  const updatedMenu = await getWhitelistMenuText()
  return await ctx.reply(updatedMenu)
}

function validateNumber(input) {
  if (!input) return null
  if (input.includes("62")) {
    return input
  }
  const digits = input.replace(/\D/g, "")
  if (digits.length >= 10 && digits.length <= 15) {
    return `${digits}`
  }
  return null
}

module.exports = {
  execute,
  isAdmin,
  isMember,
  isHijacked,
  handleHijack,
}
