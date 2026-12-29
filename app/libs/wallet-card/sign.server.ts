import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { buildPassImages } from "./images.server.ts"
import { buildPass, type PassIdentity } from "./pass.ts"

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

  const work = await mkdtemp(join(tmpdir(), "wallet-card-"))
  const outside = await mkdtemp(join(tmpdir(), "wallet-card-key-"))
  try {
    for (const [name, content] of Object.entries(files)) await writeFile(join(work, name), content)

    // openssl takes a key only from a file, so it gets a private one, outside
    // the folder that becomes the card, for as long as it signs.
    await writeFile(join(outside, "key.pem"), privateKey, { mode: 0o600 })
    await writeFile(join(outside, "certificate.pem"), certificate)
    await writeFile(join(outside, "intermediate.pem"), intermediate)
    execFileSync(
      "openssl",
      [
        "smime",
        "-sign",
        "-binary",
        "-md",
        "sha256",
        "-in",
        join(work, "manifest.json"),
        "-signer",
        join(outside, "certificate.pem"),
        "-inkey",
        join(outside, "key.pem"),
        "-certfile",
        join(outside, "intermediate.pem"),
        "-outform",
        "DER",
        "-out",
        join(work, "signature"),
      ],
      { stdio: "pipe" },
    )

    const target = resolve(output)
    // zip adds to an existing archive, so an old card would keep removed files.
    await rm(target, { force: true })
    execFileSync("zip", ["-X", "-q", target, ...Object.keys(files), "signature"], { cwd: work, stdio: "pipe" })
  } finally {
    await rm(work, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
}

const readCertificate = (name: string) => readFile(join("app/libs/wallet-card/certificates", name), "utf8")

export { identityOf, readCertificate, writeWalletCard }
