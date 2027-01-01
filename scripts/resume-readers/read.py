# Reads the PDF on standard input with four text readers and prints JSON: each
# reader's text, and for each font whether it is embedded and has a Unicode map.
# What it prints holds the resume's contact details; the caller never shows it.
import io, json, logging, subprocess, sys, tempfile

from pdfminer.high_level import extract_text
from pypdf import PdfReader

logging.disable(logging.CRITICAL)
data = sys.stdin.buffer.read()
with tempfile.NamedTemporaryFile(suffix=".pdf") as file:
    file.write(data)
    file.flush()

    def run(*command):
        return subprocess.run(command, capture_output=True, text=True, check=True).stdout

    # pdffonts prints two header lines, then a row for each font that ends in
    # "emb sub uni object generation".
    fonts = [row.split()[-5:-2] for row in run("pdffonts", file.name).splitlines()[2:]]
    texts = {
        "Poppler, file order": run("pdftotext", "-raw", file.name, "-"),
        "Poppler, reading order": run("pdftotext", file.name, "-"),
    }
texts["pdfminer.six"] = extract_text(io.BytesIO(data))
texts["pypdf"] = "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(data)).pages)
print(json.dumps({"texts": texts, "fonts": [{"embedded": emb == "yes", "unicode": uni == "yes"} for emb, _, uni in fonts]}))
