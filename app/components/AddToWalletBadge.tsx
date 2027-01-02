import Box from "@mui/joy/Box"
import type { FC } from "react"
import { walletCard } from "../data/wallet-card"
import { onIPhone } from "../libs/iphone"
import artwork from "./add-to-apple-wallet.svg?raw"

// 2.5rem tall in the proportions of Apple's artwork, and narrower only where
// enlarged text would make that wider than the page.
const ARTWORK_WIDTH = "calc(2.5rem * 110.739 / 35.016)"

const AddToWalletBadge: FC = () => (
  // Padding, not margin: a Stack with spacing overrides its children's margins.
  <Box component="a" href={walletCard.path} sx={{ display: "none", [onIPhone]: { display: "block" }, alignSelf: "center", pt: 1.5, width: ARTWORK_WIDTH, maxWidth: "100%" }}>
    {/* Apple's own artwork, which its guidelines do not allow to be redrawn or restyled. It is part of the page because an image that has to be fetched is drawn after the rest of the page. */}
    <Box role="img" aria-label="Add to Apple Wallet" sx={{ "& svg": { display: "block", width: "100%", height: "auto" } }}>
      {/* Hidden for the same reason as the QR code's drawing in connect.tsx. */}
      <div aria-hidden dangerouslySetInnerHTML={{ __html: artwork }} />
    </Box>
  </Box>
)

export default AddToWalletBadge
