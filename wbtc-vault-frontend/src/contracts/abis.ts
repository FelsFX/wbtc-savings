// ── Contract Addresses ────────────────────────────────────────────────
// Update these after deploying to Polygon Amoy testnet
export const FACTORY_ADDRESS = '0x0D2Aa48094B1Bae8bAFE24714008fB09F05b5472'
export const WBTC_ADDRESS    = '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6'
// ── VaultFactory ABI (relevant functions only) ────────────────────────
export const FACTORY_ABI = [
  'function createVault(uint256 thresholdUSD, uint256 payoutUSD, uint256 intervalSecs) external returns (address, uint256)',
  'function vaults(uint256 tokenId) external view returns (address vault, address originalOwner, bool belowThreshold, bool active)',
  'function nextTokenId() external view returns (uint256)',
  'function ownerOf(uint256 tokenId) external view returns (address)',
  'function claimableBonus(uint256 tokenId) external view returns (uint256)',
  'function claimBonus(uint256 tokenId) external',
  'function getWBTCPrice() external view returns (uint256)',
  'function tokenURI(uint256 tokenId) external view returns (string)',
  'event VaultCreated(uint256 indexed tokenId, address vault, address owner)',
]

// ── WBTCVault ABI (relevant functions only) ───────────────────────────
export const VAULT_ABI = [
  'function deposit(uint256 wbtcAmount) external',
  'function executePayout() external',
  'function emergencyExit() external',
  'function cancelEmergency() external',
  'function executeEmergency() external',
  'function payoutActive() external view returns (bool)',
  'function activeMonths() external view returns (uint256)',
  'function depositedWBTC() external view returns (uint256)',
  'function thresholdUSD() external view returns (uint256)',
  'function payoutUSD() external view returns (uint256)',
  'function intervalSeconds() external view returns (uint256)',
  'function emergencyPending() external view returns (bool)',
  'function emergencyRequestedAt() external view returns (uint256)',
  'function exited() external view returns (bool)',
  'function secondsUntilPayout() external view returns (uint256)',
  'function currentUSDValue() external view returns (uint256)',
  'function owner() external view returns (address)',
  'function currentBalance() external view returns (uint256)',
  'function payoutsRemaining() external view returns (uint256)',
  'function thresholdProgress() external view returns (uint256)',
  'function totalPayouts() external view returns (uint256)',
  'function finished() external view returns (bool)',
  'function emergencyExecutable() external view returns (bool)',
  'function phase() external view returns (string)',
  'function checkThreshold() external',

]

// ── ERC-20 WBTC ABI ───────────────────────────────────────────────────
export const ERC20_ABI = [
  'function approve(address spender, uint256 amount) external returns (bool)',
  'function allowance(address owner, address spender) external view returns (uint256)',
  'function balanceOf(address account) external view returns (uint256)',
  'function decimals() external view returns (uint8)',
]
