// What Connect shows around its rows: who it is about, and on an iPhone the Wallet card.
import Box from "@mui/joy/Box"
import type { FC } from "react"
import { profile } from "../../data/profile"
import { onIPhone } from "../../libs/iphone"
import { connectCard, type Row } from "../../libs/palette/model"
import AddToWalletBadge from "../AddToWalletBadge"
import icons from "./icons"
import * as styles from "./styles"

const Who: FC<{ picture: string }> = ({ picture }) => (
  <>
    <Box sx={styles.who}>
      <Box component="img" src={profile.image} alt={profile.imageAlt} width={profile.imageWidth} height={profile.imageHeight} sx={[styles.portrait, { width: picture, height: picture }]} />
      <Box sx={{ minWidth: 0 }}>
        <Box component="p" sx={styles.whoName}>
          {connectCard.name}
        </Box>
        <Box component="p" sx={styles.softText}>
          {connectCard.title}
        </Box>
      </Box>
    </Box>
    <Box component="p" sx={styles.blurb}>
      {connectCard.blurb}
    </Box>
  </>
)

// Above the rows where there is no room beside them.
const ConnectIntro = () => (
  <Box sx={styles.intro} data-connect-intro="">
    <Who picture="4rem" />
  </Box>
)

const ConnectPane: FC<{ linkProps: (row: Row) => object }> = ({ linkProps }) => (
  // `data-palette-preview` widens the palette for a pane.
  <Box sx={styles.connectPane} data-palette-preview="" data-connect-pane="">
    <Who picture="7.5rem" />
    <Box component="p" sx={styles.paneLabel}>
      Profiles
    </Box>
    {connectCard.profiles.map((row) => {
      const Icon = icons[row.icon!]
      return (
        <Box key={row.key} {...linkProps(row)} sx={styles.profileCard}>
          <Icon aria-hidden />
          <Box component="span" sx={{ minWidth: 0 }}>
            <Box component="span" sx={{ display: "block", fontWeight: 700 }}>
              {row.title}
            </Box>
            <Box component="span" sx={[styles.softText, { display: "block" }]}>
              {row.side}
            </Box>
          </Box>
        </Box>
      )
    })}
    <Box component="p" sx={styles.paneLabel}>
      Ways to reach out
    </Box>
    <Box component="dl" sx={styles.ways}>
      {connectCard.ways.map(([label, row]) => (
        <Box key={row.key} sx={{ display: "contents" }}>
          <Box component="dt" sx={styles.softText}>
            {label}
          </Box>
          <Box component="dd" sx={{ m: 0 }}>
            <Box {...linkProps(row)} sx={styles.wayLink}>
              {row.title}
            </Box>
          </Box>
        </Box>
      ))}
    </Box>
  </Box>
)

// The end of the list, on iPhones only.
const ConnectWallet = () => (
  // The Privacy link's pressed color is too faint on the palette's background.
  <Box sx={{ display: "none", [onIPhone]: { display: "flex" }, flexDirection: "column", px: 2, pb: 1, "& a[href='/privacy/']:active": { color: "#e9a386" } }}>
    <AddToWalletBadge withPrivacyLink />
  </Box>
)

export { ConnectIntro, ConnectPane, ConnectWallet }
