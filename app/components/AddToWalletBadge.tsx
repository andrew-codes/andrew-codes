import Box from "@mui/joy/Box"
import { useSyncExternalStore, type FC } from "react"
import { walletCard } from "../data/wallet-card"

// The card is offered on iPhones only. The pages are prerendered, so the device
// is read after they load: what is served and what is first drawn must match.
const useIsIPhone = () =>
  useSyncExternalStore(
    // The device does not change while the page is open.
    () => () => {},
    () => /\biPhone\b/.test(window.navigator.userAgent),
    () => false,
  )

// 2.5rem tall in the proportions of Apple's artwork, and narrower only where
// enlarged text would make that wider than the page.
const ARTWORK_WIDTH = "calc(2.5rem * 110.739 / 35.016)"

const AddToWalletBadge: FC = () =>
  useIsIPhone() ? (
    // Padding, not margin: a Stack with spacing overrides its children's margins.
    <Box component="a" href={walletCard.path} sx={{ display: "block", alignSelf: "center", pt: 1.5, width: ARTWORK_WIDTH, maxWidth: "100%" }}>
      {/* Apple's own artwork, which its guidelines do not allow to be redrawn or restyled. */}
      <Box component="img" src="/images/add-to-apple-wallet.svg" alt="Add to Apple Wallet" sx={{ display: "block", width: "100%", height: "auto" }} />
    </Box>
  ) : null

export default AddToWalletBadge
