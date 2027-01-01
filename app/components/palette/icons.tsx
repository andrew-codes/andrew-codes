import ArticleIcon from "@mui/icons-material/Article"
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
import OpenInNewIcon from "@mui/icons-material/OpenInNew"
import PersonAddIcon from "@mui/icons-material/PersonAdd"
import QrCode2Icon from "@mui/icons-material/QrCode2"
import SearchIcon from "@mui/icons-material/Search"
import TagIcon from "@mui/icons-material/Tag"
import WorkIcon from "@mui/icons-material/Work"

// By the names the rows in app/libs/palette/model.ts use.
const icons: Record<string, typeof HomeIcon> = {
  article: ArticleIcon,
  at: AlternateEmailIcon,
  connect: HandshakeIcon,
  copy: ContentCopyIcon,
  download: DownloadIcon,
  github: GitHubIcon,
  help: HelpOutlineIcon,
  home: HomeIcon,
  linkedin: LinkedInIcon,
  open: OpenInNewIcon,
  person: PersonAddIcon,
  qr: QrCode2Icon,
  quote: FormatQuoteIcon,
  resume: DescriptionIcon,
  search: SearchIcon,
  tag: TagIcon,
  work: WorkIcon,
}

export default icons
