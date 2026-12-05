package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"fmt"
	"io"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ipfs/go-cid"
	"github.com/libp2p/go-libp2p"
	dht "github.com/libp2p/go-libp2p-kad-dht"
	crypto "github.com/libp2p/go-libp2p/core/crypto"
	"github.com/libp2p/go-libp2p/core/host"
	"github.com/libp2p/go-libp2p/core/network"
	"github.com/libp2p/go-libp2p/core/peer"
	"github.com/libp2p/go-libp2p/core/protocol"
	"github.com/multiformats/go-multiaddr"
	"github.com/multiformats/go-multihash"
)

type Peer struct {
	h   host.Host
	dht *dht.IpfsDHT
}

const FileTransferProtocol = protocol.ID("/movie/test/1.0.0")

func NewBootstrapPeer() (host.Host, *dht.IpfsDHT) {
	privKey, _, err := crypto.GenerateEd25519Key(rand.Reader)
	if err != nil {
		log.Fatal(err)
	}

	return NewPeer(peer.AddrInfo{}, libp2p.Identity(privKey))
}

func NewPeer(bootstrapPeer peer.AddrInfo, options ...libp2p.Option) (host.Host, *dht.IpfsDHT) {
	peer, err := libp2p.New(options...)

	if err != nil {
		log.Fatal(err)
	}

	peer.SetStreamHandler(FileTransferProtocol, fileTransferHandler)

	peerDHT, err := dht.New(
		peer,
		dht.ProtocolPrefix("/movies"),
		dht.Mode(dht.ModeServer),
		dht.BootstrapPeers(bootstrapPeer),
	)

	if err != nil {
		log.Fatal(err)
	}

	return peer, peerDHT
}

func fileTransferHandler(s network.Stream) {
	defer s.Close()

	file, err := os.Open("Seth-MacFarlane.mp4")
	if err != nil {
		log.Fatal(err)
	}
	defer file.Close()

	_, err = io.Copy(s, file)

	if err != nil {
		log.Fatal(err)
	}

}

func downloadFile(ctx context.Context, h host.Host, p peer.ID) {
	s, err := h.NewStream(ctx, p, FileTransferProtocol)

	if err != nil {
		log.Fatal(err)
	}

	defer s.Close()

	new_file, err := os.Create("videos/video-worked.mp4")
	if err != nil {
		log.Fatal(err)
	}
	defer new_file.Close()

	_, err = io.Copy(new_file, bufio.NewReader(s))

	if err != nil {
		log.Fatal(err)
	}
}

func main() {

	if len(os.Args) > 1 {
		bootstrapAddrs, err := multiaddr.NewMultiaddr(os.Args[1])
		if err != nil {
			log.Fatal(err)
		}

		addrsInfo, err := peer.AddrInfoFromP2pAddr(bootstrapAddrs)

		if err != nil {
			log.Fatal(err)
		}

		newPeer, newPeerDHT := NewPeer(*addrsInfo)

		defer newPeer.Close()
		defer newPeerDHT.Close()

		for newPeerDHT.RoutingTable().Size() == 0 {
			time.Sleep(100 * time.Millisecond)
		}

		fmt.Printf("Connected to the Network via Bootstrap Peer: %s\n", bootstrapAddrs.String())

		c, err := cid.Decode(os.Args[2])

		if err != nil {
			log.Fatal(err)
		}

		for p := range newPeerDHT.FindProvidersAsync(context.Background(), c, 0) {
			newPeer.Connect(context.Background(), p)

			downloadFile(context.Background(), newPeer, p.ID)
		}

		fmt.Println("Finished Writing File")

		ch := make(chan os.Signal, 1)
		signal.Notify(ch, syscall.SIGINT, syscall.SIGTERM)
		<-ch

		fmt.Println("Received signal, shutting down...")
	} else {
		bootPeer, bootDHT := NewBootstrapPeer()
		defer bootPeer.Close()
		defer bootDHT.Close()

		peerInfo := peer.AddrInfo{
			ID:    bootPeer.ID(),
			Addrs: bootPeer.Addrs(),
		}

		addrs, err := peer.AddrInfoToP2pAddrs(&peerInfo)

		if err != nil {
			panic(err)
		}

		fmt.Println("Bootpeer Address:", addrs[0], "\n")

		pref := cid.Prefix{
			Version:  1,
			Codec:    cid.Raw,
			MhType:   multihash.SHA2_256,
			MhLength: -1, // default length
		}

		c, err := pref.Sum([]byte("sethmacfarlanemp4"))

		if err != nil {
			log.Fatal(err)
		}

		if err := bootDHT.Provide(context.Background(), c, false); err != nil {
			log.Fatal(err)
		}

		fmt.Println("Boot Provides: ", c)

		ch := make(chan os.Signal, 1)
		signal.Notify(ch, syscall.SIGINT, syscall.SIGTERM)
	loop:
		for {
			select {
			case <-ch:
				fmt.Println("Received signal, shutting down...")
				break loop
			}
		}
	}
}
