import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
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
  const run = (program: string, args: string[], cwd?: string) => execFileSync(program, args, { cwd, env, stdio: "pipe" })

  const target = resolve(output)
  // Beside the card, so that replacing it is one rename.
  const partial = `${target}.partial`
  const work = await mkdtemp(join(tmpdir(), "wallet-card-"))
  try {
    for (const [name, content] of Object.entries(files)) await writeFile(join(work, name), content)

    // openssl takes a key only from a file, so it gets a private one, outside
    // the folder that becomes the card, for as long as it signs.
    const keys = await mkdtemp(join(tmpdir(), "wallet-card-key-"))
    try {
      await writeFile(join(keys, "key.pem"), privateKey, { mode: 0o600 })
      await writeFile(join(keys, "certificate.pem"), certificate)
      await writeFile(join(keys, "intermediate.pem"), intermediate)
      run("openssl", [
        "smime",
        "-sign",
        "-binary",
        "-md",
        "sha256",
        "-in",
        join(work, "manifest.json"),
        "-signer",
        join(keys, "certificate.pem"),
        "-inkey",
        join(keys, "key.pem"),
        "-certfile",
        join(keys, "intermediate.pem"),
        "-outform",
        "DER",
        "-out",
        join(work, "signature"),
      ])
    } finally {
      await rm(keys, { recursive: true, force: true })
    }

    // zip adds to an existing archive, so a leftover would keep removed files.
    await rm(partial, { force: true })
    run("zip", ["-X", "-q", partial, ...Object.keys(files), "signature"], work)
    await rename(partial, target)
  } finally {
    await rm(partial, { force: true })
    await rm(work, { recursive: true, force: true })
  }
}

const readCertificate = (name: string) => readFile(join("app/libs/wallet-card/certificates", name), "utf8")

export { identityOf, KEY_VARIABLE, readCertificate, writeWalletCard }
