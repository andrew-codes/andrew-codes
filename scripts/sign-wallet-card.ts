// Signs the Apple Wallet card the site serves. Run it from the repository root,
// with the certificate's private key (PEM) in WALLET_PASS_KEY, whenever the
// card's words or pictures change. Node runs it directly, so that no package
// manager process is handed the key:
//
//   node --require ./.pnp.cjs --experimental-loader ./.pnp.loader.mjs scripts/sign-wallet-card.ts
//
// A card that would show nothing new is left as it is, so that phones are not
// signalled for it. Add --renew to sign it again all the same, as after the
// certificate is renewed.
import { join } from "node:path"
import { walletCard } from "../app/data/wallet-card.ts"
import { KEY_VARIABLE, readCertificate, writeWalletCard } from "../app/libs/wallet-card/sign.server.ts"

const privateKey = process.env[KEY_VARIABLE]
if (!privateKey) throw new Error("WALLET_PASS_KEY is not set. It holds the private key of the Pass Type ID certificate.")

const output = join("app/public", walletCard.path)
const isSigned = await writeWalletCard(
  output,
  {
    privateKey,
    certificate: await readCertificate("pass-type-id.pem"),
    intermediate: await readCertificate("apple-wwdr-g4.pem"),
  },
  { renew: process.argv.includes("--renew") },
)
console.log(isSigned ? `Signed ${output}` : `${output} already shows this, so it was left alone.`)
