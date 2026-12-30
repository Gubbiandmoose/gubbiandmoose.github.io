# Gubbi & Moose

Static site for gubbiandmoose.com (handmade candles and gifts). Square stays the backend for cart and checkout.

**Status:** design preview, plain HTML, CSS and JS. No build step yet.

## Layout

```
/data/          all editable content as JSON (products, menu, banners, text, forms)
/assets/        css, js, images, fonts (with licences)
/scripts/       build.js (writes the site to dist/) and check-data.js (checks content before a build)
/worker/        the checkout Worker for the on-site cart (see worker/README.md)
/.github/       the GitHub Actions workflow that builds and publishes the site
/dist/          the built site. Never edit or commit it; it is rebuilt every time.
```

Pages (`index.html`, `/shop/`, `/products/`, `/about/`, `/help/` and the rest) are not stored in the repository. They are generated from `data/` by `scripts/build.js`, so adding a product or a category never means editing HTML.

## Editing content

All text, menus, products, banners and the location and hours live in `data/*.json`. Each file has a `_help` line at the top where it is not self-explanatory. To publish, commit and push to `main`. GitHub Actions checks the content, builds the site and publishes it in about two minutes (see the Actions tab). If a file has a mistake, the run stops with a plain message naming the file and the problem, and the live site is not changed.

## View it locally

The pages need a web server, and they are built first. From the repo root:

```
node scripts/build.js
python -m http.server 8080 -d dist
```

Then open http://localhost:8080/ and press Ctrl+C in the terminal to stop. Re-run `node scripts/build.js` after changing any content.

## Preview safeguards

The preview is marked `noindex` and `robots.txt` disallows crawling. At launch set `"indexing": true` in `data/site.json`; the build then removes `noindex`, writes an Allow rule and adds the sitemap line to `robots.txt`.

## Fonts

Playfair Display and Libre Franklin, both under the SIL Open Font License 1.1. Licence texts are in `assets/fonts/licenses/`.
