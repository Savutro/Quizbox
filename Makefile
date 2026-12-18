.PHONY: setup dev generate check test coverage e2e benchmark build windows release web
setup:
	npm ci
	go mod download
	npx playwright install chromium
dev:
	go build -o bin/quizbox-dev ./cmd/quizbox
	@bin/quizbox-dev & pid=$$!; trap 'kill $$pid 2>/dev/null || true' EXIT INT TERM; npm run dev
generate:
	npm run generate
check:
	npm run check
	npm run lint
	npx prettier --check "frontend/src/**/*.ts" "tests/**/*.ts" *.ts
	go vet ./cmd/... ./internal/... ./frontend
	test -z "$$(gofmt -l cmd internal frontend/*.go)"
test:
	go test -race ./cmd/... ./internal/... ./frontend
	npm run test:unit
coverage:
	@mkdir -p bin
	go test -race -coverpkg=./internal/... -coverprofile=bin/coverage.out ./internal/...
	go tool cover -func=bin/coverage.out | tail -1
e2e:
	npm run test:e2e
benchmark:
	go test -run '^$$' -bench . -benchmem ./internal/...
web:
	npm run build
build: web
	go build -o bin/quizbox ./cmd/quizbox
windows: web
	GOOS=windows GOARCH=amd64 go build -o bin/quizbox.exe ./cmd/quizbox
release: web
	@set -eu; for os in linux windows; do \
	dir=release/$$os-amd64; ext=""; if [ "$$os" = windows ]; then ext=.exe; fi; \
	CGO_ENABLED=0 GOOS=$$os GOARCH=amd64 go build -trimpath -o $$dir/quizbox$$ext ./cmd/quizbox; \
	mkdir -p $$dir/quiz-data/variations; \
	if [ ! -e $$dir/quiz-data/variations/beispiel-quiz ]; then cp -R quiz-data/variations/beispiel-quiz $$dir/quiz-data/variations/; fi; done
