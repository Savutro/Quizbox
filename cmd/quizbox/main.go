package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"time"

	"quizbox/frontend"
	"quizbox/internal/game"
	"quizbox/internal/games/bluff"
	"quizbox/internal/games/jeopardy"
	"quizbox/internal/games/listing"
	"quizbox/internal/games/ordering"
	"quizbox/internal/games/riskit"
	"quizbox/internal/games/sync"
	"quizbox/internal/network"
	"quizbox/internal/server"
)

func main() {
	port := flag.Int("port", 8000, "HTTP port")
	ip := flag.String("ip", os.Getenv("QUIZ_HOST_IP"), "IPv4 address advertised by the QR code")
	data := flag.String("data", "quiz-data", "quiz library directory")
	diagnose := flag.Bool("diagnose", false, "Print LAN and firewall information without starting the server")
	flag.Parse()
	if *diagnose {
		network.Diagnose(os.Stdout, *ip, *port)
		return
	}
	if *ip == "" {
		for _, addr := range network.Addresses() {
			log.Printf("LAN %s %s", addr.Name, addr.IP)
		}
	}
	defs := game.Registry{bluff.Definition(), riskit.Definition(), jeopardy.Definition(), ordering.Definition(), listing.Definition(), sync.Definition()}
	app, err := server.New(*data, frontend.Files(), defs, *ip, *port)
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	go app.Run(ctx)
	srv := http.Server{Addr: fmt.Sprintf(":%d", *port), Handler: app, ReadHeaderTimeout: 5 * time.Second}
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		deadline, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(deadline); err != nil {
			log.Printf("Shutdown: %v", err)
		}
	}()
	log.Printf("Host http://localhost:%d  |  Phones %s", *port, app.JoinURL())
	if err = srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
	<-stopped
}
