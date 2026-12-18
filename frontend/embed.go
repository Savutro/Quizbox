package frontend

import (
	"embed"
	"io/fs"
)

//go:embed dist*
var build embed.FS

func Files() fs.FS {
	web, err := fs.Sub(build, "dist")
	if err != nil {
		panic(err)
	}
	return web
}
