// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
contract MockPriceFeed {
    int256 private _price;
    constructor(int256 price) { _price = price; }
    function setPrice(int256 price) external { _price = price; }
    function latestRoundData() external view returns (
        uint80, int256, uint256, uint256, uint80
    ) {
        return (0, _price, block.timestamp, block.timestamp, 0);
    }
}