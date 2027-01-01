// Creates or updates the private Google Wallet demo pass, then writes what
// changed and its save link to a file. Run it from the repository root with the
// demo service account's private key (PEM) in GOOGLE_WALLET_DEMO_KEY. Node runs
// it directly and it needs no package, so no package manager is handed the key:
//
//   node scripts/google-wallet-demo.ts --account <service account email> --out <file>
//
// The file must be new, in a folder only you can open (mode 700): it holds the
// save link.
//
// --updated <text> puts other words in "Card updated", to see a saved copy
// change. Run it again without it to put the published month back.
// Keep the save link private: in Demo Mode only the issuer's testers can use it.
import { open, stat, unlink } from "node:fs/promises"
import { dirname } from "node:path"
import { parseArgs } from "node:util"
import { buildSaveLink, requestAccessToken } from "../app/libs/google-wallet/auth.ts"
import { buildClass, buildObject, DEMO_IDS } from "../app/libs/google-wallet/pass.ts"
import { syncResource } from "../app/libs/google-wallet/sync.ts"

const { values } = parseArgs({ options: { account: { type: "string" }, out: { type: "string" }, updated: { type: "string" } } })
const privateKey = process.env.GOOGLE_WALLET_DEMO_KEY
if (!privateKey) throw new Error("GOOGLE_WALLET_DEMO_KEY is not set. It holds the demo service account's private key.")
if (!values.account || !values.out) throw new Error("Give --account and --out.")

// The file is taken before Google is asked for anything, so that a link that
// cannot be kept privately stops the run with nothing written there.
if ((await stat(dirname(values.out))).mode & 0o077) throw new Error("--out must be in a folder only you can open (mode 700).")
const out = await open(values.out, "wx", 0o600)

try {
  const account = { email: values.account, privateKey }
  const token = await requestAccessToken(account)
  const result = {
    class: await syncResource("genericClass", buildClass(DEMO_IDS), token),
    object: await syncResource("genericObject", buildObject(DEMO_IDS, { updated: values.updated }), token),
    saveLink: await buildSaveLink(account, DEMO_IDS),
  }
  await out.writeFile(`${JSON.stringify(result, null, 2)}\n`)
  console.log(`Class ${result.class.outcome}, object ${result.object.outcome}.`)
} catch (error) {
  await unlink(values.out)
  throw error
} finally {
  await out.close()
}
