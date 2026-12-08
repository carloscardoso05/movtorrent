# MovTorrent

Compartilhe um filme em pedaços pela rede local, direto entre navegadores. O host escolhe um MP4, cria uma sala e a turma entra por um QR. Cada participante baixa peças de vários pares e também envia o que já recebeu.

O arquivo **não sobe para o servidor**. O servidor Go é só o ponto de encontro: lista as salas, gera o QR, anuncia os peers no tracker e oferece um TURN local para quando a rede bloqueia a conexão direta.

## Arquitetura

```
Notebook servidor (Go, http://IP-da-rede:8080)
  ├── UI embutida, lista de salas, QR e SSE
  ├── TURN local (fallback de NAT/rede)
  └── tracker público WSS (somente sinalização)

Host (navegador) ── WebTorrent/WebRTC (peças) ── Cliente A
       │                      ╲──── peças ────── Cliente B
       └── HTTPS/WSS ── tracker (sinalização)
```

- **Go + biblioteca padrão** para o painel HTTP, registro de salas, QR e TURN (Pion).
- **React + Vite + WebTorrent** no navegador. WebTorrent é BitTorrent sobre WebRTC: peças, hashes, múltiplos pares e seeding.
- **Tracker público** (`wss://tracker.openwebtorrent.com` e `wss://tracker.webtorrent.dev`) apenas para a sinalização WebRTC. O filme não passa por ele.
- **TURN local** na porta UDP 3478, com relay em 49160–49200. Só é usado quando a conexão direta falha.
- O servidor não tem endpoint de upload de filme. O hospedeiro mantém a aba aberta enquanto semeia.

## Requisitos

- Go 1.27.2 (ou a versão declarada em `go.mod`).
- Node.js 20.19+ e npm (o `@noble/hashes` exige 20.19+; o projeto foi testado com Node 26).
- Windows, Linux ou macOS. O host da demo foi testado em Windows/Brave.
- Navegador com WebRTC: Chrome, Edge ou Brave. Firefox deve funcionar; Safari/celular precisam de teste.
- Todos os dispositivos na **mesma rede local**: hotspot do celular, roteador ou switch Wi-Fi.
- Internet no hotspot para o tracker público. O arquivo em si não sai da rede.

## Build

Windows (PowerShell):

```powershell
.\scripts\build.ps1
```

Linux/macOS:

```sh
./scripts/build.sh
```

Os scripts instalam as dependências da UI, compilam o Vite, geram `web/dist` e embutem tudo no binário Go:

```text
bin/movtorrent.exe   (Windows)
bin/movtorrent       (Linux/macOS)
```

Sem os scripts:

```powershell
cd web
npm ci
npm run build
cd ..
go build -trimpath -ldflags "-s -w" -o bin/movtorrent.exe ./cmd/movtorrent
```

> `web/dist` é o build da UI e fica versionado para que `go build` funcione sem Node. Se mudar o frontend, rode `npm run build` de novo.

## Rodar

```powershell
.\bin\movtorrent.exe
```

O padrão é escutar em `:8080`, abrir o navegador e mostrar:

```text
Painel local:  http://localhost:8080
Na rede:       http://192.168.x.x:8080
TURN local:    udp/3478
```

Abra o endereço da rede nos outros dispositivos ou escaneie o QR. Na primeira execução o Windows Firewall vai pedir permissão; permita em redes privadas (e na rede do hotspot, se ele for classificado como pública).

### Flags

| Flag | Padrão | Uso |
|---|---|---|
| `-http` | `:8080` | endereço do painel; use `:8080` para aceitar a rede |
| `-open` | `true` | abrir o navegador automaticamente |
| `-lan-ip` | detectado | forçar o IP mostrado no QR (VPN/interface errada) |
| `-tracker` | trackers públicos | lista separada por vírgula |
| `-turn` | `true` | iniciar o TURN local |
| `-turn-port` | `3478` | porta UDP do TURN |
| `-turn-min-port` / `-turn-max-port` | `49160` / `49200` | faixa de relay do TURN |

Exemplos:

```powershell
.\bin\movtorrent.exe -http :8090 -lan-ip 192.168.43.2
.\bin\movtorrent.exe -open=false
```

## Demo em cinco passos

1. Conecte o notebook servidor ao hotspot. Rode o executável e permita o firewall.
2. Outros dispositivos entram no mesmo hotspot e abrem `http://IP:8080` ou escaneiam o QR.
3. No painel, escolha um MP4 de **20–50 MB** (H.264/AAC), dê um nome à sala e clique em **Criar sala e semear**.
4. O dispositivo B clica em **Entrar**. Quando B estiver em ~40%, o dispositivo C entra também.
5. Mostre no painel de B o campo **Enviado** crescendo enquanto ele ainda baixa, e no C o **Baixado** subindo com 2 pares. Depois abra **Assistir** no B.

O **modo demonstração** vem ligado: limita o download dos clientes a 1,5 MB/s e o upload do host a 3 MB/s. Sem isso, um clipe pequeno termina antes de a plateia ver o enxame. O interruptor fica no topo da página.

### Se a rede isolar os dispositivos

Alguns hotspots bloqueiam a comunicação direta entre clientes. O app já sobe um **TURN local** para esse caso. Para testar se o TURN está funcionando, abra os dois lados com `?relay=1`:

```text
http://192.168.43.2:8080/?relay=1
```

Nesse modo o WebRTC é obrigado a usar o TURN local. Se funcionar aí, a demo também funciona quando o caminho direto for bloqueado. Se nem o TURN funcionar, o hotspot provavelmente bloqueia todo o tráfego entre clientes; use um roteador/travel router ou o hotspot do próprio notebook.

## Testes e verificação

```powershell
# Go: API, registro de salas, TTL, validação e SSE
go test ./...
go vet ./...

# Frontend: funções de formatação/grade de peças
cd web
npm test
npm run lint
npm run build
```

O fluxo real foi validado com três contextos de navegador: host + dois clientes, incluindo o terceiro cliente recebendo peças do segundo (que já estava semeando) e o modo `?relay=1` completando pelo TURN local.

## Estrutura

```text
cmd/movtorrent/        produto: main, registro de salas, API/SSE, QR, TURN, IP, testes
web/                   UI React/Vite e WebTorrent; dist embutido no binário Go
web/src/vendor/        bundle browser do WebTorrent (gerado por scripts/copy-vendor.mjs)
centralized/           baseline TCP cliente-servidor do trabalho original
main.go                protótipo libp2p direto do trabalho original
scripts/bench.sh       benchmark centralizado × P2P direto
scripts/build.*        build da UI + binário
docs/apresentacao.md   roteiro de demo e slides
```

## O que é do trabalho original

O `main.go` e o `centralized/` são o protótipo do colega: host libp2p + DHT e um servidor TCP, usados como **benchmark** de comparação no relatório. Eles continuam funcionando separadamente:

```powershell
go run ./centralized -listen :19191
go run ./centralized -connect 127.0.0.1:19191 -out videos/saida.mp4

# benchmark (Git Bash/WSL)
bash scripts/bench.sh 1 2 4
```

O produto novo usa Go no backend e uma biblioteca de torrent pronta no navegador (WebTorrent). A escolha foi deliberada: libp2p Go não conversa com navegador; para ter zero instalação e celular/notebook entrando por URL, o transporte precisava ser WebRTC. O protótipo libp2p segue como comparação e histórico do projeto.

## Solução de problemas

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| O QR aponta para `localhost` | nenhum IP privado detectado | conecte-se à rede e reinicie; ou use `-lan-ip` |
| Outros dispositivos não abrem a página | firewall, redes diferentes ou isolamento do hotspot | permita o app nas redes privadas; teste o hotspot/travel router |
| “Conectando ao enxame…” para sempre | tracker bloqueado, host fechou a aba ou está em outra rede | confira a internet do hotspot; mantenha a aba do host aberta |
| Direto não conecta, mas `?relay=1` funciona | rede bloqueando WebRTC direto | use o modo TURN; a demo continua |
| Vídeo não toca | codec não suportado pelo navegador | use MP4 H.264/AAC; o botão Salvar sempre entrega o arquivo |
| A sala some depois de alguns minutos | a aba do host ficou em segundo plano ou dormiu | mantenha a aba ativa, desative a suspensão do notebook |
| Arquivo muito grande trava o navegador | o cliente usa memória para montar o Blob | use um clipe de 20–50 MB para a apresentação |

## Limitações e privacidade

- WebTorrent é WebRTC: não é compatível com clientes BitTorrent tradicionais (qBittorrent etc.).
- O host precisa manter a aba aberta; os peers precisam manter a página aberta para continuar semeando.
- O download é em memória no navegador. Um filme de 1 GB não é o alvo; um clipe de 20–50 MB é.
- Não há retomada: recarregar a página reinicia o download.
- Qualquer pessoa na rede com o endereço pode ver e entrar nas salas. Não há login. Use em rede confiável.
- O tracker público vê o infohash e os IPs dos peers; o conteúdo não passa por ele. Em `?relay=1`/quando o direto falha, o TURN do host retransmite os bytes.
- Use somente conteúdo que você tem direito de compartilhar. Para a demo, prefira um clipe Creative Commons (Big Buck Bunny, Sintel).
