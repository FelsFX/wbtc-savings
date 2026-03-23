// @ts-nocheck
import { network } from "hardhat";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";
dotenv.config();

async function main() {
  const conn = await network.connect();
  const ethers = conn.ethers;
  const [deployer] = await ethers.getSigners();

  const chainId = (await ethers.provider.getNetwork()).chainId
  const isMainnet = chainId === 137n

  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  WBTC Vault – Deployment");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("Netzwerk:  ", isMainnet ? "Polygon MAINNET" : "Polygon Amoy Testnet");
  console.log("Deployer:  ", deployer.address);

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("Balance:   ", ethers.formatEther(balance), "MATIC");

  if (balance < ethers.parseEther("0.05")) {
    console.error("Zu wenig MATIC!");
    process.exit(1);
  }

  let wbtcAddress: string;
  let feedAddress: string;

  if (isMainnet) {
    // ── Mainnet: echte Contract-Adressen ─────────────────────────────
    wbtcAddress = "0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6";
    feedAddress = "0xDE31F8bFBD8c84b5360CFACCa3539B938dd78ae6";
    console.log("\nEchtes WBTC:          ", wbtcAddress);
    console.log("Chainlink WBTC/USD:   ", feedAddress);

  } else {
    // ── Testnet: Mock Contracts deployen ─────────────────────────────
    console.log("\n[1/3] Deploying MockWBTC...");
    const MockWBTC = await ethers.getContractFactory("MockWBTC");
    const wbtc = await MockWBTC.deploy();
    await wbtc.waitForDeployment();
    wbtcAddress = await wbtc.getAddress();
    console.log("      MockWBTC:      ", wbtcAddress);

    const mintTx = await wbtc.mint(deployer.address, ethers.parseUnits("1", 8));
    await mintTx.wait();
    console.log("      Minted 1 WBTC to deployer");

    console.log("\n[2/3] Deploying MockChainlinkFeed...");
    const MockFeed = await ethers.getContractFactory("MockChainlinkFeed");
    const feed = await MockFeed.deploy(ethers.parseUnits("70000", 8));
    await feed.waitForDeployment();
    feedAddress = await feed.getAddress();
    console.log("      MockFeed:      ", feedAddress);
  }

  // ── VaultFactory ──────────────────────────────────────────────────
  const step = isMainnet ? "\n[1/1]" : "\n[3/3]";
  console.log(`${step} Deploying VaultFactory...`);
  const Factory = await ethers.getContractFactory("VaultFactory");
  const factory = await Factory.deploy(wbtcAddress, feedAddress);
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();
  console.log("      VaultFactory:  ", factoryAddress);

  // ── Summary ───────────────────────────────────────────────────────
  const explorer = isMainnet
    ? "https://polygonscan.com"
    : "https://amoy.polygonscan.com";

  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  Deployment erfolgreich!");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("WBTC:        ", wbtcAddress);
  console.log("Price Feed:  ", feedAddress);
  console.log("VaultFactory:", factoryAddress);
  console.log(`\n${explorer}/address/${factoryAddress}`);

  // ── Adressen speichern ────────────────────────────────────────────
  const addresses = {
    network:      isMainnet ? "polygon-mainnet" : "polygon-amoy",
    chainId:      Number(chainId),
    deployer:     deployer.address,
    deployedAt:   new Date().toISOString(),
    WBTC:         wbtcAddress,
    PriceFeed:    feedAddress,
    VaultFactory: factoryAddress,
  };

  const filename = isMainnet ? "deployed-mainnet.json" : "deployed-addresses.json";
  fs.writeFileSync(filename, JSON.stringify(addresses, null, 2));
  console.log(`\nAdressen gespeichert in: ${filename}`);

  // ── Frontend abis.ts aktualisieren ────────────────────────────────
  console.log("\nFüge diese Adressen in abis.ts ein:");
  console.log(`FACTORY_ADDRESS = '${factoryAddress}'`);
  console.log(`WBTC_ADDRESS    = '${wbtcAddress}'`);

  if (isMainnet) {
    console.log("\n⚠️  MAINNET CHECKLISTE:");
    console.log("1. abis.ts mit Mainnet-Adressen aktualisieren");
    console.log("2. Chainlink Automation registrieren");
    console.log("3. Frontend neu deployen auf Vercel");
    console.log("4. Mit kleinem WBTC-Betrag testen!");
  }
}

main().catch((err) => {
  console.error("\nDeployment fehlgeschlagen:", err.message);
  process.exit(1);
});