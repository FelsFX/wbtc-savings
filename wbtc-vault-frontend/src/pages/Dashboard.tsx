import { useState } from 'react'
import { useWallet } from '../context/WalletContext'
import { useVaults, VaultData } from '../hooks/useVaults'
import CreateVaultModal from '../components/CreateVaultModal'
import VaultCard from '../components/VaultCard'
import '../styles/Dashboard.css'

export default function Dashboard() {
  const { address, connect, disconnect, isConnecting, isCorrectNetwork } = useWallet()
  const {
    vaults,
    loading,
    wbtcPrice,
    reload,
    totalUSDValue,
    totalBonus,
    activePlanCount,
    payingCount,
    finishedCount,
  } = useVaults()
  const [showCreate, setShowCreate] = useState(false)

  const fmt8 = (n: bigint, decimals = 2) =>
    (Number(n) / 1e8).toLocaleString('de-DE', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })

  const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`

  return (
    <div className="dash-root">
      {/* Background blobs */}
      <div className="blob blob-1" />
      <div className="blob blob-2" />
      <div className="blob blob-3" />

      {/* Header */}
      <header className="dash-header">
        <div className="dash-logo">
          <span className="logo-icon">₿</span>
          <span className="logo-text">WBTC<span className="logo-accent">Vault</span></span>
        </div>

        <div className="header-right">
          {address && !isCorrectNetwork && (
            <div className="network-warning">
              Falsches Netzwerk
            </div>
          )}
          {address ? (
            <div className="wallet-pill" onClick={disconnect}>
              <span className="wallet-dot" />
              {shortAddr(address)}
            </div>
          ) : (
            <button className="btn-connect" onClick={connect} disabled={isConnecting}>
              {isConnecting ? 'Verbinde…' : 'MetaMask verbinden'}
            </button>
          )}
        </div>
      </header>

      {/* Hero stats */}
      {address && (
  <section className="stats-row">
    <div className="stat-card">
      <div className="stat-label">Gesamtwert</div>
      <div className="stat-value">${fmt8(totalUSDValue)}</div>
      <div className="stat-sub">
        {wbtcPrice > 0n ? `1 WBTC = $${fmt8(wbtcPrice, 0)}` : '—'}
      </div>
    </div>
    <div className="stat-card stat-card--accent">
      <div className="stat-label">Aktive Pläne</div>
      <div className="stat-value">{activePlanCount}</div>
      <div className="stat-sub">
        {payingCount > 0 && `${payingCount} zahlen aus · `}
        {finishedCount > 0 && `${finishedCount} abgeschlossen`}
        {payingCount === 0 && finishedCount === 0 && 'Tresore on-chain'}
      </div>
    </div>
    <div className="stat-card stat-card--bonus">
      <div className="stat-label">Bonus verfügbar</div>
      <div className="stat-value">{fmt8(totalBonus, 6)} WBTC</div>
      <div className="stat-sub">aus Solidaritätspool</div>
    </div>
  </section>

      )}

      {/* Main content */}
      <main className="dash-main">
        {!address ? (
          <div className="empty-state">
            <div className="empty-icon">🔐</div>
            <h2>Verbinde deine Wallet</h2>
            <p>Schließe MetaMask an um deine WBTC-Sparpläne zu verwalten.</p>
            <button className="btn-connect btn-connect--large" onClick={connect}>
              MetaMask verbinden
            </button>
          </div>
        ) : loading ? (
          <div className="loading-state">
            <div className="spinner" />
            <p>Lade Tresore von der Blockchain…</p>
          </div>
        ) : (
          <>
            {/* Vault grid */}
            <div className="vaults-header">
              <h2 className="vaults-title">
                Meine Sparpläne
                {vaults.length > 0 && (
                  <span className="vaults-count">{vaults.length}</span>
                )}
              </h2>
              <button className="btn-create" onClick={() => setShowCreate(true)}>
                + Neuer Plan
              </button>
            </div>

            {vaults.length === 0 ? (
              <div className="empty-vaults">
                <div className="empty-vault-icon">🏦</div>
                <h3>Noch keine Sparpläne</h3>
                <p>Erstelle deinen ersten WBTC-Tresor und starte mit dem automatisierten Sparplan.</p>
                <button className="btn-create btn-create--large" onClick={() => setShowCreate(true)}>
                  Ersten Plan erstellen
                </button>
              </div>
            ) : (
              <div className="vaults-grid">
                {vaults.map(vault => (
                  <VaultCard
                    key={vault.tokenId}
                    vault={vault}
                    wbtcPrice={wbtcPrice}
                    onReload={reload}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {/* Create modal */}
      {showCreate && (
        <CreateVaultModal
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); reload() }}
        />
      )}
    </div>
  )
}
