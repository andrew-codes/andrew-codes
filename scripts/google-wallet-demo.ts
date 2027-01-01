// Creates or updates the private Google Wallet demo pass, reads it back from
// Google, and writes both and its save link to a file. Run it from the
// repository root with the demo service account's private key (PEM) in
// GOOGLE_WALLET_DEMO_KEY. Node runs it directly and it needs no package, so no
// package manager is handed the key:
//
//   node scripts/google-wallet-demo.ts --account <service account email> --out <file>
//
// The file must be new, in a folder only you can open (mode 700) and outside any
// working copy: it holds the save link. The run fails when Google gives back
// anything but what this site publishes.
//
// --updated <text> changes only "Card updated" on the object that is there, to
// see a saved copy change. Run it again with the published month to put it back.
// Keep the save link private: in Demo Mode only the issuer's testers can use it.
import { existsSync } from "node:fs"
import { open, realpath, stat, unlink } from "node:fs/promises"
import { basename, dirname, join, sep } from "node:path"
import { parseArgs } from "node:util"
import { buildSaveLink, requestAccessToken } from "../app/libs/google-wallet/auth.ts"
import { buildClass, buildObject, DEMO_IDS } from "../app/libs/google-wallet/pass.ts"
import { differences, readResource, setObjectText, syncResource } from "../app/libs/google-wallet/sync.ts"

const { values } = parseArgs({ options: { account: { type: "string" }, out: { type: "string" }, updated: { type: "string" } } })
const privateKey = process.env.GOOGLE_WALLET_DEMO_KEY
if (!privateKey) throw new Error("GOOGLE_WALLET_DEMO_KEY is not set. It holds the demo service account's private key.")
if (!values.account || !values.out) throw new Error("Give --account and --out.")

// The file is taken before Google is asked for anything, so that a link that
// cannot be kept privately stops the run with nothing written there. A working
// copy may be published, as app/public is by the site's build.
const folder = await realpath(dirname(values.out))
const isInWorkingCopy = (path: string): boolean => existsSync(join(path, ".git")) || (dirname(path) !== path && isInWorkingCopy(dirname(path)))
if (isInWorkingCopy(folder) || `${folder}${sep}`.startsWith(`${await realpath(join(import.meta.dirname, ".."))}${sep}`)) throw new Error("--out must be outside any working copy.")
if ((await stat(folder)).mode & 0o077) throw new Error("--out must be in a folder only you can open (mode 700).")
// By the folder that was checked, so that a link moved since cannot lead out.
const path = join(folder, basename(values.out))
const out = await open(path, "wx", 0o600)

try {
  const account = { email: values.account, privateKey }
  const token = await requestAccessToken(account)
  const passClass = buildClass(DEMO_IDS)
  const object = buildObject(DEMO_IDS)
  const writes =
    values.updated === undefined
      ? { class: await syncResource("genericClass", passClass, token), object: await syncResource("genericObject", object, token) }
      : { object: await setObjectText(DEMO_IDS.objectId, "updated", values.updated, token) }
  const readback = { class: await readResource("genericClass", DEMO_IDS.classId, token), object: await readResource("genericObject", DEMO_IDS.objectId, token) }
  // What Google should hold now: the published pass, with the other words if any.
  const expected = { ...object, textModulesData: object.textModulesData.map((module) => (module.id === "updated" ? { ...module, body: values.updated ?? module.body } : module)) }
  const unexpected = { class: differences(readback.class, passClass), object: differences(readback.object, expected) }
  await out.writeFile(`${JSON.stringify({ writes, unexpected, readback, saveLink: await buildSaveLink(account, DEMO_IDS) }, null, 2)}\n`)
  console.log(
    Object.entries(writes)
      .map(([name, { outcome }]) => `${name} ${outcome}`)
      .join(", "),
  )
  if (unexpected.class.length || unexpected.object.length) {
    console.error(`Google gave back something else: ${JSON.stringify(unexpected)}`)
    process.exitCode = 1
  }
} catch (error) {
  await unlink(path)
  throw error
} finally {
  await out.close()
}
