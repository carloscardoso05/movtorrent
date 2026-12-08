import { useEffect } from 'react'

interface PlayerDialogProps {
  url: string
  title: string
  fileName: string
  onClose: () => void
  onDownload: () => void
}

export function PlayerDialog({ url, title, fileName, onClose, onDownload }: PlayerDialogProps) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="player-overlay" role="presentation" onMouseDown={onClose}>
      <div
        className="player-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="player-head">
          <div>
            <p className="player-kicker">Sessão aberta</p>
            <h2 id="player-title">{title}</h2>
            <p className="player-file">{fileName}</p>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Fechar player">
            ×
          </button>
        </div>
        <video className="player-video" src={url} controls autoPlay playsInline>
          Seu navegador não consegue reproduzir este arquivo. Use o botão de salvar.
        </video>
        <div className="player-actions">
          <button className="button button--primary" type="button" onClick={onDownload}>
            Salvar no dispositivo
          </button>
          <button className="button button--ghost" type="button" onClick={onClose}>
            Voltar para a sala
          </button>
        </div>
      </div>
    </div>
  )
}
