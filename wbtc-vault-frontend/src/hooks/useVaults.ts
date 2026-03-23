import { useState, useEffect, useCallback } from 'react'
import { ethers } from 'ethers'
import { useWallet } from '../context/WalletContext'
import { FACTORY_ADDRESS, FACTORY_ABI, VAULT_ABI } from '../contracts/abis'

export interface VaultData {
  tokenId: number
  vaultAddress: string
  // Balances
  depositedWBTC: bigint
  currentUSDValue: bigint
  currentBalance: bigint
  // Plan parameters
  thresholdUSD: bigint
  payoutUSD: bigint
  intervalSeconds: bigint
  // Phase 1
  payoutActive: boolean
  activeMonths: bigint
  thresholdProgress: bigint        // 0-100
  // Phase 2
  payoutsRemaining: bigint
  secondsUntilPayout: bigint
  totalPayouts: bigint
  finished: boolean
  // Emergency
  emergencyPending: boolean
  emergencyRequestedAt: bigint
  emergencyExecutable: boolean
  exited: boolean
  // Bonus
  claimableBonus: bigint
  // Derived status
  status: 'accumulating' | 'paying' | 'emergency' | 'exited' | 'finished'
}

export function useVaults() {
  const { provider, address } = useWallet()
  const [vaults, setVaults] = useState<VaultData[]>([])
  const [loading, setLoading] = useState(false)
  const [wbtcPrice, setWbtcPrice] = useState<bigint>(0n)
  const [error, setError] = useState<string | null>(null)

  const loadVaults = useCallback(async () => {
    if (!provider || !address) {
      setVaults([])
      return
    }
    setLoading(true)
    setError(null)

    try {
      const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, provider)

      // Load WBTC price first
      try {
        const price = await factory.getWBTCPrice()
        setWbtcPrice(price)
      } catch {}

      const totalTokens = await factory.nextTokenId()
      const userVaults: VaultData[] = []

      for (let i = 0; i < Number(totalTokens); i++) {
        try {
          // Check NFT ownership
          const nftOwner = await factory.ownerOf(i)
          if (nftOwner.toLowerCase() !== address.toLowerCase()) continue

          const vaultInfo = await factory.vaults(i)

          const vault = new ethers.Contract(vaultInfo.vault, VAULT_ABI, provider)

          // Load all vault data in parallel
          const [
            depositedWBTC,
            currentUSDValue,
            currentBalance,
            thresholdUSD,
            payoutUSD,
            intervalSeconds,
            payoutActive,
            activeMonths,
            thresholdProgress,
            payoutsRemaining,
            secondsUntilPayout,
            totalPayouts,
            finished,
            emergencyPending,
            emergencyRequestedAt,
            emergencyExecutable,
            exited,
            claimableBonus,
          ] = await Promise.all([
            vault.depositedWBTC(),
            vault.currentUSDValue().catch(() => 0n),
            vault.currentBalance().catch(() => 0n),
            vault.thresholdUSD(),
            vault.payoutUSD(),
            vault.intervalSeconds(),
            vault.payoutActive(),
            vault.activeMonths(),
            vault.thresholdProgress().catch(() => 0n),
            vault.payoutsRemaining().catch(() => 0n),
            vault.secondsUntilPayout().catch(() => BigInt(2**53 - 1)),
            vault.totalPayouts().catch(() => 0n),
            vault.finished().catch(() => false),
            vault.emergencyPending(),
            vault.emergencyRequestedAt(),
            vault.emergencyExecutable().catch(() => false),
            vault.exited(),
            factory.claimableBonus(i),
          ])

          // Derive status
          const status: VaultData['status'] = exited
            ? 'exited'
            : finished
              ? 'finished'
              : emergencyPending
                ? 'emergency'
                : payoutActive
                  ? 'paying'
                  : 'accumulating'

          userVaults.push({
            tokenId: i,
            vaultAddress: vaultInfo.vault,
            depositedWBTC,
            currentUSDValue,
            currentBalance,
            thresholdUSD,
            payoutUSD,
            intervalSeconds,
            payoutActive,
            activeMonths,
            thresholdProgress,
            payoutsRemaining,
            secondsUntilPayout,
            totalPayouts,
            finished,
            emergencyPending,
            emergencyRequestedAt,
            emergencyExecutable,
            exited,
            claimableBonus,
            status,
          })
        } catch (e) {
          console.warn(`Vault ${i} konnte nicht geladen werden:`, e)
        }
      }

      setVaults(userVaults)
    } catch (e: any) {
      console.error('Fehler beim Laden der Vaults:', e)
      setError(e?.message ?? 'Unbekannter Fehler')
    } finally {
      setLoading(false)
    }
  }, [provider, address])

  // Auto-reload on wallet change
  useEffect(() => {
    loadVaults()
  }, [loadVaults])

  // Auto-refresh every 30 seconds
  useEffect(() => {
    if (!provider || !address) return
    const interval = setInterval(loadVaults, 30_000)
    return () => clearInterval(interval)
  }, [provider, address, loadVaults])
// Auto-payout: prüfe jede Minute ob Auszahlung fällig
useEffect(() => {
  if (!provider || !address) return
  
  const autoPayout = setInterval(async () => {
    for (const vault of vaults) {
      if (!vault.payoutActive || vault.finished || vault.exited) continue
      if (vault.secondsUntilPayout > 0n) continue
      
      try {
        const signer = await provider.getSigner()
        const v = new ethers.Contract(vault.vaultAddress, VAULT_ABI, signer)
        const tx = await v.executePayout({
          maxFeePerGas:         ethers.parseUnits("50", "gwei"),
          maxPriorityFeePerGas: ethers.parseUnits("30", "gwei"),
        })
        await tx.wait()
        console.log(`Auto-Auszahlung für Vault ${vault.tokenId} ausgeführt`)
        loadVaults()
      } catch (e) {
        console.warn(`Auto-Auszahlung fehlgeschlagen für Vault ${vault.tokenId}:`, e)
      }
    }
  }, 60_000) // jede Minute prüfen

  return () => clearInterval(autoPayout)
}, [vaults, provider, address])
  // Summary stats
  const totalUSDValue   = vaults.reduce((s, v) => s + v.currentUSDValue, 0n)
  const totalBonus      = vaults.reduce((s, v) => s + v.claimableBonus,  0n)
  const activePlanCount = vaults.filter(v => v.status !== 'exited' && v.status !== 'finished').length
  const payingCount     = vaults.filter(v => v.status === 'paying').length
  const finishedCount   = vaults.filter(v => v.status === 'finished').length

  return {
    vaults,
    loading,
    error,
    wbtcPrice,
    reload: loadVaults,
    // Summary
    totalUSDValue,
    totalBonus,
    activePlanCount,
    payingCount,
    finishedCount,
  }
}
