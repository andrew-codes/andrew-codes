import CloseIcon from "@mui/icons-material/Close"
import SearchIcon from "@mui/icons-material/Search"
import Box from "@mui/joy/Box"
import { useRef } from "react"
import { mark, type Word } from "../libs/palette/search"
import useHydrated from "../libs/use-hydrated"

// A search inside one page: the field, and the marks on what it found. The page does the matching.

const soft = "#9e9b91"
const bright = "#e2e0d8"

const Marked = ({ text, words }: { text: string; words: Word[] }) => (
  <>
    {mark(text, words).map(({ text: part, hit }, index) =>
      hit ? (
        <Box component="mark" key={index} sx={{ backgroundColor: "rgba(201, 138, 42, 0.28)", color: "#ffdf9f", borderRadius: "2px" }}>
          {part}
        </Box>
      ) : (
        part
      ),
    )}
  </>
)

// `label` names the field and is its placeholder.
const SearchField = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => {
  const hydrated = useHydrated()
  const input = useRef<HTMLInputElement>(null)

  return (
    <Box
      role="search"
      // Words typed here stay out of analytics.
      className="ph-no-capture"
      sx={{
        flex: 1,
        minWidth: 0,
        display: "flex",
        alignItems: "center",
        gap: 1,
        // Grows with enlarged text, and always holds the clear button.
        height: "max(46px, 2.75rem)",
        pl: 1.5,
        border: `1px solid ${soft}`,
        borderRadius: "6px",
        backgroundColor: "background.surface",
        color: soft,
        "@container (max-width: 13em)": { pl: 1, "& > svg": { display: "none" } },
        "&:focus-within": { outline: "2px solid #b85c38", outlineOffset: "1px" },
        // The field does nothing without scripts. Its room is kept, so nothing moves when they arrive.
        visibility: hydrated ? "visible" : "hidden",
      }}
    >
      <SearchIcon aria-hidden style={{ fontSize: "1.25rem", color: "inherit", flexShrink: 0 }} />
      <Box
        component="input"
        ref={input}
        type="text"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={(event) => event.key === "Escape" && onChange("")}
        sx={{ flex: 1, minWidth: 0, width: "100%", height: "100%", border: 0, outline: 0, p: 0, background: "transparent", color: bright, font: "inherit", "&::placeholder": { color: soft, opacity: 1 } }}
      />
      {value && (
        <Box
          component="button"
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange("")
            input.current?.focus()
          }}
          sx={{
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
            width: 44,
            height: 44,
            p: 0,
            border: 0,
            borderRadius: "6px",
            background: "transparent",
            color: "inherit",
            cursor: "pointer",
            "&:hover": { color: "#ffffff" },
          }}
        >
          <CloseIcon aria-hidden style={{ fontSize: "1.25rem", color: "inherit" }} />
        </Box>
      )}
    </Box>
  )
}

export default SearchField
export { Marked }
