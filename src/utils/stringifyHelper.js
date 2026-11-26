// Helper: serializer aman untuk objek Baileys (Buffer, BigInt, circular ref)
function safeStringify(obj, indent = 2) {
  const seen = new WeakSet()
  return JSON.stringify(
    obj,
    (key, value) => {
      // Buffer -> ringkas jadi info, jangan dump isinya
      if (Buffer.isBuffer(value)) {
        return `[Buffer length=${value.length}]`
      }
      // BigInt tidak bisa di-JSON.stringify
      if (typeof value === "bigint") {
        return value.toString()
      }
      // Deteksi circular reference
      if (typeof value === "object" && value !== null) {
        if (seen.has(value)) return "[Circular]"
        seen.add(value)
      }
      return value
    },
    indent,
  )
}

module.exports = {safeStringify};
