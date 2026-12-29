import Box from "@mui/joy/Box"
import { useEffect, useState, type FC } from "react"
import { walletCard } from "../data/profile"

// Only an iPhone has a Wallet that takes this card. The page is prerendered, so
// the device is read after it loads: what is served and what is first drawn
// must match.
const useIsIPhone = () => {
  const [isIPhone, setIsIPhone] = useState(false)
  useEffect(() => setIsIPhone(/\biPhone\b/.test(window.navigator.userAgent)), [])
  return isIPhone
}

const AddToWalletBadge: FC = () =>
  useIsIPhone() ? (
    <Box component="a" href={walletCard.path} sx={{ display: "block", mt: 1.5 }}>
      {/* Apple's own artwork, which its guidelines do not allow to be redrawn or restyled. */}
      <Box component="img" src="/images/add-to-apple-wallet.svg" alt="Add to Apple Wallet" sx={{ display: "block", height: "2.5rem", width: "auto" }} />
    </Box>
  ) : null

export default AddToWalletBadge
