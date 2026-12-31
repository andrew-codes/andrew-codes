import Box from "@mui/joy/Box"
import Link from "@mui/joy/Link"
import type { FC } from "react"
import { walletCard } from "../data/wallet-card"
import { onIPhone } from "../libs/iphone"
import artwork from "./add-to-apple-wallet.svg?raw"

// 2.5rem tall in the proportions of Apple's artwork, and narrower only where
// enlarged text would make that wider than the page.
const ARTWORK_WIDTH = "calc(2.5rem * 110.739 / 35.016)"

// The privacy link is for a page that has none of its own.
const AddToWalletBadge: FC<{ withPrivacyLink?: boolean }> = ({ withPrivacyLink }) => (
  <>
    {/* Padding, not margin: a Stack with spacing overrides its children's margins. */}
    <Box component="a" href={walletCard.path} sx={{ display: "none", [onIPhone]: { display: "block" }, alignSelf: "center", pt: 1.5, width: ARTWORK_WIDTH, maxWidth: "100%" }}>
      {/* Apple's own artwork, which its guidelines do not allow to be redrawn or restyled. It is part of the page because Safari draws an image, even one inside the page as a data address, a frame or more after the page. */}
      <Box role="img" aria-label="Add to Apple Wallet" sx={{ "& svg": { display: "block", width: "100%", height: "auto" } }} dangerouslySetInnerHTML={{ __html: artwork }} />
    </Box>
    {withPrivacyLink && (
      <Link level="body-sm" href="/privacy/" target="_blank" rel="noopener" aria-label="Privacy (opens in a new tab)" underline="always" sx={{ display: "none", [onIPhone]: { display: "inline-flex" }, alignSelf: "center" }}>
        Privacy
      </Link>
    )}
  </>
)

export default AddToWalletBadge
