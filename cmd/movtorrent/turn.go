package main

import (
	"fmt"
	"net"

	"github.com/pion/turn/v4"
)

type TurnCredentials struct {
	URLs       []string `json:"urls"`
	Username   string   `json:"username"`
	Credential string   `json:"credential"`
}

type turnRuntime struct {
	server *turn.Server
	conn   net.PacketConn
}

const turnRealm = "movtorrent.local"

// startTURN runs a lightweight TURN server on the LAN IP so a demo still
// works if the hotspot blocks direct WebRTC traffic. It is deliberately
// optional: if the port is busy, the app continues with direct peers only.
func startTURN(lanIP string, port int, minPort, maxPort uint16) (*turnRuntime, TurnCredentials, error) {
	if lanIP == "" {
		return nil, TurnCredentials{}, fmt.Errorf("IP da LAN indisponível para o TURN")
	}
	if port <= 0 || port > 65535 {
		return nil, TurnCredentials{}, fmt.Errorf("porta TURN inválida")
	}
	if minPort == 0 || maxPort == 0 || minPort > maxPort {
		return nil, TurnCredentials{}, fmt.Errorf("faixa de portas TURN inválida")
	}

	udpConn, err := net.ListenPacket("udp4", fmt.Sprintf("0.0.0.0:%d", port))
	if err != nil {
		return nil, TurnCredentials{}, fmt.Errorf("listener TURN: %w", err)
	}

	username := "movtorrent"
	password, err := randomHex(12)
	if err != nil {
		_ = udpConn.Close()
		return nil, TurnCredentials{}, err
	}
	authKey := turn.GenerateAuthKey(username, turnRealm, password)

	server, err := turn.NewServer(turn.ServerConfig{
		Realm: turnRealm,
		AuthHandler: func(name, realm string, _ net.Addr) ([]byte, bool) {
			if name != username || realm != turnRealm {
				return nil, false
			}
			return authKey, true
		},
		PacketConnConfigs: []turn.PacketConnConfig{
			{
				PacketConn: udpConn,
				RelayAddressGenerator: &turn.RelayAddressGeneratorPortRange{
					RelayAddress: net.ParseIP(lanIP),
					Address:      "0.0.0.0",
					MinPort:      minPort,
					MaxPort:      maxPort,
					MaxRetries:   20,
				},
			},
		},
	})
	if err != nil {
		_ = udpConn.Close()
		return nil, TurnCredentials{}, fmt.Errorf("servidor TURN: %w", err)
	}

	return &turnRuntime{server: server, conn: udpConn}, TurnCredentials{
		URLs:       []string{fmt.Sprintf("turn:%s:%d?transport=udp", lanIP, port)},
		Username:   username,
		Credential: password,
	}, nil
}

func (t *turnRuntime) Close() {
	if t == nil {
		return
	}
	if t.server != nil {
		_ = t.server.Close()
	}
	if t.conn != nil {
		_ = t.conn.Close()
	}
}
