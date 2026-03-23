import assert from "node:assert/strict";
import { before, describe, it } from "mocha";
import { network } from "hardhat";

describe("WBTCVault + VaultFactory", function () {
  let owner: any, other: any;
  let wbtc: any, factory: any;
  let ethers: any;

  before(async function () {
    const conn = await network.connect();
    ethers = conn.ethers;

    const signers = await ethers.getSigners();
    owner = signers[0];
    other = signers[1];

    const ERC20 = await ethers.getContractFactory("MockERC20");
    wbtc = await ERC20.deploy("Wrapped BTC", "WBTC", 8);

    const Feed = await ethers.getContractFactory("MockPriceFeed");
    const feed = await Feed.deploy(ethers.parseUnits("70000", 8));

    const Factory = await ethers.getContractFactory("VaultFactory");
    factory = await Factory.deploy(
      await wbtc.getAddress(),
      await feed.getAddress()
    );
  });

  it("erstellt Vault und mintet Soulbound NFT", async function () {
    await factory.createVault(
      1000_0000_0000n,
      100_0000_0000n,
      30 * 24 * 3600
    );
    const nftOwner = await factory.ownerOf(0);
    assert.equal(nftOwner, owner.address);
  });

  it("NFT ist nicht transferierbar", async function () {
    try {
      await factory.transferFrom(owner.address, other.address, 0);
      assert.fail("Transfer hätte fehlschlagen sollen");
    } catch (e: any) {
      assert.ok(
        e.message.includes("Soulbound") || e.message.includes("revert")
      );
    }
  });

  it("Einzahlung aktiviert Auszahlungsplan bei Schwellenwert", async function () {
    const vaultInfo = await factory.vaults(0);
    const vault = await ethers.getContractAt("WBTCVault", vaultInfo.vault);

    const amount = ethers.parseUnits("0.02", 8);
    await wbtc.mint(owner.address, amount);
    await wbtc.approve(vaultInfo.vault, amount);
    await vault.deposit(amount);

    assert.equal(await vault.payoutActive(), true);
  });
});