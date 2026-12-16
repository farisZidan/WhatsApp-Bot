// src/plugins/elearning/handler.js
const api = require("./api")
const db = require("../../core/database")
const service = require("./service")

async function handleListCourses(ctx) {
  try {
    const token = ctx.userAuth?.el_moodle_token
    if (!token)
      return await messageHelper.sendMessage(ctx.sock, ctx.chat, {
        text: "❌ Token tidak ditemukan. Silakan login menggunakan perintah: `*.elearning token <TOKEN_KAMU>*`.",
      })

    const siteInfo = await api.getSiteInfo(token)
    const remoteCourses = await api.getCourses(token, siteInfo.userid)

    if (!Array.isArray(remoteCourses) || remoteCourses.length === 0) {
      return await ctx.send("📚 *${siteInfo.fullname}*, kamu belum terdaftar di mata kuliah apapun.", {reply: true})
    }

    // Auto-save/update daftar matkul ke DB lokal
    for (const c of remoteCourses) {
      await db.saveUserCourse(ctx.sender, c.id, c.fullname, 1)
    }

    const userCourses = await db.getUserCourses(ctx.sender)

    let replyMsg = `📚 *DAFTAR MATA KULIAH AKTIFF*\n👤 ${siteInfo.fullname}\n\n`
    userCourses.forEach((c) => {
      const statusIcon = c.is_active === 1 ? "✅ [AKTIF]" : "❌ [NONAKTIF]"
      replyMsg += `*ID: ${c.course_id}* - ${statusIcon}\n└ 📖 *${c.course_name}*\n\n`
    })

    replyMsg += `💡 *Cara Pengaturan Batch (Banyak Sekaligus):*\n`
    replyMsg += `> Aktifkan/Nonaktifkan: \`.elearning toggle 32930 32931 32932\`\n`
    replyMsg += `> Login Token: \`.elearning token <token_moodle>\``

    await ctx.send(replyMsg.trim(), { reply: true })

  } catch (error) {
    if (error.message === "TOKEN_INVALID" || error.message === "HTTP_403") {
      await ctx.send(
        "❌ Sesi/Token Moodle kedaluwarsa atau tidak valid. Perbarui token via `*.elearning token <token>*`.",
        { reply: true },
      )

    } else {
      console.error("[LIST COURSES ERROR]:", error)
      await ctx.send(
        "❌ Terjadi kesalahan saat menghubungi server E-Learning.",
        { reply: true },
      )
    }
  }
}

// 🎯 FUNGSI TOGGLE BATCH (Mendukung banyak ID sekaligus)
async function handleToggleCourses(ctx) {
  const courseIds = ctx.args.slice(1) // Ambil semua argumen setelah 'toggle'
  if (courseIds.length === 0) {
    return await ctx.send(
      "⚠️ Format salah! Sertakan minimal satu ID Matkul.\nContoh: `.elearning toggle 32930 32931 32932`",
      { reply: true },
    )
  }

  let successCount = 0
  let notFoundCount = 0

  for (const courseId of courseIds) {
    const newStatus = await db.toggleUserCourseStatus(ctx.sender, courseId)
    if (newStatus !== null) {
      successCount++
    } else {
      notFoundCount++
    }
  }

  // 🎯 Perbaikan ternary operator di bawah ini
  let replyText = `⚙️ *Berhasil memperbarui ${successCount} mata kuliah.*`
  if (notFoundCount > 0) {
    replyText += `\n⚠️ ${notFoundCount} ID matkul tidak ditemukan di database.`
  }

  await ctx.send(replyText, {reply: true})
}

// 🎯 FUNGSI LOGIN INSTAN VIA TOKEN
async function handleLoginWithToken(ctx) {
  const token = ctx.args[1]
  if (!token) {
    return await ctx.send(
      "⚠️ Format salah! Sertakan token Moodle kamu.\nContoh: '.elearning token 3ca625efae...'",
      { reply: true },
    )
  }

  await ctx.send("⏳ Memvalidasi token ke server E-Learning...", {
    reply: true,
  })

  try {
    const siteInfo = await api.getSiteInfo(token)
    if (!siteInfo || !siteInfo.userid) {
      return await ctx.send("❌ Token tidak valid atau kedaluwarsa.", {
        reply: true,
      })
    }

    // Simpan token ke database menggunakan fungsi saveElearningAuth yang sudah ada
    await db.saveElearningAuth(
      ctx.sender,
      siteInfo.username || "user_token",
      "TOKEN_BASED",
      token,
      "TOKEN_WEB",
      Date.now() + 86400 * 30 * 1000,
    )
    await ctx.send(
      "`✅ *Login Token Berhasil!*\nHalo *${siteInfo.fullname}*, token E-Learning berhasil disimpan. Sekarang kamu bisa mengetik \`.elearning list\` atau \`.tugas\`.`",
      { reply: true },
    )

  } catch (error) {
    console.error("[TOKEN LOGIN ERROR]:", error)
    await ctx.send(
      "❌ Gagal memvalidasi token. Pastikan token Moodle yang kamu masukkan benar.",
      { reply: true },
    )
  }
}

async function handleCheckTasks(ctx) {
  try {
    const token = ctx.userAuth?.el_moodle_token
    if (!token)
      return await ctx.send(
        "❌ Silakan daftarkan token terlebih dahulu via '*.elearning token <token>*'.",
        { reply: true },
      )

    // Sinkronisasi tugas & auto-cleanup tugas yang sudah dicentang di web Moodle
    await service.syncUserTasks(ctx.sender, token)

    // Ambil daftar tugas pending terbaru
    const pendingTasks = await db.getPendingAssignments(ctx.sender)
    const responseText = service.formatTaskList(pendingTasks)

    await ctx.send(responseText, {reply: true})

  } catch (error) {
    console.error("[CHECK TASK ERROR]:", error)
    await ctx.send("❌ Gagal memperbarui data tugas.", {reply: true})
  }
}

// 🎯 FUNGSI SELESAI BATCH (Mendukung banyak ID tugas sekaligus)
async function handleCompleteTasks(ctx) {
  const taskIds = ctx.args.slice(1) // Ambil semua argumen setelah 'selesai'
  if (taskIds.length === 0) {
    return ctx.send(
      "⚠️ Format salah! Sertakan ID Tugas.\nContoh: '.tugas selesai 5 6 7'",
      { reply: true },
    )
  }
  const pendingTasks = await db.getPendingAssignments(ctx.sender)
  const pendingTaskIds = new Set(pendingTasks.map((task) => String(task.id)))
  let completedCount = 0
  
  for (const taskId of taskIds) {
    if (!pendingTaskIds.has(taskId)) continue
    await db.markAssignmentCompleted(ctx.sender, taskId)
    completedCount++
  }

  if (completedCount === 0) {
    return ctx.send(
      "⚠️ Tidak ada tugas yang berhasil ditandai selesai. Pastikan ID tugas yang kamu masukkan benar.",
      { reply: true },
    )
  }
  await ctx.send(
    `✅ *${completedCount}* tugas berhasil ditandai selesai dan dihapus dari daftar.`,
    { reply: true },
  )
}

async function handleClearTasks(ctx) {
  try {
    await db.clearUserAssignments(ctx.sender)
    await ctx.send(
      "🗑️ *Berhasil!*\nSemua data tugas lokal untuk akunmu telah dibersihkan dari database. Ketik `.tugas` untuk menyinkron ulang tugas-tugas yang masih aktif.",
      { reply: true },
    )
  } catch (error) {
    console.error("[CLEAR TASK ERROR]:", error)
    await ctx.send("❌ Gagal menghapus data tugas.", { reply: true })
  }
}

// ==========================================
// ENTRY POINT UNTUK ROUTER
// ==========================================
async function execute(ctx) {
  const subCommand = ctx.args[0]?.toLowerCase()

  if (!subCommand && ctx.text === ".tugas") {
    return await handleCheckTasks(ctx)
  }

  switch (subCommand) {
    case "list":
    case "matkul":
      await handleListCourses(ctx)
      break

    case "toggle":
    case "sedia":
      await handleToggleCourses(ctx) // Menangani multi-ID toggle
      break

    case "token":
      await handleLoginWithToken(ctx) // Login instan via token
      break

    case "cek":
      await handleCheckTasks(ctx)
      break

    case "selesai":
    case "centang":
      await handleCompleteTasks(ctx) // Menangani multi-ID selesai
      break

    case "delete":
    case "reset":
      await handleClearTasks(ctx) // 🎯 Menangani penghapusan tabel assignments user
      break

    default:
      ;(await ctx.send(
        "📚 *MENU E-LEARNING & TUGAS*\n\n" +
          "Gunakan perintah berikut:\n" +
          "> *.elearning token <token>* - Login instan via token\n" +
          "> *.elearning list* - Atur daftar mata kuliah aktif\n" +
          "> *.elearning toggle <ID1> <ID2> ...* - Aktif/Nonaktifkan banyak matkul\n" +
          "> *.tugas cek* - Memeriksa semua tugas tertunda\n" +
          "> *.tugas selesai <ID1> <ID2> ...* - Tandai banyak tugas selesai\n" +
          "> *.tugas delete * - Hapus semua tugas di database",
      ),
        { reply: true })
  }
}

module.exports = { execute }
