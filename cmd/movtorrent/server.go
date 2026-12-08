package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"strings"
	"time"

	qrcode "github.com/skip2/go-qrcode"
)

const appVersion = "1.0.0"

type ICEServer struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username,omitempty"`
	Credential string   `json:"credential,omitempty"`
}

type configResponse struct {
	LANURL      string      `json:"lanURL"`
	Trackers    []string    `json:"trackers"`
	ICEServers  []ICEServer `json:"iceServers"`
	Version     string      `json:"version"`
	TURNEnabled bool        `json:"turnEnabled"`
}

type createRoomResponse struct {
	Room  RoomView `json:"room"`
	Token string   `json:"token"`
}

type errorResponse struct {
	Error string `json:"error"`
}

type App struct {
	cfg       appConfig
	registry  *Registry
	ui        fs.FS
	qrPNG     []byte
	turnCreds *TurnCredentials
}

type appConfig struct {
	LANURL   string
	Trackers []string
}

func NewApp(cfg appConfig, ui fs.FS, turnCreds *TurnCredentials) (*App, error) {
	png, err := qrcode.Encode(cfg.LANURL, qrcode.Medium, 360)
	if err != nil {
		return nil, fmt.Errorf("gerar QR: %w", err)
	}
	return &App{
		cfg:       cfg,
		registry:  NewRegistry(defaultRoomTTL),
		ui:        ui,
		qrPNG:     png,
		turnCreds: turnCreds,
	}, nil
}

func (a *App) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", a.handleHealth)
	mux.HandleFunc("GET /api/config", a.handleConfig)
	mux.HandleFunc("GET /api/rooms", a.handleListRooms)
	mux.HandleFunc("POST /api/rooms", a.handleCreateRoom)
	mux.HandleFunc("POST /api/rooms/{id}/heartbeat", a.handleHeartbeat)
	mux.HandleFunc("DELETE /api/rooms/{id}", a.handleDeleteRoom)
	mux.HandleFunc("GET /api/events", a.handleEvents)
	mux.HandleFunc("GET /qr", a.handleQR)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, errors.New("endpoint não encontrado"))
	})

	mux.Handle("/", http.FileServer(http.FS(a.ui)))

	return securityHeaders(mux)
}

func (a *App) StartCleanup(done <-chan struct{}) {
	go a.registry.RunCleanup(done, 5*time.Second)
}

func (a *App) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "version": appVersion})
}

func (a *App) handleConfig(w http.ResponseWriter, _ *http.Request) {
	ice := []ICEServer{
		{URLs: []string{"stun:stun.l.google.com:19302"}},
	}
	if a.turnCreds != nil {
		ice = append(ice, ICEServer{
			URLs:       a.turnCreds.URLs,
			Username:   a.turnCreds.Username,
			Credential: a.turnCreds.Credential,
		})
	}
	writeJSON(w, http.StatusOK, configResponse{
		LANURL:      a.cfg.LANURL,
		Trackers:    a.cfg.Trackers,
		ICEServers:  ice,
		Version:     appVersion,
		TURNEnabled: a.turnCreds != nil,
	})
}

func (a *App) handleListRooms(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"rooms": a.registry.List()})
}

func (a *App) handleCreateRoom(w http.ResponseWriter, r *http.Request) {
	var in CreateRoomInput
	if err := readJSON(w, r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	room, token, err := a.registry.Create(in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	log.Printf("[sala] criada id=%s nome=%q arquivo=%q tamanho=%d host=%q", room.ID, room.Name, room.FileName, room.Size, room.HostName)
	writeJSON(w, http.StatusCreated, createRoomResponse{Room: room.view(), Token: token})
}

func (a *App) handleHeartbeat(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, errors.New("token ausente"))
		return
	}
	if err := a.registry.Heartbeat(id, token); err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, errRoomNotFound) {
			status = http.StatusNotFound
		}
		if errors.Is(err, errRoomUnauthorized) {
			status = http.StatusUnauthorized
		}
		writeError(w, status, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *App) handleDeleteRoom(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	token, ok := bearerToken(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, errors.New("token ausente"))
		return
	}
	if err := a.registry.Delete(id, token); err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, errRoomNotFound) {
			status = http.StatusNotFound
		}
		if errors.Is(err, errRoomUnauthorized) {
			status = http.StatusUnauthorized
		}
		writeError(w, status, err)
		return
	}
	log.Printf("[sala] encerrada id=%s", id)
	w.WriteHeader(http.StatusNoContent)
}

func (a *App) handleEvents(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeError(w, http.StatusInternalServerError, errors.New("streaming indisponível"))
		return
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	fmt.Fprint(w, "retry: 3000\n\n")
	flusher.Flush()

	rooms, cancel := a.registry.Subscribe()
	defer cancel()

	ticker := time.NewTicker(20 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case snapshot, ok := <-rooms:
			if !ok {
				return
			}
			data, err := json.Marshal(map[string]any{"rooms": snapshot})
			if err != nil {
				continue
			}
			fmt.Fprintf(w, "event: rooms\ndata: %s\n\n", data)
			flusher.Flush()
		case <-ticker.C:
			fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		case <-r.Context().Done():
			return
		}
	}
}

func (a *App) handleQR(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Length", fmt.Sprintf("%d", len(a.qrPNG)))
	_, _ = w.Write(a.qrPNG)
}

func readJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	defer r.Body.Close()
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return fmt.Errorf("JSON inválido: %w", err)
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return errors.New("JSON deve conter um único objeto")
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, err error) {
	msg := "erro inesperado"
	if err != nil {
		msg = err.Error()
	}
	writeJSON(w, status, errorResponse{Error: msg})
}

func bearerToken(r *http.Request) (string, bool) {
	value := strings.TrimSpace(r.Header.Get("Authorization"))
	if len(value) > 7 && strings.EqualFold(value[:7], "bearer ") {
		return strings.TrimSpace(value[7:]), true
	}
	if value := strings.TrimSpace(r.Header.Get("X-Room-Token")); value != "" {
		return value, true
	}
	return "", false
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else if r.URL.Path == "/" || strings.HasSuffix(r.URL.Path, ".html") {
			w.Header().Set("Cache-Control", "no-cache")
		}
		next.ServeHTTP(w, r)
	})
}
