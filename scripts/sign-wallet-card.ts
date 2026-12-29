// Signs the Apple Wallet card the site serves. Run it from the repository root,
// with the certificate's private key (PEM) in WALLET_PASS_KEY, whenever the
// card's words or pictures change:
//
//   yarn sign:wallet-card
import { join } from "node:path"
import { walletCard } from "../app/data/profile.ts"
import { readCertificate, writeWalletCard } from "../app/libs/wallet-card/sign.server.ts"

const privateKey = process.env.WALLET_PASS_KEY
if (!privateKey) throw new Error("WALLET_PASS_KEY is not set. It holds the private key of the Pass Type ID certificate.")

const output = join("app/public", walletCard.path)
await writeWalletCard(output, {
  privateKey,
  certificate: await readCertificate("pass-type-id.pem"),
  intermediate: await readCertificate("apple-wwdr-g4.pem"),
})
console.log(`Signed ${output}`)
