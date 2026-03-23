import { useState } from 'react'
import { ethers } from 'ethers'
import { useWallet } from '../context/WalletContext'
import { FACTORY_ADDRESS, FACTORY_ABI } from '../contracts/abis'
import '../styles/Modal.css'

interface Props {
  onClose: () => void
  onCreated: () => void
}

const INTERVALS = [
  { label: 'Minütlich (Demo)', value: 60 },
  { label: 'Wöchentlich', value: 7 * 86400 },
  { label: 'Monatlich',  value: 30 * 86400 },
]

export default function CreateVaultModal({ onClose, onCreated }: Props) {
  const { signer } = useWallet()
  const [thresholdUSD, setThresholdUSD] = useState('')
  const [payoutUSD, setPayoutUSD] = useState('')
  const [interval, setInterval] = useState(30 * 86400)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const valid = thresholdUSD && payoutUSD &&
    parseFloat(payoutUSD) > 0 &&
    parseFloat(thresholdUSD) > 0 &&
    parseFloat(payoutUSD) <= parseFloat(thresholdUSD)

  const handleCreate = async () => {
    if (!signer || !valid) return
    setBusy(true)
    setError('')
    try {
      const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, signer)
      const threshold = BigInt(Math.round(parseFloat(thresholdUSD) * 1e8))
      const payout    = BigInt(Math.round(parseFloat(payoutUSD)    * 1e8))
const GAS_OVERRIDE = {
  maxFeePerGas:         ethers.parseUnits("50", "gwei"),
  maxPriorityFeePerGas: ethers.parseUnits("30", "gwei"),
}
      const tx = await factory.createVault(threshold, payout, interval, GAS_OVERRIDE)
      await tx.wait()
      onCreated()
    } catch (e: any) {
      setError(e?.reason ?? e?.message ?? 'Fehler beim Erstellen')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>Neuen Sparplan erstellen</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <div className="form-field">
            <label>Schwellenwert (USD)</label>
            <div className="input-wrap">
              <span className="input-prefix">$</span>
              <input
                type="number"
                placeholder="5000"
                value={thresholdUSD}
                onChange={e => setThresholdUSD(e.target.value)}
                min="1"
              />
            </div>
            <p className="field-hint">Ab diesem USD-Wert starten die Auszahlungen</p>
          </div>

          <div className="form-field">
            <label>Auszahlungsbetrag (USD)</label>
            <div className="input-wrap">
              <span className="input-prefix">$</span>
              <input
                type="number"
                placeholder="100"
                value={payoutUSD}
                onChange={e => setPayoutUSD(e.target.value)}
                min="1"
                max={thresholdUSD || undefined}
              />
            </div>
            <p className="field-hint">Pro Intervall in USD – wird live in WBTC umgerechnet</p>
          </div>

          <div className="form-field">
            <label>Auszahlungsintervall</label>
            <div className="interval-pills">
              {INTERVALS.map(i => (
                <button
                  key={i.value}
                  className={`interval-pill ${interval === i.value ? 'interval-pill--active' : ''}`}
                  onClick={() => setInterval(i.value)}
                >
                  {i.label}
                </button>
              ))}
            </div>
          </div>

          {thresholdUSD && payoutUSD && parseFloat(payoutUSD) > 0 && (
            <div className="modal-summary">
              <div className="summary-row">
                <span>Schwellenwert</span>
                <span>${parseFloat(thresholdUSD).toLocaleString('de-DE')}</span>
              </div>
              <div className="summary-row">
                <span>Auszahlung</span>
                <span>${parseFloat(payoutUSD).toLocaleString('de-DE')} / {INTERVALS.find(i => i.value === interval)?.label}</span>
              </div>
              <div className="summary-row">
                <span>Gesamtdauer (ca.)</span>
                <span>
                  {parseFloat(payoutUSD) > 0
                    ? `${Math.ceil(parseFloat(thresholdUSD) / parseFloat(payoutUSD))} Intervalle`
                    : '—'}
                </span>
              </div>
              <div className="summary-row summary-row--note">
                <span>1% jeder Auszahlung → Solidaritätspool</span>
              </div>
            </div>
          )}

          {error && <div className="modal-error">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </button>
          <button
            className="btn-primary"
            onClick={handleCreate}
            disabled={!valid || busy}
          >
            {busy ? 'Wird erstellt…' : 'Tresor erstellen + NFT minten'}
          </button>
        </div>
      </div>
    </div>
  )
}
