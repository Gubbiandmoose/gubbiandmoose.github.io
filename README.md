# Gubbi & Moose

Static site for gubbiandmoose.com (handmade candles and gifts). Square stays the backend for cart and checkout.

**Status:** design preview, plain HTML, CSS and JS. No build step yet.

## Layout

```
/index.html  /search.html  /404.html
/shop/  /collections/  /products/  /about/  /help/    pages (every page is a .html file)
/assets/                                              css, js, images, fonts (with licences)
/data/                                                all editable content as JSON
```

## Editing content

All text, menus, products, banners and the location and hours live in `data/*.json`. Each file has a `_help` line at the top where it is not self-explanatory.

## View it locally

Do not double-click `index.html`. The pages load their CSS and data by root-relative paths, so they need a web server. From the repo root:

```
python -m http.server 8080
```

Then open http://localhost:8080/ and press Ctrl+C in the terminal to stop.

## Preview safeguards

The preview is marked `noindex` and `robots.txt` disallows crawling. Reverse both at launch.

## Fonts

Playfair Display and Libre Franklin, both under the SIL Open Font License 1.1. Licence texts are in `assets/fonts/licenses/`.
