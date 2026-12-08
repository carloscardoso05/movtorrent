// Package web holds the compiled frontend embedded into the Go binary.
package web

import "embed"

// Dist is the Vite production build. Run `npm run build` in this directory
// after changing anything under src/.
//
//go:embed dist
var Dist embed.FS
