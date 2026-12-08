# Open IPA Store

A dark, responsive web catalog for public iOS apps from iosBoom.

## Features
- Live catalog loaded through a same-origin Vercel API proxy
- Search by app name, version, or bundle identifier
- Favorites stored locally in the browser
- App detail panel and direct IPA download links
- Responsive desktop and mobile layouts

## Development
```bash
npm install
npm run dev
npm run build
```

The Vercel project should use this directory as its Root Directory. The static Vite build is served from `dist`; `api/catalog.js` proxies the public catalog from the Open IPA Library service.

**Installation note:** this is a browser catalog and IPA downloader. iOS does not allow an ordinary website to install arbitrary IPA files directly; users need a compatible installation/signing workflow.
