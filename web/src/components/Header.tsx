interface HeaderProps {
  demoMode: boolean
  onToggleDemo: (value: boolean) => void
}

function ReelMark() {
  return (
    <svg className="reel-mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="13.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="16" cy="16" r="3.2" fill="currentColor" />
      <circle cx="16" cy="7.2" r="2.5" fill="currentColor" />
      <circle cx="16" cy="24.8" r="2.5" fill="currentColor" />
      <circle cx="7.2" cy="16" r="2.5" fill="currentColor" />
      <circle cx="24.8" cy="16" r="2.5" fill="currentColor" />
      <circle cx="9.8" cy="9.8" r="2.1" fill="currentColor" opacity=".55" />
      <circle cx="22.2" cy="22.2" r="2.1" fill="currentColor" opacity=".55" />
      <circle cx="22.2" cy="9.8" r="2.1" fill="currentColor" opacity=".55" />
      <circle cx="9.8" cy="22.2" r="2.1" fill="currentColor" opacity=".55" />
    </svg>
  )
}

export function Header({ demoMode, onToggleDemo }: HeaderProps) {
  return (
    <header className="topbar">
      <div className="brand" aria-label="MovTorrent">
        <ReelMark />
        <span className="brand-name">MovTorrent</span>
        <span className="brand-tag">cinema em pedaços</span>
      </div>

      <div className="topbar-actions">
        <span className="net-pill">
          <span className="live-dot" aria-hidden="true" />
          rede local
        </span>
        <label className="demo-switch" title="Limita a velocidade para a plateia acompanhar a troca de peças">
          <input
            type="checkbox"
            checked={demoMode}
            onChange={(event) => onToggleDemo(event.target.checked)}
          />
          <span className="switch-track" aria-hidden="true">
            <span className="switch-thumb" />
          </span>
          <span className="switch-label">Modo demonstração</span>
        </label>
      </div>
    </header>
  )
}
