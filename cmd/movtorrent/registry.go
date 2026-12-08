package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	defaultRoomTTL = 120 * time.Second
	maxRooms       = 40
)

var (
	errRoomNotFound      = errors.New("sala não encontrada")
	errRoomUnauthorized  = errors.New("token da sala inválido")
	errRoomExpired       = errors.New("sala expirada")
	errTooManyRooms      = errors.New("muitas salas ativas")
	infoHashPattern      = regexp.MustCompile(`^[a-fA-F0-9]{40}$`)
	validFileNamePattern = regexp.MustCompile(`[^\pL\pN._ ()\[\]-]+`)
)

// Room is the server-side representation of a live room. The token is never
// serialized: it is only given to the browser that created the room.
type Room struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	FileName    string    `json:"fileName"`
	Size        int64     `json:"size"`
	InfoHash    string    `json:"infoHash"`
	PieceCount  int       `json:"pieceCount"`
	PieceLength int64     `json:"pieceLength"`
	HostName    string    `json:"hostName"`
	MimeType    string    `json:"mimeType,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`

	token string
}

// RoomView is what clients receive. It deliberately omits the host token.
type RoomView struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	FileName    string    `json:"fileName"`
	Size        int64     `json:"size"`
	InfoHash    string    `json:"infoHash"`
	PieceCount  int       `json:"pieceCount"`
	PieceLength int64     `json:"pieceLength"`
	HostName    string    `json:"hostName"`
	MimeType    string    `json:"mimeType,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

func (r *Room) view() RoomView {
	return RoomView{
		ID:          r.ID,
		Name:        r.Name,
		FileName:    r.FileName,
		Size:        r.Size,
		InfoHash:    r.InfoHash,
		PieceCount:  r.PieceCount,
		PieceLength: r.PieceLength,
		HostName:    r.HostName,
		MimeType:    r.MimeType,
		CreatedAt:   r.CreatedAt,
		UpdatedAt:   r.UpdatedAt,
	}
}

type CreateRoomInput struct {
	Name        string `json:"name"`
	FileName    string `json:"fileName"`
	Size        int64  `json:"size"`
	InfoHash    string `json:"infoHash"`
	PieceCount  int    `json:"pieceCount"`
	PieceLength int64  `json:"pieceLength"`
	HostName    string `json:"hostName"`
	MimeType    string `json:"mimeType"`
}

// Registry keeps the live rooms in memory. It has no database: when the
// process exits, the lobby is empty, which is exactly what a local demo needs.
type Registry struct {
	mu      sync.Mutex
	rooms   map[string]*Room
	subs    map[chan []RoomView]struct{}
	ttl     time.Duration
	now     func() time.Time
	maxRoom int
}

func NewRegistry(ttl time.Duration) *Registry {
	if ttl <= 0 {
		ttl = defaultRoomTTL
	}
	return &Registry{
		rooms:   make(map[string]*Room),
		subs:    make(map[chan []RoomView]struct{}),
		ttl:     ttl,
		now:     time.Now,
		maxRoom: maxRooms,
	}
}

func (r *Registry) Create(in CreateRoomInput) (*Room, string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if len(r.rooms) >= r.maxRoom {
		return nil, "", errTooManyRooms
	}

	name := strings.TrimSpace(in.Name)
	if name == "" {
		name = strings.TrimSuffix(filepath.Base(strings.TrimSpace(in.FileName)), filepath.Ext(in.FileName))
	}
	if name == "" {
		name = "Sala sem nome"
	}
	if len([]rune(name)) > 80 {
		name = string([]rune(name)[:80])
	}

	fileName := filepath.Base(strings.TrimSpace(in.FileName))
	fileName = strings.Map(func(r rune) rune {
		if r == '/' || r == '\\' || r == 0 {
			return -1
		}
		return r
	}, fileName)
	if fileName == "" || fileName == "." {
		return nil, "", errors.New("nome de arquivo inválido")
	}
	if len([]rune(fileName)) > 200 {
		return nil, "", errors.New("nome de arquivo muito longo")
	}
	if validFileNamePattern.MatchString(fileName) {
		fileName = validFileNamePattern.ReplaceAllString(fileName, "_")
	}

	if in.Size <= 0 {
		return nil, "", errors.New("tamanho de arquivo inválido")
	}
	if !infoHashPattern.MatchString(strings.TrimSpace(in.InfoHash)) {
		return nil, "", errors.New("info hash inválido")
	}
	if in.PieceCount <= 0 || in.PieceCount > 200000 {
		return nil, "", errors.New("quantidade de peças inválida")
	}
	if in.PieceLength < 16*1024 || in.PieceLength > 16*1024*1024 {
		return nil, "", errors.New("tamanho de peça inválido")
	}

	hostName := strings.TrimSpace(in.HostName)
	if hostName == "" {
		hostName = "Anfitrião"
	}
	if len([]rune(hostName)) > 40 {
		hostName = string([]rune(hostName)[:40])
	}

	mimeType := strings.TrimSpace(in.MimeType)
	if len(mimeType) > 100 {
		mimeType = mimeType[:100]
	}

	id, err := randomHex(6)
	if err != nil {
		return nil, "", err
	}
	token, err := randomHex(16)
	if err != nil {
		return nil, "", err
	}

	now := r.now().UTC()
	room := &Room{
		ID:          id,
		Name:        name,
		FileName:    fileName,
		Size:        in.Size,
		InfoHash:    strings.ToLower(strings.TrimSpace(in.InfoHash)),
		PieceCount:  in.PieceCount,
		PieceLength: in.PieceLength,
		HostName:    hostName,
		MimeType:    mimeType,
		CreatedAt:   now,
		UpdatedAt:   now,
		token:       token,
	}
	r.rooms[id] = room
	r.broadcastLocked()
	return room, token, nil
}

func (r *Registry) Get(id string) (RoomView, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	room, ok := r.rooms[id]
	if !ok || r.expiredLocked(room) {
		return RoomView{}, false
	}
	return room.view(), true
}

func (r *Registry) Heartbeat(id, token string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	room, ok := r.rooms[id]
	if !ok {
		return errRoomNotFound
	}
	if !sameToken(room.token, token) {
		return errRoomUnauthorized
	}
	if r.expiredLocked(room) {
		delete(r.rooms, id)
		r.broadcastLocked()
		return errRoomExpired
	}
	room.UpdatedAt = r.now().UTC()
	return nil
}

func (r *Registry) Delete(id, token string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	room, ok := r.rooms[id]
	if !ok {
		return errRoomNotFound
	}
	if !sameToken(room.token, token) {
		return errRoomUnauthorized
	}
	delete(r.rooms, id)
	r.broadcastLocked()
	return nil
}

func (r *Registry) List() []RoomView {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.listLocked()
}

func (r *Registry) Subscribe() (<-chan []RoomView, func()) {
	r.mu.Lock()
	defer r.mu.Unlock()

	ch := make(chan []RoomView, 4)
	r.subs[ch] = struct{}{}
	ch <- r.listLocked()

	return ch, func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		if _, ok := r.subs[ch]; ok {
			delete(r.subs, ch)
			close(ch)
		}
	}
}

// Cleanup removes rooms whose host stopped sending heartbeats.
func (r *Registry) Cleanup() {
	r.mu.Lock()
	defer r.mu.Unlock()

	changed := false
	for id, room := range r.rooms {
		if r.expiredLocked(room) {
			delete(r.rooms, id)
			changed = true
		}
	}
	if changed {
		r.broadcastLocked()
	}
}

func (r *Registry) RunCleanup(done <-chan struct{}, interval time.Duration) {
	if interval <= 0 {
		interval = 5 * time.Second
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			r.Cleanup()
		case <-done:
			return
		}
	}
}

func (r *Registry) listLocked() []RoomView {
	out := make([]RoomView, 0, len(r.rooms))
	for _, room := range r.rooms {
		if r.expiredLocked(room) {
			continue
		}
		out = append(out, room.view())
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out
}

func (r *Registry) expiredLocked(room *Room) bool {
	return r.now().Sub(room.UpdatedAt) > r.ttl
}

func (r *Registry) broadcastLocked() {
	snapshot := r.listLocked()
	for ch := range r.subs {
		select {
		case ch <- snapshot:
		default:
			// A slow SSE consumer will resync on reconnect. Never block room
			// creation or cleanup on a browser that stopped reading.
		}
	}
}

func sameToken(expected, got string) bool {
	if len(expected) == 0 || len(expected) != len(got) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(expected), []byte(got)) == 1
}

func randomHex(n int) (string, error) {
	if n <= 0 {
		return "", fmt.Errorf("randomHex: invalid size %d", n)
	}
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}
