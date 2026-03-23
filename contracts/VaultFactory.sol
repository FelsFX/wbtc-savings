// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "./WBTCVault.sol";

contract VaultFactory {

    address public immutable wbtc;
    address public immutable priceFeed;
    uint256 public nextTokenId;

    struct VaultInfo {
        address vault;
        address originalOwner;
        bool    belowThreshold;
        bool    active;
    }

    mapping(uint256 => VaultInfo) public vaults;
    mapping(address => uint256)   public vaultToken;
    uint256[]                     public activeTokenIds;

    uint256 public bonusPool;
    mapping(uint256 => uint256) public claimableBonus;

    // Minimales Soulbound NFT
    mapping(uint256 => address) private _owners;
    string public name   = "WBTC Savings Plan";
    string public symbol = "WBTCSP";

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event VaultCreated(uint256 indexed tokenId, address vault, address owner);
    event BonusDistributed(uint256 totalWBTC, uint256 eligiblePlans);
    event BonusClaimed(uint256 indexed tokenId, address owner, uint256 wbtcAmount);
    event EmergencyForfeited(uint256 indexed tokenId, uint256 bonusMonths);
    event AutoPayoutExecuted(address indexed vault, uint256 tokenId);

    constructor(address _wbtc, address _priceFeed) {
        wbtc      = _wbtc;
        priceFeed = _priceFeed;
    }

    // ── Soulbound NFT ────────────────────────────────────────────────────

    function ownerOf(uint256 tokenId) public view returns (address) {
        address o = _owners[tokenId];
        require(o != address(0), "Nonexistent token");
        return o;
    }

    function balanceOf(address owner) public view returns (uint256 count) {
        for (uint256 i = 0; i < nextTokenId; i++) {
            if (_owners[i] == owner) count++;
        }
    }

    function tokenURI(uint256) public pure returns (string memory) {
        return "ipfs://bafkreifahisfpugpusomdvoa2qs6olq4crnlgja3vuriavvq3cktlkbwvi";
    }

    function supportsInterface(bytes4 interfaceId) public pure returns (bool) {
        return interfaceId == 0x80ac58cd || interfaceId == 0x01ffc9a7;
    }

    // ── Create vault ─────────────────────────────────────────────────────

    function createVault(
        uint256 thresholdUSD,
        uint256 payoutUSD,
        uint256 intervalSecs
    ) external returns (address vaultAddr, uint256 tokenId) {
        tokenId = nextTokenId++;

        WBTCVault vault = new WBTCVault(
            address(this), msg.sender, tokenId,
            wbtc, thresholdUSD, payoutUSD, intervalSecs
        );
        vaultAddr = address(vault);

        vaults[tokenId] = VaultInfo({
            vault:          vaultAddr,
            originalOwner:  msg.sender,
            belowThreshold: true,
            active:         true
        });
        vaultToken[vaultAddr] = tokenId;
        activeTokenIds.push(tokenId);

        _owners[tokenId] = msg.sender;
        emit Transfer(address(0), msg.sender, tokenId);
        emit VaultCreated(tokenId, vaultAddr, msg.sender);
    }

    // ── Chainlink Automation ─────────────────────────────────────────────

    /// @notice Chainlink prüft ob irgendein Vault eine Auszahlung braucht.
    function checkUpkeep(bytes calldata)
        external
        view
        returns (bool upkeepNeeded, bytes memory performData)
    {
        for (uint256 i = 0; i < activeTokenIds.length; i++) {
            uint256 tid = activeTokenIds[i];
            VaultInfo storage info = vaults[tid];
            if (!info.active) continue;

            WBTCVault v = WBTCVault(info.vault);
            if (v.exited() || v.finished()) continue;

            // Prüfe ob Vault Auszahlung fällig hat
            (bool needed, ) = info.vault.staticcall(
                abi.encodeWithSignature("checkUpkeep(bytes)", "")
            );
            if (needed) {
                upkeepNeeded = true;
                performData  = abi.encode(tid);
                return (true, performData);
            }
        }
        return (false, "");
    }

    /// @notice Chainlink führt Auszahlung für fällige Vaults aus.
    function performUpkeep(bytes calldata) external {
        uint256 executed = 0;

        for (uint256 i = 0; i < activeTokenIds.length; i++) {
            uint256 tid = activeTokenIds[i];
            VaultInfo storage info = vaults[tid];
            if (!info.active) continue;

            WBTCVault v = WBTCVault(info.vault);
            if (v.exited() || v.finished()) continue;

            // Versuche Auszahlung – ignoriere Fehler für einzelne Vaults
            try v.executePayout() {
                emit AutoPayoutExecuted(info.vault, tid);
                executed++;
            } catch {}
        }

        require(executed > 0, "No payouts executed");
    }

    // ── Bonus pool ───────────────────────────────────────────────────────

    function receiveBonus(uint256 wbtcAmount) external {
        uint256 tid = vaultToken[msg.sender];
        require(vaults[tid].vault == msg.sender, "Unknown vault");
        bonusPool += wbtcAmount;
        _distributeBonus(wbtcAmount);
    }

    function _distributeBonus(uint256 wbtcAmount) internal {
        uint256 totalMonths;
        uint256 count;
        for (uint256 i = 0; i < activeTokenIds.length; i++) {
            uint256 tid = activeTokenIds[i];
            VaultInfo storage info = vaults[tid];
            if (!info.active || !info.belowThreshold) continue;
            WBTCVault v = WBTCVault(info.vault);
            if (v.exited() || v.finished()) continue;
            totalMonths += v.activeMonths();
            count++;
        }
        if (totalMonths == 0 || count == 0) {
            emit BonusDistributed(wbtcAmount, 0);
            return;
        }
        for (uint256 i = 0; i < activeTokenIds.length; i++) {
            uint256 tid = activeTokenIds[i];
            VaultInfo storage info = vaults[tid];
            if (!info.active || !info.belowThreshold) continue;
            WBTCVault v = WBTCVault(info.vault);
            if (v.exited() || v.finished()) continue;
            uint256 months = v.activeMonths();
            if (months == 0) continue;
            uint256 share = (wbtcAmount * months) / totalMonths;
            claimableBonus[tid] += share;
            bonusPool -= share;
        }
        emit BonusDistributed(wbtcAmount, count);
    }

    function claimBonus(uint256 tokenId) external {
        require(ownerOf(tokenId) == msg.sender, "Not NFT owner");
        uint256 amount = claimableBonus[tokenId];
        require(amount > 0, "Nothing to claim");
        claimableBonus[tokenId] = 0;
        IERC20(wbtc).transfer(msg.sender, amount);
        emit BonusClaimed(tokenId, msg.sender, amount);
    }

    // ── Callbacks ────────────────────────────────────────────────────────

    function onEmergencyExit(uint256 tokenId, uint256 forfeitedMonths) external {
        require(vaults[tokenId].vault == msg.sender, "Unknown vault");
        vaults[tokenId].active = false;
        uint256 unclaimed = claimableBonus[tokenId];
        claimableBonus[tokenId] = 0;
        bonusPool += unclaimed;
        if (unclaimed > 0) _distributeBonus(unclaimed);
        emit EmergencyForfeited(tokenId, forfeitedMonths);
    }

    function onThresholdReached(uint256 tokenId) external {
        require(vaults[tokenId].vault == msg.sender, "Unknown vault");
        vaults[tokenId].belowThreshold = false;
    }

    // ── Price feed ───────────────────────────────────────────────────────

    function getWBTCPrice() external view returns (uint256) {
        (, int256 answer, , uint256 updatedAt, ) =
            IChainlinkFeed(priceFeed).latestRoundData();
        require(answer > 0, "Invalid price");
        require(block.timestamp - updatedAt <= 3600, "Price stale");
        return uint256(answer);
    }

    function getActiveVaultCount() external view returns (uint256) {
        return activeTokenIds.length;
    }
}
