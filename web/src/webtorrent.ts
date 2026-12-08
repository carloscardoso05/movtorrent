// WebTorrent 3 ships a browser ESM bundle. Importing the npm entry point makes
// Vite externalize Node built-ins such as `events` and `path`, which breaks the
// EventEmitter at runtime, so we import the self-contained browser build.
// The SHA-1 fallback must be installed before the first piece is hashed.
import './crypto-polyfill'
import WebTorrent from './vendor/webtorrent.min.js'

export { WebTorrent }
