# Resume PDF check fixtures

Made once from the master resume Word document, with a made-up phone number (555 555 0142) and email, and exported with LibreOffice as tagged PDF. `clean.pdf` passes. Each other file is that document broken in one way,
in Word (layout, headers, wording, bullets) or in the finished PDF (password, fonts, text mapping including a ligature, tags, pages, pictures, scan, or a scanned page beside symbol bullets).

`facts.json` is the resume data as it was when they were made. It is frozen on purpose: editing `app/data/resume.ts` must not break these tests.
