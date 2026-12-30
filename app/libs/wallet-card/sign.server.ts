import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { closeSync, openSync, unlinkSync, writeSync } from "node:fs"
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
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

// Writes the signed card: a zip of pass.json, the pictures, a manifest of their
// SHA-1 digests and a detached signature of that manifest.
const writeWalletCard = async (output: string, { certificate, intermediate, privateKey }: SigningMaterial) => {
  const files: Record<string, Buffer | string> = {
    "pass.json": JSON.stringify(buildPass(identityOf(certificate)), null, 2),
    ...(await buildPassImages()),
  }
  files["manifest.json"] = JSON.stringify(Object.fromEntries(Object.entries(files).map(([name, content]) => [name, createHash("sha1").update(content).digest("hex")])))

  // openssl and zip have no use for the key in their environment.
  const env = { ...process.env }
  delete env[KEY_VARIABLE]

  const target = resolve(output)
  // On the card's filesystem, so that replacing it is one rename, and outside
  // the published folder, so that an interrupted run publishes nothing. Each run
  // has its own, so that one run cannot remove another's archive.
  const staging = await mkdtemp(join(dirname(dirname(target)), ".wallet-card-"))
  const work = await mkdtemp(join(tmpdir(), "wallet-card-"))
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

    const archive = join(staging, "card.pkpass")
    execFileSync("zip", ["-X", "-q", archive, ...Object.keys(files), "signature"], { cwd: work, env, stdio: "pipe" })
    await rename(archive, target)
  } finally {
    await rm(staging, { recursive: true, force: true })
    await rm(work, { recursive: true, force: true })
  }
}

const readCertificate = (name: string) => readFile(join("app/libs/wallet-card/certificates", name), "utf8")

export { identityOf, KEY_VARIABLE, readCertificate, writeWalletCard }
