// The id that the # part of an address names, as React Router reads it. One that
// cannot be decoded, such as #%zz, names none.
const readFragment = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1))
  } catch {
    return ""
  }
}

export { readFragment }
