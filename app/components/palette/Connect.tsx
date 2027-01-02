// What Connect shows around its rows: who it is about, and what the Wallet card keeps.
import Box from "@mui/joy/Box"
import Link from "@mui/joy/Link"
import type { FC } from "react"
import { profile } from "../../data/profile"
import { connectCard, type Row } from "../../libs/palette/model"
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
    <Box sx={styles.highlights} data-connect-highlights="">
      <Box component="p" id="connect-highlights" sx={styles.paneLabel}>
        Career highlights
      </Box>
      <Box component="ul" aria-labelledby="connect-highlights" sx={styles.highlightList}>
        {connectCard.highlights.map(({ figure, text, row }) => (
          <li key={row.key}>
            <Box {...linkProps(row)} sx={styles.highlight}>
              <Box component="span" sx={styles.figure}>
                {figure}
              </Box>{" "}
              <Box component="span" sx={styles.highlightText}>
                {text}
              </Box>
            </Box>
          </li>
        ))}
      </Box>
    </Box>
  </Box>
)

// Under the list while it holds the Wallet row: a card that is added asks this site for changes.
const WalletNote = () => (
  <Box component="p" sx={styles.walletNote}>
    Wallet then asks this site for changes to the card.{" "}
    <Link href="/privacy/" target="_blank" rel="noopener" aria-label="Privacy (opens in a new tab)" underline="always" sx={styles.walletNoteLink}>
      Privacy
    </Link>
  </Box>
)

export { ConnectIntro, ConnectPane, WalletNote }
