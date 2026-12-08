package main

import (
	"fmt"
	"net"
	"sort"
	"strings"
)

type lanCandidate struct {
	ip           string
	iface        string
	private      bool
	score        int
	defaultRoute bool
}

// collectLANIPs returns private IPv4 addresses, best candidate first.
// Public addresses (VPNs, virtual adapters, tethering oddities) are only used
// as a last resort so that a Radmin/Tailscale interface cannot steal the QR.
func collectLANIPs() []lanCandidate {
	ifaces, err := net.Interfaces()
	if err != nil {
		return nil
	}

	defaultIP := defaultRouteIP()
	candidates := make([]lanCandidate, 0, 4)

	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		virtual := isVirtualInterface(iface.Name)
		for _, addr := range addrs {
			ip := ipFromAddr(addr)
			if ip == nil || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsUnspecified() {
				continue
			}
			ip4 := ip.To4()
			if ip4 == nil {
				continue
			}
			c := lanCandidate{
				ip:      ip4.String(),
				iface:   iface.Name,
				private: ip4.IsPrivate(),
				score:   interfaceScore(iface.Name, ip4),
			}
			if defaultIP != "" && c.ip == defaultIP {
				c.defaultRoute = true
				c.score += 120
			}
			if virtual {
				c.score -= 200
			}
			candidates = append(candidates, c)
		}
	}

	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].score != candidates[j].score {
			return candidates[i].score > candidates[j].score
		}
		return candidates[i].ip < candidates[j].ip
	})

	// Prefer private addresses. If there are none, keep the best public one so
	// the standalone binary still prints something useful.
	out := make([]lanCandidate, 0, len(candidates))
	for _, c := range candidates {
		if c.private {
			out = append(out, c)
		}
	}
	if len(out) == 0 {
		out = candidates
	}
	return out
}

func detectLANIP(override string) string {
	if override = strings.TrimSpace(override); override != "" {
		if ip := net.ParseIP(override); ip != nil && ip.To4() != nil {
			return ip.To4().String()
		}
	}
	candidates := collectLANIPs()
	if len(candidates) == 0 {
		return ""
	}
	return candidates[0].ip
}

func defaultRouteIP() string {
	conn, err := net.Dial("udp4", "8.8.8.8:80")
	if err != nil {
		return ""
	}
	defer conn.Close()
	if addr, ok := conn.LocalAddr().(*net.UDPAddr); ok && addr.IP != nil {
		return addr.IP.String()
	}
	return ""
}

func ipFromAddr(addr net.Addr) net.IP {
	switch a := addr.(type) {
	case *net.IPNet:
		return a.IP
	case *net.IPAddr:
		return a.IP
	default:
		host, _, err := net.SplitHostPort(addr.String())
		if err != nil {
			return nil
		}
		return net.ParseIP(host)
	}
}

func interfaceScore(name string, ip net.IP) int {
	lower := strings.ToLower(name)
	score := 10 // being a live IPv4 interface already counts

	switch {
	case strings.Contains(lower, "wi-fi"), strings.Contains(lower, "wifi"),
		strings.Contains(lower, "wlan"), strings.Contains(lower, "wireless"):
		score += 40
	case strings.Contains(lower, "ethernet"), strings.Contains(lower, "lan"):
		score += 30
	}

	if ip4 := ip.To4(); ip4 != nil {
		switch {
		case ip4[0] == 192 && ip4[1] == 168:
			score += 6
		case ip4[0] == 10:
			score += 4
		case ip4[0] == 172 && ip4[1] >= 16 && ip4[1] <= 31:
			score += 3
		}
	}
	return score
}

func isVirtualInterface(name string) bool {
	lower := strings.ToLower(name)
	for _, marker := range []string{
		"loopback", "vpn", "radmin", "tailscale", "zerotier", "docker",
		"wsl", "vethernet", "hyper-v", "vmware", "virtualbox", "vbox",
		"npcap", "tap-", "tun", "wireguard", "hamachi",
	} {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

func lanURL(ip string, port int) string {
	if ip == "" {
		return fmt.Sprintf("http://localhost:%d", port)
	}
	return fmt.Sprintf("http://%s:%d", ip, port)
}
