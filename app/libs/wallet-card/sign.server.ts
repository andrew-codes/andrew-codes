import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { closeSync, openSync, unlinkSync, writeSync } from "node:fs"
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import sharp from "sharp"
import { readCardDetails, readCardEntry } from "./details.ts"
import { buildPassImages } from "./images.server.ts"
import { buildPass, type PassIdentity } from "./pass.ts"

// The environment variable the signing script takes the private key in.
const KEY_VARIABLE = "WALLET_PASS_KEY"

type SigningMaterial = {
  certificate: string
  intermediate: string
  privateKey: string
}

// Apple writes both identifiers into the certificate, and Wallet refuses a card
// whose pass.json names others.
const identityOf = (certificate: string): PassIdentity => {
  const subject = new Map(new X509Certificate(certificate).subject.split("\n").map((line) => line.split("=", 2) as [string, string]))
  const passTypeIdentifier = subject.get("UID")
  const teamIdentifier = subject.get("OU")
  if (!passTypeIdentifier || !teamIdentifier) throw new Error("The certificate names no pass type identifier and team. It is not a Pass Type ID certificate.")
  return { passTypeIdentifier, teamIdentifier }
}

// Edges are smoothed a little differently from one system to another. No color
// value of a redraw of the same picture has been seen to move by more than this.
const REDRAW_TOLERANCE = 2

const isSamePicture = async (before: Uint8Array, after: Buffer) => {
  const [old, drawn] = await Promise.all([before, after].map((picture) => sharp(picture).ensureAlpha().raw().toBuffer({ resolveWithObject: true })))
  return old.info.width === drawn.info.width && old.info.height === drawn.info.height && drawn.data.every((value, at) => Math.abs(value - old.data[at]) <= REDRAW_TOLERANCE)
}

// Every file the card holds but the signature. A picture that only looks redrawn
// keeps the bytes of the previous card, so that signing on another computer does
// not read as a change to the card and signal every phone.
const buildCardFiles = async (identity: PassIdentity, previous?: ArrayBuffer) => {
  const files: Record<string, Uint8Array | string> = { "pass.json": JSON.stringify(buildPass(identity), null, 2) }
  for (const [name, drawn] of Object.entries(await buildPassImages())) {
    const kept = previous && (await readCardEntry(previous, name))
    files[name] = kept && (await isSamePicture(kept, drawn)) ? kept : drawn
  }
  files["manifest.json"] = JSON.stringify(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, createHash("sha1").update(content).digest("hex")])))
  return files
}

const readPrevious = async (path: string) => {
  try {
    // A copy, whose buffer holds the file and nothing else.
    return new Uint8Array(await readFile(path)).buffer
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
    throw error
  }
}

// Writes the signed card: a zip of pass.json, the pictures, a manifest of their
// SHA-1 digests and a detached signature of that manifest. A card that would
// list the same files as the one there is left alone, unless it is to be signed
// again, as for a renewed certificate. Says whether it wrote.
const writeWalletCard = async (output: string, { certificate, intermediate, privateKey }: SigningMaterial, { renew = false } = {}) => {
  const target = resolve(output)
  const previous = await readPrevious(target)
  const files = await buildCardFiles(identityOf(certificate), previous)
  const manifest = new TextEncoder().encode(files["manifest.json"] as string)
  if (!renew && previous && (await readCardDetails(previous)) === Buffer.from(await crypto.subtle.digest("SHA-256", manifest)).toString("hex")) return false

  // openssl and zip have no use for the key in their environment.
  const env = { ...process.env }
  delete env[KEY_VARIABLE]

  // One private folder per run, so that one run cannot remove another's archive.
  // It sits outside the published folder and on the card's filesystem: the served
  // card is replaced only by renaming a run's own finished archive over it.
  const work = await mkdtemp(join(dirname(dirname(target)), ".wallet-card-"))
  try {
    for (const [name, content] of Object.entries(files)) await writeFile(join(work, name), content)
    await writeFile(join(work, "certificate.pem"), certificate)
    await writeFile(join(work, "intermediate.pem"), intermediate)

    // openssl takes a key only from a file. This one loses its name before the
    // key is written, so no interruption can leave the key behind.
    const keyPath = join(work, "key")
    const key = openSync(keyPath, "wx+", 0o600)
    try {
      unlinkSync(keyPath)
      // Writing at a position leaves the offset at the start for openssl.
      writeSync(key, privateKey, 0)
      execFileSync(
        "openssl",
        ["smime", "-sign", "-binary", "-md", "sha256", "-in", "manifest.json", "-signer", "certificate.pem", "-inkey", "/dev/fd/3", "-certfile", "intermediate.pem", "-outform", "DER", "-out", "signature"],
        { cwd: work, env, stdio: ["pipe", "pipe", "pipe", key] },
      )
    } finally {
      closeSync(key)
    }

    const archive = join(work, "card.pkpass")
    execFileSync("zip", ["-X", "-q", archive, ...Object.keys(files), "signature"], { cwd: work, env, stdio: "pipe" })
    await rename(archive, target)
    return true
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

const readCertificate = (name: string) => readFile(join("app/libs/wallet-card/certificates", name), "utf8")

export { buildCardFiles, identityOf, KEY_VARIABLE, readCertificate, writeWalletCard }
