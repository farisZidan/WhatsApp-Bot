// ==========================================
// WHITELIST SERVICE (CORE)
// File: data/whitelist.json
// Admin-only
// ==========================================

const fs = require("fs")
const path = require("path")

const DATA_DIR = path.join(__dirname, "../../../data")
const WHITELIST_FILE = path.join(DATA_DIR, "whitelist.json")

// Pastikan direktori data/ ada
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

// Load whitelist dari file
function loadWhitelist() {
  if (!fs.existsSync(WHITELIST_FILE)) {
    const initial = { members: [] }
    fs.writeFileSync(WHITELIST_FILE, JSON.stringify(initial, null, 2))
    return initial
  }
  try {
    return JSON.parse(fs.readFileSync(WHITELIST_FILE, "utf-8"))
  } catch (e) {
    console.error("[WHITELIST] Gagal baca file:", e.message)
    return { members: [] }
  }
}

// Save whitelist ke file
function saveWhitelist(data) {
  try {
    fs.writeFileSync(WHITELIST_FILE, JSON.stringify(data, null, 2))
    return true
  } catch (e) {
    console.error("[WHITELIST] Gagal simpan file:", e.message)
    return false
  }
}

// ==== CRUD ====

/**
 * Tambah anggota whitelist
 * @param {string} jid - JID pengguna
 * @param {string} displayName - Nama tampilan opsional
 */
function addMember(number, displayName) {
  const data = loadWhitelist()
  if (data.members.some((m) => m.number === number)) {
    return { success: false, message: "✅ Already exists." }
  }
  data.members.push({
    number,
    displayName: displayName || number,
    createdAt: Date.now(),
  })
  saveWhitelist(data)
  return { success: true, message: `✅ Added ${displayName || number}.` }
}

/**
 * Hapus anggota whitelist berdasarkan index (1-based)
 * @param {number} index - index dari daftar
 * @returns {object} { success, message }
 */
function removeByIndex(index) {
  const data = loadWhitelist()
  const idx = index - 1 // konversi ke 0-based
  if (idx < 0 || idx >= data.members.length) {
    return { success: false, message: "❌ Index invalid." }
  }
  const removed = data.members.splice(idx, 1)[0]
  saveWhitelist(data)
  return {
    success: true,
    message: `🗑️ Removed ${removed.displayName || removed.number}.`,
  }
}

/**
 * Dapatkan semua anggota whitelist dengan index
 * @returns {Array}
 */
function getMembers() {
  const data = loadWhitelist()
  return data.members.map((m, i) => ({
    ...m,
    key: m.jid,
    index: i + 1,
  }))
}

module.exports = {
  loadWhitelist,
  saveWhitelist,
  addMember,
  removeByIndex,
  getMembers,
}
