package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"strings"
	"syscall"
	"time"

	"github.com/not-saturno/movtorrent/web"
)

var defaultTrackers = []string{
	"wss://tracker.openwebtorrent.com",
	"wss://tracker.webtorrent.dev",
}

func main() {
	var (
		httpAddr  = flag.String("http", ":8080", "endereço HTTP do painel (use :8080 para aceitar a rede)")
		openUI    = flag.Bool("open", true, "abrir o navegador automaticamente")
		lanIPFlag = flag.String("lan-ip", "", "forçar o IP da LAN mostrado no QR")
		trackers  = flag.String("tracker", strings.Join(defaultTrackers, ","), "trackers WebSocket separados por vírgula")
		turnOn    = flag.Bool("turn", true, "iniciar TURN local de fallback")
		turnPort  = flag.Int("turn-port", 3478, "porta UDP do TURN local")
		turnMin   = flag.Int("turn-min-port", 49160, "porta mínima de relay do TURN")
		turnMax   = flag.Int("turn-max-port", 49200, "porta máxima de relay do TURN")
	)
	flag.Parse()

	ln, err := net.Listen("tcp", *httpAddr)
	if err != nil {
		log.Fatalf("não foi possível escutar em %s: %v", *httpAddr, err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	localURL := fmt.Sprintf("http://localhost:%d", port)

	ip := detectLANIP(*lanIPFlag)
	if ip == "" {
		log.Printf("aviso: não achei um IP privado; o QR apontará para localhost e outros dispositivos não conseguirão entrar")
	}
	for _, c := range collectLANIPs() {
		log.Printf("[rede] candidato %s em %q (score=%d)", c.ip, c.iface, c.score)
	}
	publicURL := lanURL(ip, port)

	var turnSrv *turnRuntime
	var turnCreds *TurnCredentials
	if *turnOn {
		srv, creds, err := startTURN(ip, *turnPort, uint16(*turnMin), uint16(*turnMax))
		if err != nil {
			log.Printf("aviso: TURN local desativado: %v", err)
		} else {
			turnSrv = srv
			turnCreds = &creds
			log.Printf("[turn] TURN local em udp/%d (relay %d-%d)", *turnPort, *turnMin, *turnMax)
		}
	}

	ui, err := fs.Sub(web.Dist, "dist")
	if err != nil {
		log.Fatalf("UI embutida indisponível: %v", err)
	}
	if _, err := fs.Stat(ui, "index.html"); err != nil {
		log.Fatalf("UI não compilada: rode 'npm run build' em web/ antes de compilar o Go")
	}

	app, err := NewApp(appConfig{
		LANURL:   publicURL,
		Trackers: splitList(*trackers),
	}, ui, turnCreds)
	if err != nil {
		log.Fatal(err)
	}

	done := make(chan struct{})
	app.StartCleanup(done)

	httpServer := &http.Server{
		Handler:           app.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	serveErr := make(chan error, 1)
	go func() {
		if err := httpServer.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serveErr <- err
		}
		close(serveErr)
	}()

	fmt.Println()
	fmt.Println("  MovTorrent", appVersion)
	fmt.Println("  Compartilhe o filme. Não o servidor.")
	fmt.Println()
	fmt.Printf("  Painel local:  %s\n", localURL)
	fmt.Printf("  Na rede:       %s\n", publicURL)
	if turnSrv != nil {
		fmt.Printf("  TURN local:    udp/%d\n", *turnPort)
	}
	fmt.Println()
	if ip == "" {
		fmt.Println("  Dica: rode com -lan-ip 192.168.x.x se o endereço da rede estiver errado.")
	}
	fmt.Println("  Abra o endereço da rede nos outros dispositivos.")
	fmt.Println()

	if *openUI {
		go func() {
			time.Sleep(350 * time.Millisecond)
			if err := openBrowser(localURL); err != nil {
				log.Printf("não consegui abrir o navegador: %v", err)
			}
		}()
	}

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)

	select {
	case s := <-sig:
		log.Printf("recebido %s, encerrando...", s)
	case err := <-serveErr:
		if err != nil {
			log.Printf("servidor HTTP encerrou: %v", err)
		}
	}

	close(done)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(ctx)
	if turnSrv != nil {
		turnSrv.Close()
	}
}

func splitList(value string) []string {
	parts := strings.Split(value, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part != "" {
			out = append(out, part)
		}
	}
	return out
}

func openBrowser(url string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	return cmd.Start()
}
