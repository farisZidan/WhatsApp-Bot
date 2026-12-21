// src/plugins/media/filterBuilder.js

/**
 * Bangun string video filter tier berdasarkan level.
 * @param {number} level 1-100
 * @param {'image'|'video'|'sticker'} type
 * @returns {string} string filter untuk ffmpeg -vf
 */
function buildVisualFilter(level, type = "video") {
  let baseWidth = Math.floor(380 - level * 2.5)
  baseWidth = Math.max(64, baseWidth % 2 === 0 ? baseWidth : baseWidth - 1)

  // Pixelation: faktor lebih kecil, dan baru muncul di level menengah ke atas
  // Level 1-30: scaleFactor 1 (tanpa pixelation)
  // Level 31-60: scaleFactor 2
  // Level 61-85: scaleFactor 3
  // Level 86-100: scaleFactor 4
  let scaleFactor
  if (level < 30) scaleFactor = 1
  else if (level < 60) scaleFactor = 2
  else if (level < 85) scaleFactor = 3
  else scaleFactor = 4

  // Blur sebelum pixelation: mengurangi detail halus
  const blurBefore = Math.min(2.0, 0.15 + level / 50)
  // Blur setelah pixelation: melunakkan tepi kotak
  const blurAfter = Math.min(1.5, 0.1 + level / 70)

  // Rangkai: scale → blur → pixelate → blur → color tier
  let vf = `scale=${baseWidth}:-2:flags=bilinear,gblur=sigma=${blurBefore.toFixed(2)}`
  if (scaleFactor > 1) {
    vf += `,scale=iw/${scaleFactor}:ih/${scaleFactor}:flags=neighbor,scale=iw*${scaleFactor}:ih*${scaleFactor}:flags=bilinear`
  }
  vf += `,gblur=sigma=${blurAfter.toFixed(2)}`

  if (level < 40) {
    const sat = Math.max(0.2, 1.0 - level / 40)
    vf += `,eq=saturation=${sat}:contrast=1.1:gamma=0.9`
  } else if (level < 75) {
    const darken = (level - 40) / 34
    const brightness = -0.1 - darken * 0.85
    vf += `,eq=brightness=${brightness.toFixed(2)}:saturation=0.4:contrast=1.3`
  } else {
    vf += `,hue=s=0,eq=brightness=-0.1:contrast=1.6,colorbalance=rs=0.3:rm=0.6:rh=0.3,noise=alls=${Math.floor(level / 4)}:allf=t+u`
  }

  if (type === "sticker") vf += `,format=rgba`
  else vf += `,format=yuv420p`

  return vf
}

/**
 * Bangun string audio filter tier berdasarkan level.
 * @param {number} level 1-100
 * @returns {string} string filter untuk ffmpeg -af
 */
function buildAudioFilter(level) {
  if (level < 40) {
    return `acrusher=level_in=1.2:level_out=1.0:bits=6,highpass=f=300,lowpass=f=3000`
  } else if (level < 75) {
    return `lowpass=f=700,aecho=0.8:0.9:300|500:0.4|0.2,tremolo=f=4:d=0.6,acrusher=level_in=1.5:level_out=1:bits=5,volume=1.5`
  } else {
    return `highpass=f=1200,acrusher=level_in=4:level_out=4:bits=2:mode=log,vibrato=f=15:d=1,volume=8`
  }
}

module.exports = { buildVisualFilter, buildAudioFilter }
