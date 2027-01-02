import DownloadIcon from "@mui/icons-material/Download"
import GitHubIcon from "@mui/icons-material/GitHub"
import LanguageIcon from "@mui/icons-material/Language"
import LinkedInIcon from "@mui/icons-material/LinkedIn"
import PlaceIcon from "@mui/icons-material/Place"
import Box from "@mui/joy/Box"
import Button from "@mui/joy/Button"
import Stack from "@mui/joy/Stack"
import Typography from "@mui/joy/Typography"
import { useEffect, useRef, useState, type PropsWithChildren } from "react"
import { useLocation, type MetaFunction } from "react-router"
import CallToAction from "../components/CallToAction"
import { isNewHashEntry } from "../components/HashScroll"
import PageHeader from "../components/PageHeader"
import SearchField, { Marked } from "../components/SearchField"
import { Section, SectionHeader } from "../components/Section"
import { STICKY_HEADER_HEIGHT } from "../components/StickyHeader"
import { getSocialLink, profile } from "../data/profile"
import { resume } from "../data/resume"
import { markdownPaths } from "../libs/agent/markdown-paths"
import { readFragment } from "../libs/fragment"
import { buildMeta } from "../libs/meta"
import { resumeSynonyms, toWords, type Word } from "../libs/palette/search"
import { resumeHref } from "../libs/resume"
import { buildResumeView, describeFound, searchResume, type ResumeView } from "../libs/resume-view"
import useHydrated from "../libs/use-hydrated"

const meta: MetaFunction = () =>
  buildMeta({
    pageTitle: "Resume",
    description: "Andrew Smith's resume: experience, technical skills and education. Read and search it online, or download the PDF.",
    path: "/resume",
    markdownPath: markdownPaths.resume,
  })

const view = buildResumeView(resume)
const entryIds = new Set(
  Object.values(view)
    .flat()
    .map(({ id }) => id),
)

const soft = "#9e9b91"
const bright = "#e2e0d8"
const line = "rgba(158, 155, 145, 0.28)"
// Clears the search bar, below the room the page already keeps for the sticky header.
const clearsSearch = "max(72px, calc(2.75rem + 26px))"

const linkedIn = getSocialLink("linkedin")
const gitHub = getSocialLink("github")
const shortAddress = (url: string) => url.replace(/^https:\/\//, "")
const contactLines = [
  { Icon: PlaceIcon, text: profile.location },
  { Icon: LanguageIcon, text: shortAddress(profile.url), href: profile.url },
  { Icon: LinkedInIcon, text: shortAddress(linkedIn.url), href: linkedIn.url },
  { Icon: GitHubIcon, text: shortAddress(gitHub.url), href: gitHub.url },
]

const Contact = () => (
  <Box component="ul" data-resume-contact="" sx={{ listStyle: "none", m: 0, p: 0, display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: 3, color: soft }}>
    {contactLines.map(({ Icon, text, href }) => (
      <Box component="li" key={text} sx={{ minWidth: 0 }}>
        <Box
          {...(href ? { component: "a" as const, href } : { component: "span" as const })}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 1,
            minHeight: 32,
            color: "inherit",
            textDecoration: "none",
            overflowWrap: "anywhere",
            "@media (pointer: coarse)": { minHeight: 44 },
            "&[href]:hover": { color: "#e9a386", textDecoration: "underline" },
          }}
        >
          {/* `sx` on a @mui/icons-material icon reads the Joy theme as a Material one, and throws. */}
          <Icon aria-hidden style={{ fontSize: "1.125rem", color: "inherit", flexShrink: 0 }} />
          {text}
        </Box>
      </Box>
    ))}
  </Box>
)

// The search and the download, which stay in view below the sticky header.
const Tools = ({ query, onSearch }: { query: string; onSearch: (query: string) => void }) => {
  const top = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), { rootMargin: `-${STICKY_HEADER_HEIGHT}px 0px 1000000px 0px` })
    observer.observe(top.current!)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <div ref={top} />
      <Box
        data-resume-tools=""
        sx={{
          position: "sticky",
          top: STICKY_HEADER_HEIGHT,
          zIndex: 999,
          // The bar's own width in its own text size decides what fits, on a narrow phone or with enlarged text.
          containerType: "inline-size",
          mx: -3,
          px: 3,
          py: 1,
          backgroundColor: "background.body",
          boxShadow: stuck ? `0 1px 0 ${line}, 0 10px 16px -6px rgba(0, 0, 0, 0.35)` : "none",
          "@media print": { display: "none" },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "stretch", gap: 1.5, "@container (max-width: 13em)": { gap: 0.75, mx: -2 } }}>
          <SearchField label="Search this resume" value={query} onChange={onSearch} />
          <Button
            component="a"
            href={resumeHref}
            download=""
            startDecorator={<DownloadIcon aria-hidden />}
            sx={{
              flexShrink: 0,
              minHeight: 44,
              // Tighter where the typed words would have no room. "PDF" stays beside the icon.
              "@container (max-width: 13em)": { minWidth: 44, px: 0.75, "& > span:first-of-type": { mr: 0.25 }, "& svg": { fontSize: 18 } },
            }}
          >
            {/* A phone has room for "PDF" beside the icon. The button's name stays whole. */}
            <Box
              component="span"
              sx={{ position: { xs: "absolute", sm: "static" }, width: { xs: "1px", sm: "auto" }, height: { xs: "1px", sm: "auto" }, overflow: "hidden", clipPath: { xs: "inset(50%)", sm: "none" }, whiteSpace: "pre" }}
            >
              {"Download "}
            </Box>
            PDF
          </Button>
        </Box>
      </Box>
    </>
  )
}

const ResumeSection = ({ title, shown, children }: PropsWithChildren<{ title: string; shown: number }>) =>
  shown > 0 && (
    <Section>
      <SectionHeader title={title} fitScreen />
      <Stack spacing={2} sx={{ pt: 1.5 }}>
        {children}
      </Stack>
    </Section>
  )

const columns = { display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "152px minmax(0, 1fr)" }, columnGap: 3 } as const

const Entries = ({ found, words, here }: { found: ResumeView; words: Word[]; here: string }) => {
  const text = (value: string) => <Marked text={value} words={words} />
  // Where a result of Menu's Search resume leads, ringed on arrival.
  const entry = (id: string) => ({ id, "data-entry": "", "data-here": here === id || undefined })

  return (
    <>
      <ResumeSection title="Summary" shown={found.summary.length}>
        {found.summary.map((summary) => (
          <Typography key={summary.id} {...entry(summary.id)}>
            {text(summary.text)}
          </Typography>
        ))}
      </ResumeSection>
      <ResumeSection title="Professional experience" shown={found.experience.length}>
        {found.experience.map((job) => (
          <Box component="article" key={job.id} {...entry(job.id)} sx={[columns, { pb: job.summary || job.highlights.length ? 1.5 : 0 }]}>
            <Typography level="body-sm" sx={{ color: soft, pt: { sm: 0.5 } }}>
              {text(job.period)}
            </Typography>
            <Box>
              <Typography level="title-lg" component="h3" sx={{ color: bright }}>
                {text(job.title)}
              </Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 2 }}>
                <Typography fontWeight={700} sx={{ color: "#c98a2a" }}>
                  {text(job.company)}
                </Typography>
                <Typography sx={{ color: soft }}>{text(job.location)}</Typography>
              </Box>
              {job.summary && <Typography sx={{ mt: 0.5 }}>{text(job.summary)}</Typography>}
              {job.highlights.length > 0 && (
                <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
                  {job.highlights.map((highlight) => (
                    <Typography component="li" key={highlight} sx={{ display: "list-item", mb: 0.75 }}>
                      {text(highlight)}
                    </Typography>
                  ))}
                </Box>
              )}
              {job.technologies && (
                <Typography level="body-sm" sx={{ mt: 1, color: soft }}>
                  {text(job.technologies)}
                </Typography>
              )}
            </Box>
          </Box>
        ))}
      </ResumeSection>
      <ResumeSection title="Community and open source" shown={found.community.length}>
        <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
          {found.community.map((item) => (
            <Typography component="li" key={item.id} {...entry(item.id)} sx={{ display: "list-item", mb: 0.75 }}>
              {item.url ? <a href={item.url}>{text(item.label)}</a> : text(item.label)}
            </Typography>
          ))}
        </Box>
      </ResumeSection>
      <ResumeSection title="Technical skills" shown={found.skills.length}>
        {found.skills.map((skill) => (
          <Box key={skill.id} {...entry(skill.id)} sx={columns}>
            <Typography level="title-md" component="h3" sx={{ color: bright }}>
              {text(skill.group)}
            </Typography>
            <Typography>{text(skill.items)}</Typography>
          </Box>
        ))}
      </ResumeSection>
      <ResumeSection title="Education" shown={found.education.length}>
        {found.education.map((school) => (
          <Box key={school.id} {...entry(school.id)}>
            <Typography level="title-md" component="h3" sx={{ color: bright }}>
              {text(school.degree)}
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 2 }}>
              <Typography fontWeight={700} sx={{ color: "#c98a2a" }}>
                {text(school.school)}
              </Typography>
              <Typography sx={{ color: soft }}>{text(school.location)}</Typography>
            </Box>
          </Box>
        ))}
      </ResumeSection>
    </>
  )
}

const ResumeRoute = () => {
  const location = useLocation()
  const hydrated = useHydrated()
  const target = readFragment(location.hash)
  // Kept with the visits it shows on: a choice in Menu that leads here again shows the whole resume.
  const [typed, setTyped] = useState({ visits: [location.key], query: "" })
  const [visit, setVisit] = useState(location.key)
  if (visit !== location.key) {
    setVisit(location.key)
    // A change to a # that names no entry, such as #connect, goes on with the search.
    if (isNewHashEntry(location.key) && !entryIds.has(target) && typed.visits.includes(visit)) setTyped({ ...typed, visits: [...typed.visits, location.key] })
  }
  const searched = typed.visits.includes(location.key)
  const query = searched ? typed.query : ""
  const words = toWords(query, resumeSynonyms)
  const found = searchResume(view, query)
  const count = describeFound(found)
  const results = useRef<HTMLElement>(null)

  const search = (next: string) => {
    setTyped({ visits: searched ? typed.visits : [location.key], query: next })
    // With the search bar stuck, the first thing found would be above the window.
    const { top } = results.current!.getBoundingClientRect()
    if (top < STICKY_HEADER_HEIGHT) window.scrollBy({ top: top - STICKY_HEADER_HEIGHT, behavior: "instant" })
  }

  return (
    <Stack direction="column" spacing={3}>
      <PageHeader>
        <Box sx={{ "@media print": { display: "none" } }}>
          <CallToAction connectOnly />
        </Box>
      </PageHeader>
      <Box
        component="main"
        ref={results}
        sx={{
          // Tall enough that the search bar stays where it is while a search shortens the page.
          minHeight: "100vh",
          // A long address in the text breaks rather than widen a phone's page when text is enlarged.
          overflowWrap: "break-word",
          "@media print": { minHeight: 0 },
          "& [data-entry], & a": { scrollMarginTop: clearsSearch },
          "& [data-here]": { borderRadius: "2px", boxShadow: (theme) => `0 0 0 6px ${theme.vars.palette.background.body}, 0 0 0 8px #b85c38` },
        }}
      >
        <Tools query={query} onSearch={search} />
        <Stack spacing={3} sx={{ pt: 1 }}>
          {/* Kept while empty, so that the first words put in it are announced. Empty, it takes no room. */}
          <Box role="status" className="ph-no-capture" sx={{ color: soft, "&:empty": { position: "absolute", width: "1px", height: "1px", overflow: "hidden" }, "@media print": { display: "none" } }}>
            {words.length === 0 ? "" : count ? `Found ${count}` : `Nothing in the resume matches “${query.trim()}”.`}
          </Box>
          <Contact />
          <Entries found={found} words={words} here={hydrated ? target : ""} />
        </Stack>
      </Box>
    </Stack>
  )
}

export default ResumeRoute
export { meta }
