// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface IChainlinkFeed {
    function latestRoundData()
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );
}

interface IVaultFactory {
    function onEmergencyExit(uint256 tokenId, uint256 forfeitedBonusMonths) external;
    function onThresholdReached(uint256 tokenId) external;
    function getWBTCPrice() external view returns (uint256);
}

/// @title WBTCVault with Chainlink Automation
contract WBTCVault {

    // ── State ────────────────────────────────────────────────────────────

    address public immutable factory;
    address public immutable owner;
    uint256 public immutable tokenId;
    address public immutable wbtc;

    uint256 public immutable thresholdUSD;
    uint256 public immutable payoutUSD;
    uint256 public immutable intervalSeconds;

    bool    public payoutActive;
    bool    public finished;

    uint256 public depositedWBTC;
    uint256 public startedAt;
    uint256 public activeMonths;
    uint256 public lastMonthUpdate;

    uint256 public lastPayoutAt;
    uint256 public totalPayouts;

    bool    public emergencyPending;
    uint256 public emergencyRequestedAt;
    uint256 public constant EMERGENCY_DELAY = 24 hours;
    bool    public exited;

    // ── Events ───────────────────────────────────────────────────────────

    event Deposited(address indexed by, uint256 wbtcAmount, uint256 totalUSDValue);
    event ThresholdReached(uint256 usdValue, uint256 wbtcBalance, bool byPriceAppreciation);
    event PayoutExecuted(uint256 wbtcToOwner, uint256 wbtcToPool, uint256 usdEquiv, uint256 remaining);
    event PlanFinished(uint256 totalPayouts);
    event EmergencyRequested(uint256 executeAfter);
    event EmergencyCancelled();
    event EmergencyExecuted(uint256 wbtcReturned);

    // ── Modifiers ────────────────────────────────────────────────────────

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    modifier notExited() {
        require(!exited, "Vault closed");
        require(!finished, "Plan finished");
        _;
    }

    // ── Constructor ──────────────────────────────────────────────────────

    constructor(
        address _factory,
        address _owner,
        uint256 _tokenId,
        address _wbtc,
        uint256 _thresholdUSD,
        uint256 _payoutUSD,
        uint256 _intervalSeconds
    ) {
        require(_thresholdUSD > 0, "Threshold must be > 0");
        require(_payoutUSD > 0 && _payoutUSD <= _thresholdUSD, "Invalid payout");
        require(_intervalSeconds >= 1 minutes, "Interval too short");

        factory         = _factory;
        owner           = _owner;
        tokenId         = _tokenId;
        wbtc            = _wbtc;
        thresholdUSD    = _thresholdUSD;
        payoutUSD       = _payoutUSD;
        intervalSeconds = _intervalSeconds;
    }

    // ── Chainlink Automation ─────────────────────────────────────────────

    /// @notice Chainlink Automation prüft ob Auszahlung fällig ist.
    function checkUpkeep(bytes calldata)
    external
    view
    returns (bool upkeepNeeded, bytes memory performData)
    {
    upkeepNeeded = _payoutDue();
    performData  = "";
    }

    /// @notice Chainlink Automation führt Auszahlung automatisch aus.
    function performUpkeep(bytes calldata) external {
        require(_payoutDue(), "Upkeep not needed");
        _executePayout();
    }

    function _payoutDue() internal view returns (bool) {
        return payoutActive
            && !finished
            && !exited
            && !emergencyPending
            && block.timestamp >= lastPayoutAt + intervalSeconds
            && IERC20(wbtc).balanceOf(address(this)) > 0;
    }

    // ── Deposit ──────────────────────────────────────────────────────────

    function deposit(uint256 wbtcAmount) external onlyOwner notExited {
        require(!emergencyPending, "Emergency pending");
        require(!payoutActive, "Deposits locked: payout phase active");
        require(wbtcAmount > 0, "Amount must be > 0");

        IERC20(wbtc).transferFrom(msg.sender, address(this), wbtcAmount);
        depositedWBTC += wbtcAmount;

        if (startedAt == 0) {
            startedAt       = block.timestamp;
            lastMonthUpdate = block.timestamp;
        }

        _tickMonths();

        uint256 usdValue = _wbtcToUSD(IERC20(wbtc).balanceOf(address(this)));
        emit Deposited(msg.sender, wbtcAmount, usdValue);

        if (usdValue >= thresholdUSD) {
            _activatePayout(usdValue, false);
        }
    }

    // ── Threshold check ──────────────────────────────────────────────────

    function checkThreshold() external notExited {
        require(!payoutActive, "Already in payout phase");
        require(startedAt > 0, "No deposits yet");
        _tickMonths();
        uint256 balance  = IERC20(wbtc).balanceOf(address(this));
        uint256 usdValue = _wbtcToUSD(balance);
        require(usdValue >= thresholdUSD, "Threshold not reached yet");
        _activatePayout(usdValue, true);
    }

    function _activatePayout(uint256 usdValue, bool byPriceAppreciation) internal {
        payoutActive = true;
        lastPayoutAt = block.timestamp;
        IVaultFactory(factory).onThresholdReached(tokenId);
        emit ThresholdReached(usdValue, IERC20(wbtc).balanceOf(address(this)), byPriceAppreciation);
    }

    // ── Payout ───────────────────────────────────────────────────────────

    /// @notice Manuell aufrufbar – oder automatisch via Chainlink.
    function executePayout() external notExited {
        require(payoutActive, "Not in payout phase");
        require(!emergencyPending, "Emergency pending");
        require(block.timestamp >= lastPayoutAt + intervalSeconds, "Too early");
        _executePayout();
    }

    function _executePayout() internal {
        _tickMonths();

        uint256 price     = IVaultFactory(factory).getWBTCPrice();
        uint256 totalWBTC = _usdToWBTC(payoutUSD, price);
        uint256 balance   = IERC20(wbtc).balanceOf(address(this));

        if (balance < totalWBTC) {
            if (balance > 0) IERC20(wbtc).transfer(owner, balance);
            finished = true;
            emit PlanFinished(totalPayouts);
            return;
        }

        uint256 poolWBTC  = totalWBTC / 100;
        uint256 ownerWBTC = totalWBTC - poolWBTC;

        lastPayoutAt = block.timestamp;
        totalPayouts++;

        IERC20(wbtc).transfer(owner, ownerWBTC);
        IERC20(wbtc).transfer(factory, poolWBTC);

        uint256 remaining = IERC20(wbtc).balanceOf(address(this));
        emit PayoutExecuted(ownerWBTC, poolWBTC, payoutUSD, remaining);

        uint256 nextPayout = _usdToWBTC(payoutUSD, price);
        if (remaining < nextPayout / 2) {
            if (remaining > 0) IERC20(wbtc).transfer(owner, remaining);
            finished = true;
            emit PlanFinished(totalPayouts);
        }
    }

    // ── Emergency ────────────────────────────────────────────────────────

    function emergencyExit() external onlyOwner {
        require(!exited && !finished, "Already closed");
        require(!emergencyPending, "Already pending");
        _tickMonths();
        uint256 forfeit  = activeMonths;
        activeMonths     = 0;
        lastMonthUpdate  = block.timestamp;
        emergencyPending     = true;
        emergencyRequestedAt = block.timestamp;
        IVaultFactory(factory).onEmergencyExit(tokenId, forfeit);
        emit EmergencyRequested(block.timestamp + EMERGENCY_DELAY);
    }

    function cancelEmergency() external onlyOwner {
        require(emergencyPending, "No emergency pending");
        require(block.timestamp < emergencyRequestedAt + EMERGENCY_DELAY, "Too late");
        emergencyPending = false;
        emit EmergencyCancelled();
    }

    function executeEmergency() external onlyOwner {
        require(emergencyPending, "No emergency pending");
        require(block.timestamp >= emergencyRequestedAt + EMERGENCY_DELAY, "Timelock active");
        exited           = true;
        emergencyPending = false;
        uint256 balance  = IERC20(wbtc).balanceOf(address(this));
        if (balance > 0) IERC20(wbtc).transfer(owner, balance);
        emit EmergencyExecuted(balance);
    }

    // ── View helpers ─────────────────────────────────────────────────────

    function currentUSDValue() external view returns (uint256) {
        return _wbtcToUSD(IERC20(wbtc).balanceOf(address(this)));
    }

    function currentBalance() external view returns (uint256) {
        return IERC20(wbtc).balanceOf(address(this));
    }

    function payoutsRemaining() external view returns (uint256) {
        if (!payoutActive || finished) return 0;
        uint256 price  = IVaultFactory(factory).getWBTCPrice();
        uint256 perPay = _usdToWBTC(payoutUSD, price);
        if (perPay == 0) return 0;
        return IERC20(wbtc).balanceOf(address(this)) / perPay;
    }

    function secondsUntilPayout() external view returns (uint256) {
        if (!payoutActive || finished) return type(uint256).max;
        uint256 next = lastPayoutAt + intervalSeconds;
        if (block.timestamp >= next) return 0;
        return next - block.timestamp;
    }

    function thresholdProgress() external view returns (uint256) {
        uint256 usd = _wbtcToUSD(IERC20(wbtc).balanceOf(address(this)));
        if (usd >= thresholdUSD) return 100;
        return (usd * 100) / thresholdUSD;
    }

    function emergencyExecutable() external view returns (bool) {
        return emergencyPending &&
               block.timestamp >= emergencyRequestedAt + EMERGENCY_DELAY;
    }

    function phase() external view returns (string memory) {
        if (exited)           return "exited";
        if (finished)         return "finished";
        if (emergencyPending) return "emergency";
        if (payoutActive)     return "paying";
        return "accumulating";
    }

    // ── Internal ─────────────────────────────────────────────────────────

    function _tickMonths() internal {
        if (lastMonthUpdate == 0) return;
        uint256 elapsed   = block.timestamp - lastMonthUpdate;
        uint256 newMonths = elapsed / 30 days;
        if (newMonths > 0) {
            activeMonths    += newMonths;
            lastMonthUpdate += newMonths * 30 days;
        }
    }

    function _wbtcToUSD(uint256 wbtcAmount) internal view returns (uint256) {
        uint256 price = IVaultFactory(factory).getWBTCPrice();
        return (wbtcAmount * price) / 1e8;
    }

    function _usdToWBTC(uint256 usdAmount, uint256 price) internal pure returns (uint256) {
        return (usdAmount * 1e8) / price;
    }
}
