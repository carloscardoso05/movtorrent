# UI do MovTorrent

Frontend em React + Vite, com WebTorrent no navegador. O build de produção vai para `dist/` e é embutido no binário Go (veja `embed.go` na raiz deste diretório).

```bash
npm ci
npm run dev     # Vite em :5173, proxy para o Go em :8080
npm test
npm run lint
npm run build   # gera dist/ (também roda scripts/copy-vendor.mjs)
```

O bundle browser do WebTorrent é copiado de `node_modules/webtorrent/dist/webtorrent.min.js` para `src/vendor/` pelo `npm run vendor` e importado como ESM. Não importe a entrada npm diretamente: o Vite externaliza `events`/`path` e o WebTorrent quebra em runtime.

Por que existe `crypto-polyfill.ts`: em `http://192.168.x.x` o navegador não expõe `crypto.subtle`, e o WebTorrent usa SHA-1 para montar/verificar peças. O fallback em JavaScript mantém a demo sem certificado HTTPS. Em localhost/HTTPS o WebCrypto nativo é usado.
