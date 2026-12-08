# Apresentação do MovTorrent

Roteiro de 5 a 7 minutos para a demo ao vivo. O objetivo é mostrar três coisas: o **host cria a sala**, os **clientes entram sem código** e **os próprios clientes semeiam peças entre si**. O **mapa de peças colorido pela fonte real** é a evidência visual de que os clientes trocam dados diretamente.

## Antes de entrar na sala

- Notebook servidor carregado, na mesma rede dos convidados, com `bin\movtorrent.exe` rodando.
- Hotspot com internet (o tracker público é só sinalização).
- Firewall liberado para o executável em redes privadas.
- Aba do host aberta e visível; desative a suspensão do notebook. A sala expira em **120 s** sem heartbeat do host.
- VPN desligada, para não roubar o IP da rede.
- Clipe MP4 H.264/AAC de **30–50 MB** (Creative Commons). Se a rede permitir, use um pouco maior para a demo durar mais.
- Dois dispositivos convidados carregados. Um terceiro ajuda a provar o compartilhamento.
- Plano B: gravação de 1 minuto da demo (com o mapa de peças visível) e um travel router/hotspot do notebook.

Não há limite artificial de velocidade: o app roda na velocidade real da rede. O mapa mostra de qual peer cada navegador recebeu as peças, então não é preciso segurar a velocidade para a plateia acompanhar.

## Slides (sugestão)

1. **Problema:** compartilhar um filme na sala sem depender de nuvem e sem cada um baixar uma cópia do servidor.
2. **Arquitetura:** servidor Go só apresenta salas/QR/TURN; o arquivo vai de navegador para navegador via WebTorrent/WebRTC, em malha direta.
3. **Demo ao vivo:** o mapa de peças colorido mostra de quais peers cada cliente recebeu as peças.
4. **Resultados:** o benchmark Go do trabalho original (centralizado × P2P direto) e os números da sessão WebTorrent.
5. **Limitações e conclusão:** host precisa manter a aba aberta; WebRTC não conversa com BitTorrent tradicional; TURN local cobre redes restritivas.

## Roteiro da demo

### 1. Abrir o painel (30 s)

Rode o servidor e mostre o QR na tela. Diga:

> “O servidor não guarda o filme. Ele só apresenta a sala e ajuda os navegadores a se encontrarem. O QR abre este painel em qualquer dispositivo da rede.”

Peça para dois ou três dispositivos abrirem o endereço. A lista de salas está vazia e atualiza sozinha.

### 2. Criar a sala (60 s)

No notebook host, escolha o clipe e clique em **Criar sala**. A sala recebe o nome do arquivo; não há campo de nome/título. Mostre:

- a sala aparecendo na lista dos outros dispositivos;
- o mapa de peças cheio no host, com as peças locais em cor neutra e “Neste dispositivo” na legenda;
- o QR no painel da sala;
- o status “Semeando”.

> “Aqui o navegador criou as peças e o identificador do torrent. O servidor recebeu só nome, tamanho e hash. O arquivo continua neste notebook. A sala expira em 120 segundos sem o heartbeat do host, então esta aba fica aberta.”

### 3. Entrar com o dispositivo B (60 s)

Abra a sala no B. O mapa de peças começa a encher. Explique a legenda:

- cada célula é uma peça;
- a cor indica o **peer que mais enviou bytes daquela peça**;
- a legenda mostra cor + label do par + quantidade de peças recebidas daquele par;
- cada peça tem tooltip com a fonte dominante.

Se só houver uma cor, é porque até aqui todas as peças vieram de uma única fonte (o host, neste momento).

> “O B está baixando do host, e cada peça que chega já pode ser enviada para os próximos. O WebTorrent conecta os navegadores diretamente; o host não repassa os dados, ele só tem o arquivo completo.”

### 4. Entrar com o C no meio do download (90 s)

Quando o B estiver em ~40%, abra a sala no C. Mostre no **mapa do C**:

- **duas ou mais cores** nas peças já recebidas;
- a legenda com peças recebidas do **host** e de **B**;
- os tooltips das peças indicando a fonte dominante de cada uma.

Esse é o momento principal:

> “O C não está baixando só do host. O B, que ainda nem terminou, já está semeando. O mapa mostra peças recebidas dos dois: é a prova de que o B enviou direto para o C. O host não repassa os dados; ele é apenas mais um peer na malha.”

Se o mapa do C mostrar só uma cor naquele instante, não é falha: significa que todas as peças recebidas até ali vieram de uma única fonte. Explique isso e aguarde mais alguns segundos, ou destaque a legenda assim que a segunda fonte aparecer.

### 5. Assistir e salvar (45 s)

No B, aguarde 100% e clique em **Assistir**. O player abre o MP4 em uma blob local. Mostre também **Salvar**.

> “O arquivo foi remontado no navegador a partir das peças verificadas. Nada disso passou pelo servidor.”

### 6. Fechar com os resultados (60 s)

Volte ao slide de resultados. Se quiser provar o TURN:

- abra os dois lados com `?relay=1`;
- mostre o rodapé “TURN local ativo”;
- confirme no mapa que as peças continuam chegando: em `?relay=1` o TURN pode retransmitir como fallback de rede, mas o caminho normal é direto entre os navegadores.

Feche com as limitações e a comparação com o protótipo libp2p/centralizado do trabalho original.

## Frases de segurança

- “O servidor é um ponto de encontro, não um servidor de arquivos.”
- “O tracker público só troca ofertas de conexão; os bytes vão direto.”
- “O TURN local é o plano B quando a rede da faculdade bloqueia P2P; ele não é o caminho normal.”
- “O host precisa manter a aba aberta porque é ela que tem o arquivo; a sala expira em 120 s sem heartbeat.”
- “O host não repassa os dados: ele é apenas um peer que tem o arquivo completo.”
- “A cor de cada peça indica o par que mais enviou bytes daquela peça para este navegador.”
- “O mapa é por navegador: mostra quem contribuiu para aquele dispositivo, não o enxame inteiro.”

## Se algo falhar

| Falha | Ação rápida |
|---|---|
| Página não abre nos convidados | conferir IP/firewall; tentar o QR do painel |
| Lista de salas vazia nos convidados | mesma rede? o servidor está rodando? SSE reconecta |
| “Conectando ao enxame” | host ainda está na sala? tracker tem internet? |
| Direto não conecta | abrir `?relay=1`; se funcionar, TURN está ok |
| Mapa do C com uma cor só | todas as peças recebidas até agora vieram de uma fonte; aguardar B semear e a conexão B↔C |
| Peças escuras ou cinzas | faltando ou origem desconhecida; aguardar o download |
| Vídeo não toca | usar **Salvar** e abrir no VLC; conferir codec |
| Tudo falhou | usar a gravação de backup e explicar a arquitetura |

## O que não prometer

- Não dizer que é compatível com qBittorrent/BitTorrent tradicional.
- Não dizer que o servidor guarda o filme.
- Não dizer que o download continua se a aba do host fechar.
- Não prometer arquivos de vários GB no navegador.
- Não dizer que o host repassa os dados para os clientes: a malha é direta entre os navegadores.
- Não dizer que a cor é fixa: ela reflete o peer que mais enviou bytes da peça até o momento.
- Não prometer uma velocidade específica: o desempenho depende da rede e do TURN.
