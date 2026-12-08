package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func newTestApp(t *testing.T) *App {
	t.Helper()
	ui := fstest.MapFS{
		"index.html": &fstest.MapFile{Data: []byte("<html>movtorrent</html>")},
	}
	app, err := NewApp(appConfig{
		LANURL:   "http://192.168.43.2:8080",
		Trackers: []string{"wss://tracker.example"},
	}, ui, nil)
	if err != nil {
		t.Fatal(err)
	}
	return app
}

func doJSON(t *testing.T, client *http.Client, method, url string, body any, token string) *http.Response {
	t.Helper()
	var reader io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		reader = bytes.NewReader(data)
	}
	req, err := http.NewRequest(method, url, reader)
	if err != nil {
		t.Fatal(err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	return resp
}

func TestRoomAPI(t *testing.T) {
	app := newTestApp(t)
	server := httptest.NewServer(app.Handler())
	defer server.Close()
	client := server.Client()

	resp := doJSON(t, client, http.MethodPost, server.URL+"/api/rooms", validInput(), "")
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("create status = %d", resp.StatusCode)
	}
	var created createRoomResponse
	if err := json.NewDecoder(resp.Body).Decode(&created); err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if created.Token == "" || created.Room.ID == "" {
		t.Fatalf("created = %+v", created)
	}

	resp = doJSON(t, client, http.MethodGet, server.URL+"/api/rooms", nil, "")
	var list struct {
		Rooms []RoomView `json:"rooms"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if len(list.Rooms) != 1 || list.Rooms[0].ID != created.Room.ID {
		t.Fatalf("list = %+v", list.Rooms)
	}

	resp = doJSON(t, client, http.MethodPost, server.URL+"/api/rooms/"+created.Room.ID+"/heartbeat", nil, created.Token)
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("heartbeat status = %d", resp.StatusCode)
	}
	resp.Body.Close()

	resp = doJSON(t, client, http.MethodDelete, server.URL+"/api/rooms/"+created.Room.ID, nil, "wrong")
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("delete wrong token status = %d", resp.StatusCode)
	}
	resp.Body.Close()

	resp = doJSON(t, client, http.MethodDelete, server.URL+"/api/rooms/"+created.Room.ID, nil, created.Token)
	if resp.StatusCode != http.StatusNoContent {
		t.Fatalf("delete status = %d", resp.StatusCode)
	}
	resp.Body.Close()

	resp = doJSON(t, client, http.MethodGet, server.URL+"/api/rooms", nil, "")
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if len(list.Rooms) != 0 {
		t.Fatalf("list after delete = %+v", list.Rooms)
	}
}

func TestRoomAPIConfigQRAndStatic(t *testing.T) {
	app := newTestApp(t)
	server := httptest.NewServer(app.Handler())
	defer server.Close()
	client := server.Client()

	resp := doJSON(t, client, http.MethodGet, server.URL+"/api/config", nil, "")
	var cfg configResponse
	if err := json.NewDecoder(resp.Body).Decode(&cfg); err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if cfg.LANURL != "http://192.168.43.2:8080" {
		t.Fatalf("lanURL = %q", cfg.LANURL)
	}
	if len(cfg.Trackers) != 1 || cfg.Trackers[0] != "wss://tracker.example" {
		t.Fatalf("trackers = %+v", cfg.Trackers)
	}
	if len(cfg.ICEServers) == 0 || len(cfg.ICEServers[0].URLs) == 0 {
		t.Fatalf("ice servers = %+v", cfg.ICEServers)
	}
	if cfg.TURNEnabled {
		t.Fatal("TURN should be disabled when credentials are nil")
	}

	resp = doJSON(t, client, http.MethodGet, server.URL+"/qr", nil, "")
	qr, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(qr, []byte{0x89, 'P', 'N', 'G'}) {
		t.Fatalf("QR is not a PNG: %x", qr[:4])
	}

	resp = doJSON(t, client, http.MethodGet, server.URL+"/", nil, "")
	page, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.Contains(string(page), "movtorrent") {
		t.Fatalf("static page = %q", page)
	}

	resp = doJSON(t, client, http.MethodGet, server.URL+"/api/does-not-exist", nil, "")
	if resp.StatusCode != http.StatusNotFound {
		t.Fatalf("unknown API status = %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestRoomAPIValidation(t *testing.T) {
	app := newTestApp(t)
	server := httptest.NewServer(app.Handler())
	defer server.Close()

	bad := validInput()
	bad.InfoHash = "nope"
	resp := doJSON(t, server.Client(), http.MethodPost, server.URL+"/api/rooms", bad, "")
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("invalid create status = %d", resp.StatusCode)
	}
	resp.Body.Close()
}

func TestEventsStream(t *testing.T) {
	app := newTestApp(t)
	server := httptest.NewServer(app.Handler())
	defer server.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/api/events", nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("events status = %d", resp.StatusCode)
	}

	reader := bufio.NewReader(resp.Body)
	found := false
	for i := 0; i < 8; i++ {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatalf("read SSE: %v", err)
		}
		if strings.HasPrefix(line, "event: rooms") {
			found = true
			break
		}
	}
	if !found {
		t.Fatal("SSE did not send the initial rooms event")
	}
}
