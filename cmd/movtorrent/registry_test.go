package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func validInput() CreateRoomInput {
	return CreateRoomInput{
		Name:        "Sessão da turma",
		FileName:    "filme.mp4",
		Size:        8_699_617,
		InfoHash:    strings.Repeat("a", 40),
		PieceCount:  34,
		PieceLength: 256 * 1024,
		HostName:    "Vitor",
		MimeType:    "video/mp4",
	}
}

func TestRegistryCreateListAndToken(t *testing.T) {
	reg := NewRegistry(time.Minute)
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	reg.now = func() time.Time { return now }

	room, token, err := reg.Create(validInput())
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if len(token) != 32 {
		t.Fatalf("token length = %d, want 32", len(token))
	}
	if room.ID == "" || room.InfoHash != strings.Repeat("a", 40) {
		t.Fatalf("unexpected room: %+v", room)
	}
	if room.token == "" {
		t.Fatal("internal token was not stored")
	}

	rooms := reg.List()
	if len(rooms) != 1 || rooms[0].ID != room.ID {
		t.Fatalf("List = %+v", rooms)
	}
	data, err := json.Marshal(rooms[0])
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), token) {
		t.Fatal("room view leaked the host token")
	}

	if err := reg.Heartbeat(room.ID, "wrong"); err == nil {
		t.Fatal("Heartbeat accepted a wrong token")
	}
	if err := reg.Heartbeat(room.ID, token); err != nil {
		t.Fatalf("Heartbeat: %v", err)
	}
	if err := reg.Delete(room.ID, token); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if got := reg.List(); len(got) != 0 {
		t.Fatalf("List after delete = %+v", got)
	}
}

func TestRegistryExpiresRooms(t *testing.T) {
	reg := NewRegistry(30 * time.Second)
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	reg.now = func() time.Time { return now }

	room, token, err := reg.Create(validInput())
	if err != nil {
		t.Fatal(err)
	}
	now = now.Add(31 * time.Second)
	if got := reg.List(); len(got) != 0 {
		t.Fatalf("expired room stayed in List: %+v", got)
	}
	if err := reg.Heartbeat(room.ID, token); err != errRoomExpired {
		t.Fatalf("Heartbeat expired = %v, want %v", err, errRoomExpired)
	}
	reg.Cleanup()
	if err := reg.Heartbeat(room.ID, token); err != errRoomNotFound {
		t.Fatalf("Heartbeat after cleanup = %v, want %v", err, errRoomNotFound)
	}
}

func TestRegistrySubscribe(t *testing.T) {
	reg := NewRegistry(time.Minute)
	ch, cancel := reg.Subscribe()
	defer cancel()

	initial := <-ch
	if len(initial) != 0 {
		t.Fatalf("initial snapshot = %+v", initial)
	}

	if _, _, err := reg.Create(validInput()); err != nil {
		t.Fatal(err)
	}
	update := <-ch
	if len(update) != 1 {
		t.Fatalf("update = %+v", update)
	}
}

func TestRegistrySanitizesAndValidates(t *testing.T) {
	reg := NewRegistry(time.Minute)
	in := validInput()
	in.FileName = `..\pastas\filme estranho?.mp4`
	in.HostName = strings.Repeat("x", 60)
	room, _, err := reg.Create(in)
	if err != nil {
		t.Fatalf("Create sanitized: %v", err)
	}
	if strings.ContainsAny(room.FileName, `/\?`) {
		t.Fatalf("file name was not sanitized: %q", room.FileName)
	}
	if len([]rune(room.HostName)) != 40 {
		t.Fatalf("host name length = %d, want 40", len([]rune(room.HostName)))
	}

	cases := []func(*CreateRoomInput){
		func(in *CreateRoomInput) { in.InfoHash = "xyz" },
		func(in *CreateRoomInput) { in.Size = 0 },
		func(in *CreateRoomInput) { in.PieceCount = 0 },
		func(in *CreateRoomInput) { in.PieceLength = 1 },
		func(in *CreateRoomInput) { in.FileName = "" },
	}
	for i, mutate := range cases {
		bad := validInput()
		mutate(&bad)
		if _, _, err := reg.Create(bad); err == nil {
			t.Fatalf("case %d: Create accepted invalid input", i)
		}
	}
}
