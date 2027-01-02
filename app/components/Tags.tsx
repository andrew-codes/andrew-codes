import styled from "@emotion/styled"
import { Link } from "react-router"
import type { FC } from "react"
import { topicForTag } from "../data/topics"

// The items join the row that holds the date, so the tags wrap right after it.
const TagList = styled.ul`
  display: contents;
  list-style: none;

  > li {
    display: flex;
    /* Not shrunk to the column, so a long word with enlarged text can grow into the page's side margin, 24px, before it breaks. */
    flex-shrink: 0;
    max-width: calc(100% + 24px);
  }
`

const Tag = styled(Link)`
  position: relative;
  display: block;
  box-sizing: border-box;
  max-width: 100%;
  padding: 0.1875rem 0.625rem;
  border: 1px solid rgba(201, 138, 42, 0.45);
  border-radius: 6px;
  color: #c98a2a;
  font-size: 0.875rem;
  line-height: 1.25rem;
  text-decoration: none;
  overflow-wrap: anywhere;
  transition: 80ms cubic-bezier(0.33, 1, 0.68, 1);
  transition-property: color, background-color, border-color;

  /* Screen only: either state would put its light text on paper. */
  @media screen and (hover: hover) {
    &:hover {
      color: #f0ede4;
      border-color: #c97a58;
      background-color: rgba(201, 122, 88, 0.12);
    }
  }

  @media screen {
    &:active {
      color: #f0ede4;
      border-color: #b85c38;
    }
  }

  &:focus-visible {
    outline: 3px solid #b85c38;
    outline-offset: 2px;
    /* The ring's width and offset, so that Tab never leaves a part of it off the screen. */
    scroll-margin: 5px;
  }

  /* The amber above is too faint on paper. */
  @media print {
    color: #7a5214 !important;
  }

  /* A finger gets 40px: the tag is 32px, and the hit area reaches 4px past it into the row's gap. */
  @media (pointer: coarse) {
    padding-block: 0.3125rem;

    &::after {
      content: "";
      position: absolute;
      inset: -5px -4px;
    }
  }
`

const Tags: FC<{ tags: string[] }> = ({ tags }) => (
  // The role keeps the list a list in Safari, which drops it from a list without markers.
  <TagList role="list" aria-label="Topics">
    {tags.map((tag) => (
      <li key={tag}>
        <Tag to={`/tags/${topicForTag(tag).slug}`}>{tag}</Tag>
      </li>
    ))}
  </TagList>
)

export default Tags
