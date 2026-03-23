import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { ethers } from 'ethers'
// Minimum gas für Polygon Amoy
const MIN_GAS_TIP = ethers.parseUnits("25", "gwei")
interface WalletContextType {
  address: string | null
  provider: ethers.BrowserProvider | null
  signer: ethers.Signer | null
  connect: () => Promise<void>
  disconnect: () => void
  isConnecting: boolean
  chainId: number | null
  isCorrectNetwork: boolean
}

const WalletContext = createContext<WalletContextType>({
  address: null,
  provider: null,
  signer: null,
  connect: async () => {},
  disconnect: () => {},
  isConnecting: false,
  chainId: null,
  isCorrectNetwork: false,
})

// Polygon Amoy Testnet = 80002, Polygon Mainnet = 137
const TARGET_CHAIN_ID = 80002

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null)
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null)
  const [signer, setSigner] = useState<ethers.Signer | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [chainId, setChainId] = useState<number | null>(null)

  const isCorrectNetwork = chainId === TARGET_CHAIN_ID

  useEffect(() => {
    // Auto-reconnect if previously connected
    const saved = localStorage.getItem('wbtc_wallet_connected')
    if (saved === 'true' && (window as any).ethereum) {
      connect()
    }

    // Listen for account/chain changes
    const eth = (window as any).ethereum
    if (!eth) return

    eth.on('accountsChanged', (accounts: string[]) => {
      if (accounts.length === 0) disconnect()
      else setAddress(accounts[0])
    })

    eth.on('chainChanged', (chainIdHex: string) => {
      setChainId(parseInt(chainIdHex, 16))
    })

    return () => {
      eth.removeAllListeners?.('accountsChanged')
      eth.removeAllListeners?.('chainChanged')
    }
  }, [])

  const connect = async () => {
    const eth = (window as any).ethereum
    if (!eth) {
      alert('MetaMask nicht gefunden. Bitte installiere MetaMask.')
      return
    }

    setIsConnecting(true)
    try {
      const accounts = await eth.request({ method: 'eth_requestAccounts' })
      const chainIdHex = await eth.request({ method: 'eth_chainId' })
      const prov = new ethers.BrowserProvider(eth)
      const sign = await prov.getSigner()

      setAddress(accounts[0])
      setChainId(parseInt(chainIdHex, 16))
      setProvider(prov)
      setSigner(sign)
      localStorage.setItem('wbtc_wallet_connected', 'true')
    } catch (e) {
      console.error('Connection failed', e)
    } finally {
      setIsConnecting(false)
    }
  }

  const disconnect = () => {
    setAddress(null)
    setProvider(null)
    setSigner(null)
    setChainId(null)
    localStorage.removeItem('wbtc_wallet_connected')
  }

  const switchNetwork = async () => {
    try {
      await (window as any).ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x' + TARGET_CHAIN_ID.toString(16) }],
      })
    } catch (e: any) {
      // Chain not added yet → add it
      if (e.code === 4902) {
        await (window as any).ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: '0x' + TARGET_CHAIN_ID.toString(16),
            chainName: 'Polygon Amoy Testnet',
            nativeCurrency: { name: 'MATIC', symbol: 'MATIC', decimals: 18 },
            rpcUrls: ['https://rpc-amoy.polygon.technology/'],
            blockExplorerUrls: ['https://amoy.polygonscan.com/'],
          }],
        })
      }
    }
  }

  return (
    <WalletContext.Provider value={{
      address, provider, signer, connect, disconnect,
      isConnecting, chainId, isCorrectNetwork,
    }}>
      {children}
    </WalletContext.Provider>
  )
}

export const useWallet = () => useContext(WalletContext)
