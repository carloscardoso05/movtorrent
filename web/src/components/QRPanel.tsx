import { useState } from 'react'

interface QRPanelProps {
  url: string
  compact?: boolean
}

export function QRPanel({ url, compact = false }: QRPanelProps) {
  const [copied, setCopied] = useState(false)
  const isLocal = /localhost|127\.0\.0\.1/.test(url)

  async function copyURL() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      window.prompt('Copie o endereço para abrir nos outros dispositivos:', url)
    }
  }

  return (
    <aside className={`qr-card${compact ? ' qr-card--compact' : ''}`}>
      <div className="qr-copy">
        <p className="qr-kicker">Entre pela rede</p>
        <h2>O QR abre este painel.</h2>
        <p className="qr-note">Escaneie com a câmera do celular. A sala aparece sozinha — ninguém digita código.</p>
      </div>
      <div className="qr-frame">
        <img src="/qr" width={360} height={360} alt="QR code para abrir o MovTorrent na rede local" />
      </div>
      <div className="qr-url">
        <code>{url}</code>
        <button className="button button--ghost button--small" type="button" onClick={copyURL}>
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      {isLocal && (
        <p className="inline-warning">
          Este servidor está em localhost. Para outros dispositivos entrarem, conecte o notebook ao hotspot e reinicie
          com o IP da rede.
        </p>
      )}
      <p className="qr-footnote">O arquivo fica nos navegadores. O servidor só apresenta a sala.</p>
    </aside>
  )
}
