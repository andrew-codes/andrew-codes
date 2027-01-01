# Resume PDF check fixtures

Made once from the master resume Word document, with a made-up phone number (555 555 0142) and email, and exported with LibreOffice as tagged PDF. `clean.pdf` passes. `plain-addresses.pdf` is the document before its web
addresses got `https://` and a link. Each other file is `clean.pdf`'s document broken on purpose, in one way except for `scan-and-symbol-bullets.pdf`, in Word (layout, headers, wording, bullets, the pieces of the website
address, the space between two roles in `run-together.pdf`, a role's title and description in `joined-title.pdf`) or in the finished PDF (password, fonts, text mapping including a ligature, tags, pages, pictures, scan, links). The exception is a scanned page beside a page with symbol bullets.

`facts.json` is the resume data as it was when they were made. It is frozen on purpose: editing `app/data/resume.ts` must not break these tests.
