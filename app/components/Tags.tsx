import styled from "@emotion/styled"
import Link from "@mui/joy/Link"
import { Link as RemixLink } from "react-router"
import type { FC } from "react"
import { topicForTag } from "../data/topics"
import SmallContentDivider from "./SmallContentDivider"

const TagList = styled.ul`
  display: block;
  margin: 0;
  padding: 0;
  > li {
    /* Keeps the dot beside its tag. As plain text it would drop to a line of its own after a tag that fills the line, which happens with enlarged text. */
    display: inline-flex;
    align-items: last baseline;
    /* A long word with its dot can grow into the page's side margin, 24px. */
    max-width: calc(100% + 24px);
  }
  @media screen {
    /* The space after a dot stays outside the row. Inside, it would count as room the word needs, and break a word that fits the screen with its dot. */
    > li:not(:last-child) {
      margin-right: 8px;
    }
    > li > span {
      margin-right: 0;
    }
  }
  > li > a {
    /* A word breaks only when it does not fit the screen together with its dot. It would never break in Joy's flex box or with a flex item's automatic least width, which both keep the longest word whole. */
    display: block;
    min-width: 0;
  }
`

const Tags: FC<{ tags: string[] }> = ({ tags, ...props }) => (
  <TagList {...props}>
    {tags.map((tag: string, index: number) => (
      <li key={tag}>
        <Link component={RemixLink} to={`/tags/${topicForTag(tag).slug}`} sx={{ color: "#c98a2a", textDecorationColor: "#c98a2a" }}>
          {tag}
        </Link>
        {index < tags.length - 1 && <SmallContentDivider />}
      </li>
    ))}
  </TagList>
)

export default Tags
