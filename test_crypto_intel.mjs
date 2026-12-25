import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BASE_NETWORK,
  BASE_USDC,
  PAY_TO,
  VERSION,
  analyzeDexPairs,
  handleRequest,
  normalizeGeckoPools,
  resolveTokenInput,
  summarizeProtocolHealth,
} from "./worker.js";

function b64Json(obj) {
  return btoa(JSON.stringify(obj));
}

async function runTests() {
  // 1. Health & /llms.txt
  const rHealth = await handleRequest(new Request("https://intel.example/health"));
  assert.equal(rHealth.status, 200);
  const hJson = await rHealth.json();
  assert.equal(hJson.service, "x402-crypto-intel");
  assert.equal(hJson.network, BASE_NETWORK);
  assert.equal(hJson.payTo, PAY_TO);
  assert.equal(BASE_USDC, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");

  const rLlms = await handleRequest(new Request("https://intel.example/llms.txt"));
  assert.equal(rLlms.status, 200);
  assert.ok((await rLlms.text()).includes("/v1/intel/dex-liquidity"));

  // 2. Token alias & address resolution
  const resolvedAlias = resolveTokenInput("aero", "base");
  assert.equal(resolvedAlias.ok, true);
  assert.equal(resolvedAlias.address, "0x940181a94A35A4569E4529A3CDfB74e38FD98631");
  assert.equal(resolveTokenInput("../bad", "base").ok, false);
  assert.equal(resolveTokenInput("AERO", "unknown-chain").ok, false);

  // 3. Deterministic DEX pair aggregation & risk scoring
  const samplePairs = [
    {
      chainId: "base",
      dexId: "aerodrome",
      pairAddress: "0xpool1",
      baseToken: { symbol: "AERO", name: "Aerodrome" },
      quoteToken: { symbol: "USDC" },
      priceUsd: "1.25",
      priceChange: { h24: 4.5 },
      liquidity: { usd: 4000 },
      volume: { h24: 200 },
      fdv: 1000000,
      marketCap: 400000,
      txns: { h24: { buys: 2, sells: 15 } },
      pairCreatedAt: Date.now() - 10 * 3_600_000,
    },
  ];
  const thinRisk = analyzeDexPairs(samplePairs, "base", "0xabc", 5000, Date.now());
  assert.equal(thinRisk.verdict, "HIGH_SLIPPAGE_OR_RUG_RISK");
  assert.ok(thinRisk.risk_flags.includes("CRITICAL_LOW_LIQUIDITY"));
  assert.ok(thinRisk.risk_flags.includes("HIGH_FDV_TO_LIQ"));
  assert.ok(thinRisk.risk_flags.includes("ONE_SIDED_SELL_PRESSURE"));
  assert.ok(thinRisk.risk_flags.includes("NEW_POOL_AGE_LT_72H"));

  // 4. Bare URL 402 discovery + pre-settlement 400 checks
  for (const path of ["/v1/intel/dex-liquidity", "/v1/intel/defi-health", "/v1/intel/base-pairs"]) {
    const rBare402 = await handleRequest(new Request(`https://intel.example${path}`));
    assert.equal(rBare402.status, 402);
    assert.ok(rBare402.headers.get("PAYMENT-REQUIRED"));
  }
  const rBadArg = await handleRequest(new Request("https://intel.example/v1/intel/defi-health?protocol=BAD_SLUG!"));
  assert.equal(rBadArg.status, 400);

  const rPaidMissing = await handleRequest(
    new Request("https://intel.example/v1/intel/dex-liquidity", { headers: { "PAYMENT-SIGNATURE": b64Json({ sig: "mock" }) } })
  );
  assert.equal(rPaidMissing.status, 400);

  // 5. Unpaid REST 402 canonical URL & Bazaar schema
  const r402 = await handleRequest(new Request("https://intel.example/v1/intel/dex-liquidity?token=AERO"));
  assert.equal(r402.status, 402);
  const body402 = await r402.json();
  assert.equal(body402.x402Version, 2);
  assert.equal(body402.resource.url, "https://intel.example/v1/intel/dex-liquidity");
  assert.equal(body402.accepts[0].amount, "8000");
  assert.equal(body402.accepts[0].asset, BASE_USDC);
  assert.ok(body402.extensions.bazaar.info.description.includes("Use this when"));

  // 6. Full mockFetch integration for REST + @x402/mcp v2
  const nowSec = Math.floor(Date.now() / 1000);
  let seenSettleBody = null;
  const mockFetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/verify")) return new Response(JSON.stringify({ isValid: true }), { status: 200 });
    if (u.endsWith("/settle")) {
      seenSettleBody = JSON.parse(init.body);
      return new Response(JSON.stringify({ success: true, transaction: "0xmocktx" }), { status: 200 });
    }
    if (u.startsWith("https://api.dexscreener.com/latest/dex/tokens/")) {
      return new Response(
        JSON.stringify({
          pairs: [
            {
              chainId: "base",
              dexId: "aerodrome",
              pairAddress: "0x6cdcb1c4a4d1c3c6d054b27ac5b77e89eafb971d",
              baseToken: { symbol: "AERO", name: "Aerodrome" },
              quoteToken: { symbol: "USDC" },
              priceUsd: "1.12",
              priceChange: { h24: 3.2 },
              liquidity: { usd: 12000000 },
              volume: { h24: 8500000 },
              fdv: 950000000,
              marketCap: 680000000,
              txns: { h24: { buys: 3100, sells: 2900 } },
              pairCreatedAt: (nowSec - 300 * 86400) * 1000,
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (u === "https://api.defillama.com/protocol/morpho") {
      return new Response(
        JSON.stringify({
          name: "Morpho",
          category: "Lending",
          url: "https://morpho.org",
          gecko_id: "morpho",
          audits: "4",
          audit_links: ["https://docs.morpho.org/audits"],
          currentChainTvls: { Ethereum: 2500000000, Base: 500000000, borrowed: 900000000 },
          tvl: [
            { date: nowSec - 30 * 86400, totalLiquidityUSD: 2600000000 },
            { date: nowSec - 7 * 86400, totalLiquidityUSD: 2900000000 },
            { date: nowSec - 1 * 86400, totalLiquidityUSD: 2950000000 },
            { date: nowSec, totalLiquidityUSD: 3000000000 },
          ],
        }),
        { status: 200 }
      );
    }
    if (u.startsWith("https://api.geckoterminal.com/api/v2/networks/base/trending_pools")) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "base_0xpool_a",
              relationships: { dex: { data: { id: "uniswap-v3-base" } } },
              attributes: {
                address: "0xpool_a",
                name: "WETH / USDC",
                base_token_price_usd: "1595.10",
                price_change_percentage: { h24: "1.8" },
                reserve_in_usd: "15400000",
                volume_usd: { h24: "42000000" },
                fdv_usd: "190000000000",
                transactions: { h24: { buys: 9200, sells: 8800 } },
              },
            },
            {
              id: "base_0xpool_tiny",
              relationships: { dex: { data: { id: "baseswap" } } },
              attributes: {
                address: "0xpool_tiny",
                name: "TINY / WETH",
                reserve_in_usd: "12000",
                volume_usd: { h24: "8000" },
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  // Free spot
  const rSpot = await handleRequest(new Request("https://intel.example/v1/intel/spot?token=AERO"), {}, mockFetch);
  assert.equal(rSpot.status, 200);
  const spotJson = await rSpot.json();
  assert.equal(spotJson.symbol, "AERO");
  assert.equal(spotJson.price_usd, 1.12);

  // Paid DEX liquidity
  const rDex = await handleRequest(
    new Request("https://intel.example/v1/intel/dex-liquidity?token=AERO&trade_usd=5000", {
      headers: { "PAYMENT-SIGNATURE": b64Json({ sig: "mock" }) },
    }),
    {},
    mockFetch
  );
  assert.equal(rDex.status, 200);
  assert.ok(seenSettleBody && seenSettleBody.serverExtensions && seenSettleBody.serverExtensions.bazaar);
  const dexJson = await rDex.json();
  assert.equal(dexJson.result.verdict, "HEALTHY_DEPTH");
  assert.equal(dexJson.result.total_liquidity_usd, 12000000);

  // Paid DeFiLlama protocol health
  const rDefi = await handleRequest(
    new Request("https://intel.example/v1/intel/defi-health?protocol=morpho", {
      headers: { "PAYMENT-SIGNATURE": b64Json({ sig: "mock" }) },
    }),
    {},
    mockFetch
  );
  assert.equal(rDefi.status, 200);
  const defiJson = await rDefi.json();
  assert.equal(defiJson.result.current_tvl_usd, 3000000000);
  assert.equal(defiJson.result.base_tvl_usd, 500000000);
  assert.equal(defiJson.result.verdict, "STABLE_OR_GROWING");

  // Paid GeckoTerminal base-pairs screener (filters out 12k < 50k pool)
  const rPairs = await handleRequest(
    new Request("https://intel.example/v1/intel/base-pairs?min_liq=50000&limit=5", {
      headers: { "PAYMENT-SIGNATURE": b64Json({ sig: "mock" }) },
    }),
    {},
    mockFetch
  );
  assert.equal(rPairs.status, 200);
  const pairsJson = await rPairs.json();
  assert.equal(pairsJson.result.returned_count, 1);
  assert.equal(pairsJson.result.pairs[0].name, "WETH / USDC");

  // @x402/mcp v2 unpaid & paid
  const rMcpV2Unpaid = await handleRequest(
    new Request("https://intel.example/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_defi_protocol_health", arguments: { protocol: "morpho" }, _meta: { "x402/mcp-v2": true } },
      }),
    })
  );
  assert.equal(rMcpV2Unpaid.status, 200);
  assert.equal((await rMcpV2Unpaid.json()).result.isError, true);

  const rMcpPaid = await handleRequest(
    new Request("https://intel.example/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "analyze_dex_liquidity",
          arguments: { token: "AERO", chain: "base", trade_usd: "5000" },
          _meta: { "x402/payment": { sig: "mock" } },
        },
      }),
    }),
    {},
    mockFetch
  );
  assert.equal(rMcpPaid.status, 200);
  const mcpPaidJson = await rMcpPaid.json();
  assert.ok(mcpPaidJson.result._meta["x402/payment-response"].success);
  assert.equal(mcpPaidJson.result.structuredContent.symbol, "AERO");

  // 7. Discovery manifests & server.json limits
  const rOpenapi = await handleRequest(new Request("https://intel.example/openapi.json"));
  assert.equal(rOpenapi.status, 200);
  assert.equal((await rOpenapi.json()).paths["/v1/intel/dex-liquidity"].get["x-payment-info"].price.amount, "0.008");

  const rWk402 = await handleRequest(new Request("https://intel.example/.well-known/x402"));
  assert.equal(rWk402.status, 200);
  assert.equal((await rWk402.json()).resources.length, 3);

  const rCard = await handleRequest(new Request("https://intel.example/.well-known/mcp/server-card.json"));
  assert.equal(rCard.status, 200);
  assert.equal((await rCard.json()).name, "io.github.importecuadorsa-maker/x402-crypto-intel");

  const rA2a = await handleRequest(new Request("https://intel.example/.well-known/agent-card.json"));
  assert.equal(rA2a.status, 200);
  assert.equal((await rA2a.json()).skills.length, 3);

  assert.equal((await handleRequest(new Request("https://intel.example/mcp", { method: "GET" }))).status, 405);

  const srvJson = JSON.parse(readFileSync(new URL("./server.json", import.meta.url), "utf8"));
  assert.ok(srvJson.description.length <= 100);
  assert.equal(srvJson.version, VERSION);

  // 8. Pure function edge check on normalizeGeckoPools and summarizeProtocolHealth drawdown
  const emptyPools = normalizeGeckoPools({ data: [] }, 50000, 10);
  assert.equal(emptyPools.returned_count, 0);
  const drawdown = summarizeProtocolHealth(
    {
      name: "RiskyProto",
      currentChainTvls: { Base: 500000 },
      tvl: [
        { date: nowSec - 7 * 86400, totalLiquidityUSD: 1000000 },
        { date: nowSec, totalLiquidityUSD: 500000 },
      ],
    },
    "riskyproto"
  );
  assert.equal(drawdown.verdict, "SEVERE_TVL_DRAWDOWN");
  assert.ok(drawdown.risk_flags.includes("SHARP_7D_OUTFLOW"));

  console.log("ALL 8 x402-crypto-intel TESTS PASSED");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
