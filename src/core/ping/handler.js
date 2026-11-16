// src/core/ping/handler.js
const service = require("./service")
const messageHelper = require("../../utils/messageHelper")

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
      await messageHelper.replyMessage(
        ctx.sock,
        ctx.chat,
        { text: result.message },
        ctx.raw,
      )
      break
    }

    case "unset": {
      const result = await service.handleUnsetSticker(ctx)
      await messageHelper.replyMessage(
        ctx.sock,
        ctx.chat,
        { text: result.message },
        ctx.raw,
      )
      break
    }

    default: {
      const response = service.getPingResponse()

      if (response.type === "sticker") {
        await messageHelper.sendSticker(
          ctx.sock,
          ctx.chat,
          response.content,
          ctx.raw,
        )
      } else {
        await messageHelper.replyMessage(
          ctx.sock,
          ctx.chat,
          { text: response.content },
          ctx.raw,
        )
      }
      break
    }
  }
}

module.exports = { handlePing }
