package main

import (
	"bufio"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"time"
)

const fileName = "Seth-MacFarlane.mp4"
const defaultOutputFile = "videos/video-centralized.mp4"

func msFloat(d time.Duration) float64 {
	return float64(d.Microseconds()) / 1000.0
}

func runServer(addr string) {
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatal(err)
	}
	defer ln.Close()

	fmt.Printf("Centralized server listening on %s\n", ln.Addr())

	for {
		conn, err := ln.Accept()
		if err != nil {
			log.Println("accept error:", err)
			continue
		}
		go handleConn(conn)
	}
}

func handleConn(conn net.Conn) {
	defer conn.Close()

	file, err := os.Open(fileName)
	if err != nil {
		log.Println("open error:", err)
		return
	}
	defer file.Close()

	start := time.Now()
	n, err := io.Copy(conn, file)
	elapsed := time.Since(start)
	if err != nil {
		log.Println("copy error:", err)
		return
	}

	throughputMBs := (float64(n) / (1024 * 1024)) / elapsed.Seconds()
	log.Printf("[server] arch=centralized client=%s bytes=%d duration_ms=%.3f throughput_MBs=%.2f\n",
		conn.RemoteAddr(), n, msFloat(elapsed), throughputMBs)
}

func runClient(addr string, outputPath string) {
	start := time.Now()

	conn, err := net.Dial("tcp", addr)
	if err != nil {
		log.Fatal(err)
	}
	defer conn.Close()

	dialDuration := time.Since(start)

	newFile, err := os.Create(outputPath)
	if err != nil {
		log.Fatal(err)
	}
	defer newFile.Close()

	transferStart := time.Now()
	n, err := io.Copy(newFile, bufio.NewReader(conn))
	transferDuration := time.Since(transferStart)
	if err != nil {
		log.Fatal(err)
	}

	totalDuration := time.Since(start)
	throughputMBs := (float64(n) / (1024 * 1024)) / transferDuration.Seconds()

	fmt.Println("Finished Writing File")
	fmt.Printf("[metrics] arch=centralized server=%s bytes=%d dial_latency_ms=%.3f transfer_duration_ms=%.3f total_duration_ms=%.3f throughput_MBs=%.2f\n",
		addr, n, msFloat(dialDuration), msFloat(transferDuration), msFloat(totalDuration), throughputMBs)
}

func main() {
	connectTo := flag.String("connect", "", "run as a client and download from this address (e.g. 127.0.0.1:9000)")
	listenAddr := flag.String("listen", ":9000", "address for the server to listen on")
	out := flag.String("out", defaultOutputFile, "client only: path to write the downloaded file to")
	flag.Parse()

	if *connectTo != "" {
		runClient(*connectTo, *out)
		return
	}

	runServer(*listenAddr)
}
