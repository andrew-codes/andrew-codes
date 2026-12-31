import Box from "@mui/joy/Box"
import Link from "@mui/joy/Link"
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

// The privacy link is for a page that has none of its own.
const AddToWalletBadge: FC<{ withPrivacyLink?: boolean }> = ({ withPrivacyLink }) =>
  useIsIPhone() ? (
    <>
      {/* Padding, not margin: a Stack with spacing overrides its children's margins. */}
      <Box component="a" href={walletCard.path} sx={{ display: "block", alignSelf: "center", pt: 1.5, width: ARTWORK_WIDTH, maxWidth: "100%" }}>
        {/* Apple's own artwork, which its guidelines do not allow to be redrawn or restyled. */}
        <Box component="img" src="/images/add-to-apple-wallet.svg" alt="Add to Apple Wallet" sx={{ display: "block", width: "100%", height: "auto" }} />
      </Box>
      {withPrivacyLink && (
        <Link level="body-sm" href="/privacy/" target="_blank" rel="noopener" aria-label="Privacy (opens in a new tab)" underline="always" sx={{ alignSelf: "center" }}>
          Privacy
        </Link>
      )}
    </>
  ) : null

export default AddToWalletBadge
