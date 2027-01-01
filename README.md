# Shelf

A personal read & watch tracker that installs on an iPhone Home Screen. Add films, series, books, YouTube videos and articles, sort them into lists, mark them done with a rating, and schedule them on Google Calendar.

- Films and series: [TMDB](https://www.themoviedb.org/) (needs your own read access token, entered in Settings)
- Books: [Open Library](https://openlibrary.org/)
- YouTube: thumbnails from YouTube, titles via noembed
- Articles: link previews via microlink

Your shelf is stored only in your browser. Use Settings → Export backup now and then.

Add `?add=<link or title>` to the app URL to open it with a search ready (handy for an iOS Shortcut).

## Relay (for networks that block TMDB, e.g. JioFiber)

`relay/worker.js` is a Cloudflare Worker that forwards TMDB search and poster requests. Deploy it, add a secret `TMDB_TOKEN`, and paste the Worker's address into the app's Settings → Relay address.

## Circle

`circle/` is a second, separate app on the same site: a friends and family hub for the Home Screen, at `/shelf/circle/`. It keeps things to talk about, gift ideas and dates per person, shows who you're losing touch with, and opens WhatsApp with a message drafted. People are stored only in your browser; use Settings → Save a backup.

When its files change, bump the `?v=` numbers in `circle/index.html` and `circle/sw.js`, and the cache name in `circle/sw.js`.
