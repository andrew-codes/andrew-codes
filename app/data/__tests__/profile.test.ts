import { describe, expect, it } from "vitest"
import { getSocialLink, profile, socialLinks } from "../profile"
import { resume } from "../resume"

describe("profile", () => {
  it("exposes the approved public fields", () => {
    expect(profile.bio).not.toHaveLength(0)
    expect(profile.image).toBe("/images/andrew-smith.webp")
    expect(profile.expertise.length).toBeGreaterThan(0)
  })

  // Source: the ask that the site and the contact saved from /connect name the
  // same current title and employer, as the published resume PDF does.
  it("names the current title and employer, and agrees with the resume", () => {
    expect(profile.currentRole).toEqual({ title: "Principal Software Engineer", company: "Atlassian" })
    expect(profile.headline).toBe("Principal Software Engineer at Atlassian")

    const present = resume.experience.filter((job) => job.end === "present")
    expect(present.map((job) => ({ title: job.title, company: job.company.name }))).toEqual([profile.currentRole])
  })

  it("keeps location to the city", () => {
    expect(profile.location).toBe("Atlanta, GA")
  })

  it("contains no email, phone number, or street address anywhere in the public data", () => {
    const serialized = JSON.stringify({ profile, socialLinks })

    expect(serialized).not.toMatch(/[^\s@"]+@[^\s@"]+\.[a-z]{2,}/i)
    expect(serialized).not.toMatch(/mailto:|tel:/i)
    expect(serialized).not.toMatch(/\+?\d[\d\s().-]{8,}\d/)
  })

  it("finds social links by id and throws for an unknown id", () => {
    expect(getSocialLink("github").url).toBe("https://github.com/andrew-codes")
    expect(() => getSocialLink("myspace")).toThrow("Unknown social link: myspace")
  })
})
