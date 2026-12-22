// src/core/ping/handler.js
const service = require("./service")

async function handlePing(ctx) {
  let subCommand = ""
  if (ctx.isReaction) {
    subCommand = "set"
  } else {
    const args = ctx.args || []
    subCommand = args[0]?.toLowerCase()
  }

  console.log("Ping plugin Subcommand:", subCommand)

  switch (subCommand) {
    case "set": {
      const result = await service.handleSetSticker(ctx)
      await ctx.send(result.message, {reply: true})
      break
    }

    case "unset": {
      const result = await service.handleUnsetSticker(ctx)
      await ctx.send(result.message, {reply: true})
      break
    }

    default: {
      const response = service.getPingResponse()

      if (response.type === "audioSticker") {
        // Voice sticker with sound
        await ctx.send({ media: response.buffer, type: "audioSticker", sound: response.sound, reply: true })
      } else if (response.type === "sticker") {
        // Regular sticker
        await ctx.send({ media: response.buffer, type: "sticker", reply: true })
      } else {
        // Text response
        await ctx.send(response, {reply: true})
      }
      break
    }
  }
}

module.exports = { handlePing }
