import ArticleIcon from "@mui/icons-material/Article"
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWalletOutlined"
import AlternateEmailIcon from "@mui/icons-material/AlternateEmail"
import ContentCopyIcon from "@mui/icons-material/ContentCopy"
import DescriptionIcon from "@mui/icons-material/Description"
import DownloadIcon from "@mui/icons-material/Download"
import FormatQuoteIcon from "@mui/icons-material/FormatQuote"
import GitHubIcon from "@mui/icons-material/GitHub"
import HandshakeIcon from "@mui/icons-material/Handshake"
import HelpOutlineIcon from "@mui/icons-material/HelpOutlined"
import HomeIcon from "@mui/icons-material/Home"
import LinkedInIcon from "@mui/icons-material/LinkedIn"
import MailOutlineIcon from "@mui/icons-material/MailOutlined"
import OpenInNewIcon from "@mui/icons-material/OpenInNew"
import PersonAddIcon from "@mui/icons-material/PersonAdd"
import QrCode2Icon from "@mui/icons-material/QrCode2"
import SearchIcon from "@mui/icons-material/Search"
import ShareIcon from "@mui/icons-material/Share"
import TagIcon from "@mui/icons-material/Tag"
import WorkIcon from "@mui/icons-material/Work"
import type { ComponentType } from "react"
import { FaBluesky, FaFacebook, FaHackerNews, FaMastodon, FaRedditAlien, FaThreads, FaXTwitter } from "react-icons/fa6"

// By the names the rows in app/libs/palette/model.ts use.
const icons: Record<string, ComponentType<{ "aria-hidden"?: boolean }>> = {
  article: ArticleIcon,
  at: AlternateEmailIcon,
  bluesky: FaBluesky,
  connect: HandshakeIcon,
  copy: ContentCopyIcon,
  download: DownloadIcon,
  email: MailOutlineIcon,
  facebook: FaFacebook,
  github: GitHubIcon,
  hackernews: FaHackerNews,
  help: HelpOutlineIcon,
  home: HomeIcon,
  linkedin: LinkedInIcon,
  mastodon: FaMastodon,
  open: OpenInNewIcon,
  person: PersonAddIcon,
  qr: QrCode2Icon,
  quote: FormatQuoteIcon,
  reddit: FaRedditAlien,
  resume: DescriptionIcon,
  search: SearchIcon,
  share: ShareIcon,
  tag: TagIcon,
  threads: FaThreads,
  wallet: AccountBalanceWalletIcon,
  work: WorkIcon,
  x: FaXTwitter,
}

export default icons
