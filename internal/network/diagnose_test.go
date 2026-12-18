package network

import (
	"bytes"
	"runtime"
	"strings"
	"testing"
)

func TestAdvertisedAddress(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows diagnostics query the machine firewall")
	}
	var output bytes.Buffer
	Diagnose(&output, "192.168.10.20", 8123)
	for _, s := range []string{"localhost:8123", "QR address http://192.168.10.20:8123", "TCP 8123"} {
		if !strings.Contains(output.String(), s) {
			t.Fatal(output.String())
		}
	}
}
