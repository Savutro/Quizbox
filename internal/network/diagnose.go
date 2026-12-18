// Package network discovers LAN addresses without requiring external connectivity.
package network

import (
	"fmt"
	"io"
	"net"
	"os/exec"
	"runtime"
	"sort"
	"strings"
)

type Address struct {
	Name, IP string
	priority int
}

func Addresses() []Address {
	var out []Address
	adapters, _ := net.Interfaces()
	for _, iface := range adapters {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, addr := range addrs {
			ip, _, err := net.ParseCIDR(addr.String())
			if err != nil || ip.To4() == nil || !ip.IsPrivate() {
				continue
			}
			name := strings.ToLower(iface.Name)
			priority := 1
			switch {
			case strings.Contains(name, "wlan"), strings.Contains(name, "wi-fi"), strings.HasPrefix(name, "wlp"):
				priority = 0
			case strings.Contains(name, "virtual"), strings.HasPrefix(name, "vethernet"), strings.Contains(name, "docker"), strings.HasPrefix(name, "br-"):
				priority = 2
			}
			out = append(out, Address{iface.Name, ip.String(), priority})
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].priority < out[j].priority })
	return out
}

func Diagnose(w io.Writer, ip string, port int) {
	choices := Addresses()
	if ip == "" && len(choices) > 0 {
		ip = choices[0].IP
	}
	fmt.Fprintf(w, "Host http://localhost:%d\n", port)
	for _, a := range choices {
		fmt.Fprintf(w, "%s  http://%s:%d/player\n", a.Name, a.IP, port)
	}
	if ip == "" {
		fmt.Fprintln(w, "No private IPv4 address detected. Check Wi-Fi or specify -ip.")
	} else {
		fmt.Fprintf(w, "QR address http://%s:%d\n", ip, port)
	}
	if len(choices) > 1 {
		fmt.Fprintln(w, "Multiple adapters detected. Select the phone network with -ip.")
	}
	fmt.Fprintf(w, "Phones need LAN access to TCP %d. Check guest isolation and firewall policy.\n", port)
	if runtime.GOOS == "windows" {
		data, err := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", "Get-NetConnectionProfile | Format-Table InterfaceAlias,NetworkCategory; Get-NetFirewallProfile -PolicyStore ActiveStore | Format-Table Name,Enabled,DefaultInboundAction,AllowLocalFirewallRules").Output()
		if err == nil {
			fmt.Fprintln(w, string(data))
		} else {
			fmt.Fprintln(w, "Windows firewall profile information unavailable.")
		}
	}
}
