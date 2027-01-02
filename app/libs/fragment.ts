// The id that the # part of an address names. React Router decodes it the same way.
const readFragment = (hash: string) => {
  const id = hash.slice(1)
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

export { readFragment }
