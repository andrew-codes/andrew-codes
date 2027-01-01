// What every rule of the resume PDF check needs. The findings reach public CI
// logs and the PDF carries a phone number, so see the note in ./check.ts.

const PHONE = /(?<!\d)(?:\+?\d{1,2}[\s.-]*)?\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}(?!\d)/
const EMAIL = /[^\s|@]+@[^\s|@]+\.[a-z]{2,}/i

// Zero-width, direction and other format characters, the soft hyphen, and what
// pdfminer prints for a glyph it cannot map.
const HIDDEN = /[\u00AD\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFF9-\uFFFC]|\(cid:\d+\)/g
// Read as a bullet in the comparison, so that a symbol-font bullet is reported
// once, as a character, and not again on every fact it starts.
const SYMBOL_BULLET = /\uF0B7/g

const normalize = (text: string) =>
  text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim()

const report = (findings: string[], rule: string, problem: string, fix: string) => findings.push(`${rule}: ${problem}. Fix: ${fix}.`)

const month = (date: string) => (date === "present" ? "Present" : new Date(`${date}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }))

export { EMAIL, HIDDEN, month, normalize, PHONE, report, SYMBOL_BULLET }
