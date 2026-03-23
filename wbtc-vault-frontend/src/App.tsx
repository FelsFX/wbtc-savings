import { useState } from 'react'
import Dashboard from './pages/Dashboard'
import { WalletProvider } from './context/WalletContext'
import './App.css'

export default function App() {
  return (
    <WalletProvider>
      <Dashboard />
    </WalletProvider>
  )
}
