// What a phone can see or use on a card, as one short code: the SHA-256 of the
// card's manifest.json, which lists every file in it by digest. The signature
// is not listed, so signing the same card again gives the same code.
//
// Imports nothing, because the Worker, the signing script and a GitHub job
// that installs no packages all read cards with it.

// A zip file ends with a directory of its entries. These are its record marks
// and the two ways `zip` stores an entry.
// https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
const END_OF_DIRECTORY = 0x06054b50
const DIRECTORY_ENTRY = 0x02014b50
const STORED = 0
const DEFLATED = 8

// One file of the card, or nothing when the card is not a zip that holds it.
const readCardEntry = async (card: ArrayBuffer, name: string): Promise<Uint8Array<ArrayBuffer> | undefined> => {
  const view = new DataView(card)
  let end = card.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== END_OF_DIRECTORY) end--
  if (end < 0) return undefined

  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0 && view.getUint32(at, true) === DIRECTORY_ENTRY; left--) {
    const nameLength = view.getUint16(at + 28, true)
    if (new TextDecoder().decode(new Uint8Array(card, at + 46, nameLength)) === name) {
      const method = view.getUint16(at + 10, true)
      const local = view.getUint32(at + 42, true)
      // The entry's own header can carry an extra field of another length.
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
      const data = new Uint8Array(card, start, view.getUint32(at + 20, true))
      if (method === STORED) return data.slice()
      if (method !== DEFLATED) return undefined
      return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer())
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return undefined
}

const readCardDetails = async (card: ArrayBuffer): Promise<string | undefined> => {
  const manifest = await readCardEntry(card, "manifest.json")
  if (!manifest) return undefined
  const digest = await crypto.subtle.digest("SHA-256", manifest)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

export { readCardDetails, readCardEntry }
