import { useState } from 'react'
import { ethers } from 'ethers'
import { useWallet } from '../context/WalletContext'
import { VaultData } from '../hooks/useVaults'
import { VAULT_ABI, FACTORY_ABI, FACTORY_ADDRESS, ERC20_ABI, WBTC_ADDRESS } from '../contracts/abis'
import '../styles/VaultCard.css'

interface Props {
  vault: VaultData
  wbtcPrice: bigint
  onReload: () => void
}

const STATUS_LABELS: Record<string, string> = {
  accumulating: 'Sammelt',
  paying:       'Zahlt aus',
  emergency:    'Notfall aktiv',
  exited:       'Beendet',
  finished:     'Abgeschlossen',
}

const STATUS_COLORS: Record<string, string> = {
  accumulating: 'var(--c-blue)',
  paying:       'var(--c-green)',
  emergency:    'var(--c-orange)',
  exited:       'var(--c-gray)',
  finished:     'var(--c-purple)',
}

export default function VaultCard({ vault, wbtcPrice, onReload }: Props) {
  const { signer } = useWallet()
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const fmt8 = (n: bigint, d = 2) =>
    (Number(n) / 1e8).toLocaleString('de-DE', {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    })

  const fmtDuration = (secs: bigint) => {
    const s = Number(secs)
    if (s <= 0) return 'Jetzt fällig'
    const d = Math.floor(s / 86400)
    const h = Math.floor((s % 86400) / 3600)
    if (d > 0) return `${d}T ${h}h`
    return `${h}h`
  }

  const fmtInterval = (secs: bigint) => {
    const s = Number(secs)
    if (s >= 30 * 86400) return 'Monatlich'
    if (s >= 7 * 86400)  return 'Wöchentlich'
    if (s >= 86400)      return 'Täglich'
    return `${s}s`
  }

  const progress = vault.thresholdUSD > 0n
    ? Math.min(100, Number((vault.currentUSDValue * 100n) / vault.thresholdUSD))
    : 0

const GAS_OVERRIDE = {
  maxFeePerGas:         ethers.parseUnits("50", "gwei"),
  maxPriorityFeePerGas: ethers.parseUnits("30", "gwei"),
}

const tx = async (fn: () => Promise<any>) => {
  if (!signer) return
  setBusy(true)
  try {
    const txResp = await fn()
    await txResp.wait()
    onReload()
  } catch (e: any) {
    alert(e?.reason ?? e?.message ?? 'Transaktion fehlgeschlagen')
  } finally {
    setBusy(false)
  }
}
const handleDeposit = async () => {
  if (vault.payoutActive) return
  const input = prompt('WBTC-Betrag einzahlen (z.B. 0.001):')
  if (!input) return
  const amount = ethers.parseUnits(input, 8)
  await tx(async () => {
    const wbtc = new ethers.Contract(WBTC_ADDRESS, ERC20_ABI, signer!)
    const approveTx = await wbtc.approve(vault.vaultAddress, amount, GAS_OVERRIDE)
    await approveTx.wait()
    const v = new ethers.Contract(vault.vaultAddress, VAULT_ABI, signer!)
    return v.deposit(amount, GAS_OVERRIDE)
  })
}
  const handleCheckThreshold = async () => {
    await tx(async () => {
      const v = new ethers.Contract(vault.vaultAddress, VAULT_ABI, signer!)
      return v.checkThreshold()
    })
  }

  const handlePayout = async () => {
    await tx(async () => {
      const v = new ethers.Contract(vault.vaultAddress, VAULT_ABI, signer!)
      return v.executePayout(GAS_OVERRIDE)
    })
  }

  const handleClaimBonus = async () => {
    await tx(async () => {
      const f = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, signer!)
      return f.claimBonus(vault.tokenId,GAS_OVERRIDE)
    })
  }

  const handleEmergency = async () => {
    if (!confirm('⚠️ Notfall-Ausstieg starten?\n\nAlle Bonusmonate werden sofort gelöscht!\n100% WBTC wird nach 24h zurückgezahlt.')) return
    await tx(async () => {
      const v = new ethers.Contract(vault.vaultAddress, VAULT_ABI, signer!)
      return v.emergencyExit(GAS_OVERRIDE)
    })
  }

  const handleCancelEmergency = async () => {
    await tx(async () => {
      const v = new ethers.Contract(vault.vaultAddress, VAULT_ABI, signer!)
      return v.cancelEmergency(GAS_OVERRIDE)
    })
  }

  const handleExecuteEmergency = async () => {
    await tx(async () => {
      const v = new ethers.Contract(vault.vaultAddress, VAULT_ABI, signer!)
      return v.executeEmergency(GAS_OVERRIDE)
    })
  }

  const isAboveThreshold = vault.currentUSDValue >= vault.thresholdUSD

  return (
    <div className={`vault-card vault-card--${vault.status} ${expanded ? 'vault-card--expanded' : ''}`}>
      {/* Color top bar */}
      <div className="vc-top">
        <div className="vc-id">
          <span className="vc-nft">NFT #{vault.tokenId}</span>
          <span className="vc-status" style={{
            background: STATUS_COLORS[vault.status] + '22',
            color: STATUS_COLORS[vault.status]
          }}>
            {STATUS_LABELS[vault.status]}
          </span>
        </div>
        <button className="vc-expand" onClick={() => setExpanded(e => !e)}>
          {expanded ? '▲' : '▼'}
        </button>
      </div>

      {/* Main USD value */}
      <div className="vc-value">
        <span className="vc-usd">${fmt8(vault.currentUSDValue)}</span>
        <span className="vc-wbtc">{fmt8(vault.depositedWBTC, 6)} WBTC</span>
      </div>

      {/* Phase indicator */}
      {!vault.payoutActive && !vault.exited && (
        <div className="vc-phase-label vc-phase-label--accumulating">
          Phase 1 – Einzahlungen aktiv
        </div>
      )}
      {vault.payoutActive && !vault.exited && (
        <div className="vc-phase-label vc-phase-label--paying">
          Phase 2 – Auszahlungen laufen · keine Einzahlungen mehr
        </div>
      )}

      {/* Progress bar (only in accumulation phase) */}
      {!vault.payoutActive && (
        <div className="vc-progress-wrap">
          <div className="vc-progress-track">
            <div
              className="vc-progress-fill"
              style={{ width: `${progress}%`, background: STATUS_COLORS[vault.status] }}
            />
          </div>
          <div className="vc-progress-labels">
            <span>{progress.toFixed(0)}% von Schwellenwert</span>
            <span>${fmt8(vault.thresholdUSD, 0)}</span>
          </div>
          {/* Alert if threshold reachable by price but not yet triggered */}
          {isAboveThreshold && !vault.payoutActive && (
            <div className="vc-threshold-alert">
              ✅ Schwellenwert erreicht durch Kurssteigerung!
            </div>
          )}
        </div>
      )}

      {/* Payout progress (in payout phase) */}
      {vault.payoutActive && vault.payoutsRemaining !== undefined && (
        <div className="vc-payout-info">
          <div className="vc-payout-row">
            <span>Verbleibende Auszahlungen</span>
            <span className="vc-payout-count">{vault.payoutsRemaining.toString()}×</span>
          </div>
          <div className="vc-payout-row">
            <span>Nächste Auszahlung</span>
            <span>{fmtDuration(vault.secondsUntilPayout)}</span>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="vc-stats">
        <div className="vc-stat">
          <div className="vc-stat-label">Aktive Monate</div>
          <div className="vc-stat-value">{vault.activeMonths.toString()}</div>
        </div>
        <div className="vc-stat">
          <div className="vc-stat-label">Auszahlung</div>
          <div className="vc-stat-value">${fmt8(vault.payoutUSD, 0)}</div>
        </div>
        <div className="vc-stat">
          <div className="vc-stat-label">Intervall</div>
          <div className="vc-stat-value">{fmtInterval(vault.intervalSeconds)}</div>
        </div>
        <div className="vc-stat">
          <div className="vc-stat-label">Schwelle</div>
          <div className="vc-stat-value">${fmt8(vault.thresholdUSD, 0)}</div>
        </div>
      </div>

      {/* Bonus */}
      {vault.claimableBonus > 0n && (
        <div className="vc-bonus">
          <span>🎁 Bonus: {fmt8(vault.claimableBonus, 6)} WBTC</span>
          <button className="btn-mini btn-mini--gold" onClick={handleClaimBonus} disabled={busy}>
            Abheben
          </button>
        </div>
      )}

      {/* Expanded actions */}
      {expanded && (
        <div className="vc-actions">
          {!vault.exited && !vault.emergencyPending && !vault.payoutActive && (
            <>
              <button className="btn-action btn-action--primary" onClick={handleDeposit} disabled={busy}>
                WBTC einzahlen
              </button>
              {isAboveThreshold && (
                <button className="btn-action btn-action--green" onClick={handleCheckThreshold} disabled={busy}>
                  Auszahlungsphase starten
                </button>
              )}
            </>
          )}

          {vault.payoutActive && !vault.exited && !vault.emergencyPending && (
            <button
              className="btn-action btn-action--green"
              onClick={handlePayout}
              disabled={busy || vault.secondsUntilPayout > 0n}
            >
              {vault.secondsUntilPayout === 0n
                ? 'Auszahlung auslösen'
                : `Auszahlung in ${fmtDuration(vault.secondsUntilPayout)}`}
            </button>
          )}

          {!vault.exited && !vault.emergencyPending && (
            <button className="btn-action btn-action--danger" onClick={handleEmergency} disabled={busy}>
              Notfall-Ausstieg
            </button>
          )}

          {vault.emergencyPending && (
            <>
              <div className="vc-emergency-notice">
                ⏳ Notfall aktiv – Ausführung in 24h möglich. Bonusmonate bereits gelöscht.
              </div>
              <button className="btn-action btn-action--warning" onClick={handleCancelEmergency} disabled={busy}>
                Notfall abbrechen (Bonusmonate bleiben bei 0)
              </button>
              <button className="btn-action btn-action--danger" onClick={handleExecuteEmergency} disabled={busy}>
                Jetzt ausführen
              </button>
            </>
          )}

          <div className="vc-address">
            Tresor: <a
              href={`https://amoy.polygonscan.com/address/${vault.vaultAddress}`}
              target="_blank" 
              rel="noopener noreferrer"
            >
              {vault.vaultAddress.slice(0, 10)}…{vault.vaultAddress.slice(-6)}
            </a>
          </div>
        </div>
      )}

      {busy && <div className="vc-busy">Transaktion läuft…</div>}
    </div>
  )
}
