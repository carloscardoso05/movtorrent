# Apresentação do MovTorrent

Roteiro de 5 a 7 minutos para a demo ao vivo. O objetivo é mostrar três coisas: o **host cria a sala**, os **clientes entram sem código** e **os próprios clientes semeiam peças entre si**.

## Antes de entrar na sala

- Notebook servidor carregado, na mesma rede dos convidados, com `bin/movtorrent.exe` rodando.
- Hotspot com internet (o tracker público é só sinalização).
- Firewall liberado para o executável em redes privadas.
- Aba do host aberta e visível; desative a suspensão do notebook.
- VPN desligada, para não roubar o IP da rede.
- Clipe MP4 H.264/AAC de 20–50 MB (Creative Commons).
- Dois dispositivos convidados carregados. Um terceiro ajuda a provar o compartilhamento.
- Plano B: gravação de 1 minuto da demo e um travel router/hotspot do notebook.

## Slides (sugestão)

1. **Problema:** compartilhar um filme na sala sem depender de nuvem e sem cada um baixar uma cópia do servidor.
2. **Arquitetura:** servidor Go só apresenta salas/QR/TURN; o arquivo vai de navegador para navegador via WebTorrent/WebRTC.
3. **Demo ao vivo.**
4. **Resultados:** o benchmark Go do trabalho original (centralizado × P2P direto) e os números da sessão WebTorrent.
5. **Limitações e conclusão:** host precisa manter a aba aberta; WebRTC não conversa com BitTorrent tradicional; TURN local cobre redes restritivas.

## Roteiro da demo

### 1. Abrir o painel (30 s)

Rode o servidor e mostre o QR na tela. Diga:

> “O servidor não guarda o filme. Ele só apresenta a sala e ajuda os navegadores a se encontrarem. O QR abre este painel em qualquer dispositivo da rede.”

Peça para dois ou três dispositivos abrirem o endereço. A lista “Em cartaz” está vazia e atualiza sozinha.

### 2. Criar a sala (60 s)

No notebook host, arraste o clipe, dê um nome (“Sessão da turma”) e clique em **Criar sala e semear**. Mostre:

- a sala aparecendo na lista dos outros dispositivos;
- a grade de peças cheia no host;
- o QR no painel da sala;
- “Semeando” e o contador de upload.

> “Aqui o navegador criou as peças e o identificador do torrent. O servidor recebeu só nome, tamanho e hash. O arquivo continua neste notebook.”

### 3. Entrar com o dispositivo B (60 s)

Abra a sala no B e mostre a grade enchendo. Deixe o modo demonstração ligado; a velocidade fica limitada a 1,5 MB/s para a plateia acompanhar.

> “O B está baixando do host, mas cada peça que chega já pode ser enviada para os próximos.”

### 4. Entrar com o C no meio do download (90 s)

Quando o B estiver em ~40%, abra a sala no C. Mostre no painel do B:

- **Pares: 2**
- **Enviado** crescendo (por exemplo, 3,9 MB)
- a nota “Você já está enviando peças para a turma”

No C, mostre **Baixado** e **Pares: 2**. Esse é o momento principal:

> “O C não está baixando só do host. O B, que ainda nem terminou, já está semeando. É o enxame que caracteriza o torrent.”

### 5. Assistir e salvar (45 s)

No B, aguarde 100% e clique em **Assistir**. O player abre o MP4 em uma blob local. Mostre também **Salvar**.

> “O arquivo foi remontado no navegador a partir das peças verificadas. Nada disso passou pelo servidor.”

### 6. Fechar com os resultados (60 s)

Volte ao slide de resultados. Se quiser provar o TURN:

- abra os dois lados com `?relay=1`;
- mostre o rodapé “TURN local ativo”;
- a demo continua mesmo forçando o relay local.

Feche com as limitações e a comparação com o protótipo libp2p/centralizado do trabalho original.

## Frases de segurança

- “O servidor é um ponto de encontro, não um servidor de arquivos.”
- “O tracker público só troca ofertas de conexão; os bytes vão direto.”
- “O TURN local é o plano B quando a rede da faculdade bloqueia P2P.”
- “O host precisa manter a aba aberta porque é ela que tem o arquivo.”

## Se algo falhar

| Falha | Ação rápida |
|---|---|
| Página não abre nos convidados | conferir IP/firewall; tentar o QR do painel |
| Lista de salas vazia nos convidados | mesma rede? o servidor está rodando? SSE reconecta |
| “Conectando ao enxame” | host ainda está na sala? tracker tem internet? |
| Direto não conecta | abrir `?relay=1`; se funcionar, TURN está ok |
| Vídeo não toca | usar **Salvar** e abrir no VLC; conferir codec |
| Tudo falhou | usar a gravação de backup e explicar a arquitetura |

## O que não prometer

- Não dizer que é compatível com qBittorrent/BitTorrent tradicional.
- Não dizer que o servidor guarda o filme.
- Não dizer que o download continua se a aba do host fechar.
- Não prometer arquivos de vários GB no navegador.
