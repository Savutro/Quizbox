package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"quizbox/frontend"
	"quizbox/internal/game"
	"quizbox/internal/games/jeopardy"
	"quizbox/internal/games/listing"
	"quizbox/internal/games/ordering"
	"quizbox/internal/games/sync"
	"quizbox/internal/server"
	"time"
)

func main() {
	port := flag.Int("port", 8000, "HTTP port")
	ip := flag.String("ip", os.Getenv("QUIZ_HOST_IP"), "IPv4 address advertised by the QR code")
	data := flag.String("data", "quiz-data", "quiz library directory")
	flag.Parse()
	defs := game.Registry{jeopardy.Definition(), ordering.Definition(), listing.Definition(), sync.Definition()}
	app, err := server.New(*data, frontend.Files(), defs, *ip, *port)
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	go app.Run(ctx)
	srv := http.Server{Addr: fmt.Sprintf(":%d", *port), Handler: app, ReadHeaderTimeout: 5 * time.Second}
	go func() { <-ctx.Done(); srv.Close() }()
	log.Printf("Host http://localhost:%d  |  Phones %s", *port, app.JoinURL())
	if err = srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
