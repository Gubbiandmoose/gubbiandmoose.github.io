# Gubbi & Moose

Static site for gubbiandmoose.com (handmade candles and gifts). Square stays the backend for cart and checkout.

**Status:** design preview (phase 1 audit and phase 2 design, with a plain HTML/CSS/JS preview build). No build step yet.

- Brief: [docs/brief.md](docs/brief.md)
- Audit of the existing Square site: [docs/audit.md](docs/audit.md)
- Design system and contrast results: [docs/design-system.md](docs/design-system.md)
- Updating content without code: [docs/content-guide.md](docs/content-guide.md)

Run locally from the repo root with any static server, for example `python -m http.server 8080`, then open http://localhost:8080/. Paths are root-relative, so serve the repo root.

The preview is marked `noindex` and `robots.txt` disallows crawling. Reverse both at launch.
