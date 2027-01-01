# The four readers of `yarn check:resume` that are not pdf.js. Everything is
# pinned, so that a result does not change by itself.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN sed -i 's|http://deb.debian.org/debian-security|http://snapshot.debian.org/archive/debian-security/20261218T000000Z|;s|http://deb.debian.org/debian$|http://snapshot.debian.org/archive/debian/20261218T000000Z|' /etc/apt/sources.list.d/debian.sources \
 && apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Retries=3 update -qq \
 && apt-get install -y -qq --no-install-recommends poppler-utils python3 python3-pip >/dev/null \
 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt read.py /
RUN pip install --break-system-packages --no-cache-dir --no-deps --require-hashes -r /requirements.txt
USER nobody
ENTRYPOINT ["python3", "-I", "/read.py"]
