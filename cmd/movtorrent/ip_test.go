package main

import (
	"net"
	"testing"
)

func TestIsVirtualInterface(t *testing.T) {
	for _, name := range []string{"Radmin VPN", "vEthernet (WSL)", "Tailscale", "WireGuard Tunnel", "Docker"} {
		if !isVirtualInterface(name) {
			t.Errorf("isVirtualInterface(%q) = false, want true", name)
		}
	}
	for _, name := range []string{"Wi-Fi", "Ethernet", "WLAN"} {
		if isVirtualInterface(name) {
			t.Errorf("isVirtualInterface(%q) = true, want false", name)
		}
	}
}

func TestInterfaceScorePrefersLANInterfaces(t *testing.T) {
	wifi := interfaceScore("Wi-Fi", net.ParseIP("192.168.1.10"))
	eth := interfaceScore("Ethernet", net.ParseIP("10.0.0.10"))
	loop := interfaceScore("vEthernet (WSL)", net.ParseIP("172.23.32.1"))
	if wifi <= eth {
		t.Fatalf("wifi score %d should beat ethernet score %d", wifi, eth)
	}
	if eth <= loop {
		t.Fatalf("ethernet score %d should beat virtual score %d", eth, loop)
	}
}

func TestLanURL(t *testing.T) {
	if got := lanURL("192.168.43.2", 8080); got != "http://192.168.43.2:8080" {
		t.Fatalf("lanURL = %q", got)
	}
	if got := lanURL("", 8080); got != "http://localhost:8080" {
		t.Fatalf("lanURL empty = %q", got)
	}
}
