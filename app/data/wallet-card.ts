// What an installed Apple Wallet card and this site must agree on. A card asks
// for updates only at the address, type, serial number and token it was
// installed with, so changing any of these cuts off every card already on a
// phone.
//
// Imports nothing, because the site, the Worker and scripts run by Node all
// read it.

const walletCard = {
  path: "/andrew-smith.pkpass",
  passTypeIdentifier: "pass.codes.andrew.card",
  serialNumber: "andrew-smith",
  webServiceURL: "https://andrew.codes/wallet/",
  // Not a secret: everyone downloads the same card file, and it is in there.
  authenticationToken: "d67d2eaefb1e35161be96dab417bd504",
}

export { walletCard }
