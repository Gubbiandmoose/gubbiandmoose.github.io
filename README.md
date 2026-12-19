# Gubbi & Moose

Static site for gubbiandmoose.com (handmade candles and gifts). Square stays the backend for cart and checkout.

**Status:** design preview (phase 1 audit and phase 2 design, with a plain HTML/CSS/JS preview build). No build step yet.

- Brief: [docs/brief.md](docs/brief.md)
- Audit of the existing Square site: [docs/audit.md](docs/audit.md)
- Design system and contrast results: [docs/design-system.md](docs/design-system.md)
- Updating content without code: [docs/content-guide.md](docs/content-guide.md)
- Folder layout: [docs/site-structure.md](docs/site-structure.md)
- What is still pending: [docs/pending.md](docs/pending.md)

## View it locally

Do not double-click `index.html`. The pages load their CSS and data by root-relative paths, so they need a web server. From the repo root:

```
python -m http.server 8080
```

Then open http://localhost:8080/ and press Ctrl+C in the terminal to stop.

## URLs

Every page is a `.html` file and its canonical URL ends in `.html` (for example `/shop/candles.html`, `/products/beeswax-gift-box.html`). The home page is the exception: its canonical is the bare domain `/`.

## Preview safeguards

The preview is marked `noindex` and `robots.txt` disallows crawling. Reverse both at launch.
