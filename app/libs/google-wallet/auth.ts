// What a Google service account signs: a save link for one pass that already
// exists, and the request for a token to call the Wallet API.
// RS256 by Web Crypto, which both Node and the Worker have.
// https://developers.google.com/wallet/generic/web
// https://developers.google.com/identity/protocols/oauth2/service-account#authorizingrequests
import type { PassIds } from "./pass.ts"

// The key is the service account's private key as PKCS #8 PEM.
type ServiceAccount = { email: string; privateKey: string }

const TOKEN_URL = "https://oauth2.googleapis.com/token"
const SCOPE = "https://www.googleapis.com/auth/wallet_object.issuer"
const ORIGIN = "https://andrew.codes"

const base64url = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)))

const sign = async (claims: object, privateKey: string) => {
  const der = Uint8Array.from(atob(privateKey.replace(/-----[^-]+-----|\s/g, "")), (char) => char.charCodeAt(0))
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }
  const key = await crypto.subtle.importKey("pkcs8", der, algorithm, false, ["sign"])
  const body = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}`
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(body))
  return `${body}.${base64url(new Uint8Array(signature))}`
}

const seconds = (now: number) => Math.floor(now / 1000)

// The link names the pass and nothing else, so it can only ever save that one.
const buildSaveLink = async ({ email, privateKey }: ServiceAccount, { classId, objectId }: PassIds, now = Date.now()) => {
  const claims = { iss: email, aud: "google", typ: "savetowallet", iat: seconds(now), origins: [ORIGIN], payload: { genericObjects: [{ id: objectId, classId }] } }
  return `https://pay.google.com/gp/v/save/${await sign(claims, privateKey)}`
}

const requestAccessToken = async ({ email, privateKey }: ServiceAccount, request: typeof fetch = fetch, now = Date.now()) => {
  const iat = seconds(now)
  const assertion = await sign({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 600 }, privateKey)
  const response = await request(TOKEN_URL, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) })
  // The answer is not repeated in the error: a good one holds a token.
  if (!response.ok) throw new Error(`Google refused the service account: ${response.status}`)
  const { access_token: token } = (await response.json()) as { access_token?: string }
  if (!token) throw new Error("Google answered with no access token.")
  return token
}

export { buildSaveLink, requestAccessToken }
export type { ServiceAccount }
