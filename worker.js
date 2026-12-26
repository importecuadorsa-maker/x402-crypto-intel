/**
 * x402 Crypto Intel v0.1.0 — Paid Remote MCP Server & Multi-Source Base/DeFi DEX Liquidity & TVL Oracle
 *
 * Built by Xiao Lin (Project 013: NewLife)
 * Runs natively on Cloudflare Workers (`wrangler.toml`) and Node.js.
 *
 * Deterministic on-chain & DeFi telemetry for autonomous trading and research agents:
 * - Free Base/EVM token spot price & top-pool lookup (`$0`)
 * - Multi-pool DEX liquidity depth, slippage & rug-risk analyzer (`$0.008 USDC`)
 * - DeFiLlama protocol TVL, Base share & outflow health monitor (`$0.010 USDC`)
 * - Base network trending DEX pair screener with depth/FDV filters (`$0.015 USDC`)
 *
 * Objective telemetry only — NOT investment advice, no trade execution.
 * Receiver Wallet (Base Mainnet): 0x2433dAA9832b62AA506C3691EE40141b549a2f96
 * Network: Base Mainnet (`eip155:8453`) · Asset: Native USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`)
 */

export const PAY_TO = "0x2433dAA9832b62AA506C3691EE40141b549a2f96";
export const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const BASE_NETWORK = "eip155:8453";
export const DEFAULT_FACILITATOR = "https://facilitator.payai.network";
export const FALLBACK_FACILITATOR = "https://facilitator.ultravioletadao.xyz";
export const VERSION = "0.1.3";
const SERVER_DESCRIPTION = "Multi-source Base & DeFi DEX liquidity depth, rug-risk & TVL oracle (Remote MCP + x402).";

const FETCH_TIMEOUT_MS = 8_000;
const MAX_JSON_BYTES = 16_777_216; // 16 MB cap for DeFiLlama historical TVL payloads
const ALLOWED_CHAINS = new Set(["base", "ethereum", "arbitrum", "optimism", "solana", "polygon"]);

const BASE_TOKEN_ALIASES = {
  USDC: { chain: "base", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  WETH: { chain: "base", address: "0x4200000000000000000000000000000000000006" },
  ETH: { chain: "base", address: "0x4200000000000000000000000000000000000006" },
  CBETH: { chain: "base", address: "0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22" },
  CBBTC: { chain: "base", address: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf" },
  AERO: { chain: "base", address: "0x940181a94A35A4569E4529A3CDfB74e38FD98631" },
  VIRTUAL: { chain: "base", address: "0x0b3e328455c4059EEb9e3f84b5543F74E24e7E1b" },
  DEGEN: { chain: "base", address: "0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed" },
  BRETT: { chain: "base", address: "0x532f27101965dd16442E59d40670FaF5eBB142E4" },
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, PAYMENT-SIGNATURE, X-PAYMENT, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-Payment-Required, Mcp-Session-Id",
};

export const BAZAAR_META = {
  dexLiquidity: {
    priceAtomic: "8000", // $0.008 USDC
    priceUsd: "0.008",
    title: "Multi-Pool DEX Liquidity Depth, Slippage & Rug-Risk Analyzer",
    description:
      "Aggregates live DEX pools from DexScreener for any Base/EVM/Solana token, computes total/top-pool liquidity, buy-sell ratio, FDV-to-liquidity ratio, estimated price impact for a trade size, and deterministic rug/thin-depth risk flags ($0.008 Base USDC). Use this when an agent needs pre-swap DEX liquidity intelligence.",
    input: {
      type: "http",
      method: "GET",
      queryParams: { token: "0x940181a94A35A4569E4529A3CDfB74e38FD98631", chain: "base", trade_usd: "5000" },
    },
    requiredParams: ["token"],
    paramDocs: {
      token: { type: "string", description: "Token contract address (0x... or Solana mint) or Base ticker alias (AERO, WETH, VIRTUAL)" },
      chain: { type: "string", description: "Target chain filter (base, ethereum, arbitrum, optimism, solana, polygon; default base)" },
      trade_usd: { type: "string", description: "Hypothetical trade notional in USD to estimate pool price impact (default 5000)" },
    },
    outputExample: {
      paid: true,
      result: {
        chain: "base",
        token: "0x940181a94a35a4569e4529a3cdfb74e38fd98631",
        pool_count: 8,
        total_liquidity_usd: 18500000,
        est_price_impact_pct: 0.04,
        risk_score: 5,
        verdict: "HEALTHY_DEPTH",
      },
    },
  },
  defiHealth: {
    priceAtomic: "10000", // $0.010 USDC
    priceUsd: "0.010",
    title: "DeFiLlama Protocol TVL, Base Share & Outflow Health Oracle",
    description:
      "Queries DeFiLlama protocol telemetry to compute current TVL, Base chain TVL share, 1d/7d/30d TVL change percentages, audit count, and sharp-outflow risk flags ($0.010 Base USDC). Use this when an agent evaluates DeFi protocol safety or yield pool counterparty health.",
    input: { type: "http", method: "GET", queryParams: { protocol: "morpho" } },
    requiredParams: ["protocol"],
    paramDocs: {
      protocol: { type: "string", description: "DeFiLlama protocol slug (e.g. morpho, aerodrome, aave-v3, uniswap)" },
    },
    outputExample: {
      paid: true,
      result: {
        protocol: "morpho",
        name: "Morpho",
        current_tvl_usd: 3200000000,
        base_tvl_usd: 410000000,
        tvl_change_7d_pct: 2.4,
        verdict: "STABLE_OR_GROWING",
      },
    },
  },
  basePairs: {
    priceAtomic: "15000", // $0.015 USDC
    priceUsd: "0.015",
    title: "Base Network Trending DEX Pair & Liquidity Screener",
    description:
      "Screens trending Base Mainnet DEX pools via GeckoTerminal, filters by minimum reserve liquidity USD, computes volume-to-liquidity turnover, FDV/liquidity stretch, buy/sell imbalance, and deterministic risk flags ($0.015 Base USDC). Use this when discovering liquid Base markets.",
    input: { type: "http", method: "GET", queryParams: { min_liq: "50000", limit: "10" } },
    requiredParams: [],
    paramDocs: {
      min_liq: { type: "string", description: "Minimum pool reserve liquidity in USD (default 50000)" },
      limit: { type: "string", description: "Maximum pools to return (1-20, default 10)" },
    },
    outputExample: {
      paid: true,
      result: {
        network: "base",
        min_liq_usd: 50000,
        returned_count: 10,
        pairs: [{ name: "WETH / USDC", dex: "uniswap-v3-base", reserve_usd: 14200000, volume_24h_usd: 48000000 }],
      },
    },
  },
};

const MCP_TOOLS = [
  {
    name: "screen_base_pairs",
    description: `PAID ($${BAZAAR_META.basePairs.priceUsd} Base USDC via x402 v2): ${BAZAAR_META.basePairs.description}`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        min_liq: { type: "string", description: "Minimum pool reserve liquidity USD (default 50000)" },
        limit: { type: "string", description: "Max pools to return (1-20, default 10)" },
      },
      required: [],
    },
  },
  {
    name: "analyze_dex_liquidity",
    description: `PAID ($${BAZAAR_META.dexLiquidity.priceUsd} Base USDC via x402 v2): ${BAZAAR_META.dexLiquidity.description}`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "Token contract address or Base alias" },
        chain: { type: "string", description: "Chain filter (default base)" },
        trade_usd: { type: "string", description: "Hypothetical trade size in USD (default 5000)" },
      },
      required: ["token"],
    },
  },
  {
    name: "get_defi_protocol_health",
    description: `PAID ($${BAZAAR_META.defiHealth.priceUsd} Base USDC via x402 v2): ${BAZAAR_META.defiHealth.description}`,
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        protocol: { type: "string", description: "DeFiLlama protocol slug (e.g. morpho, aerodrome, aave-v3)" },
      },
      required: ["protocol"],
    },
  },
  {
    name: "check_token_spot",
    description:
      "FREE: Look up real-time spot USD price, 24h change, top DEX pool, and total DEX liquidity for a Base/EVM token address or Base ticker alias (USDC, WETH, AERO, CBETH, CBBTC, VIRTUAL, DEGEN, BRETT).",
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: {
      type: "object",
      properties: {
        token: { type: "string", description: "Token contract address or Base ticker alias" },
        chain: { type: "string", description: "Optional chain filter (default base)" },
      },
      required: ["token"],
    },
  },
];

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function encodeBase64Json(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function decodeBase64Json(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function roundNum(val, decimals = 4) {
  if (!Number.isFinite(val)) return 0;
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

export function normalizeChain(rawChain) {
  const val = String(rawChain || "base").trim().toLowerCase();
  if (!ALLOWED_CHAINS.has(val)) {
    return { ok: false, reason: `Unsupported chain '${val}' (allowed: base, ethereum, arbitrum, optimism, solana, polygon)` };
  }
  return { ok: true, chain: val };
}

export function resolveTokenInput(rawToken, rawChain = "base") {
  const chainCheck = normalizeChain(rawChain);
  if (!chainCheck.ok) return chainCheck;

  const raw = String(rawToken || "").trim();
  if (!raw) return { ok: false, reason: "Missing token address or ticker alias" };
  if (raw.length > 64 || /\s/.test(raw) || raw.includes("..") || raw.includes("/") || raw.includes("\\")) {
    return { ok: false, reason: "Invalid token identifier characters" };
  }

  const upper = raw.toUpperCase();
  if (chainCheck.chain === "base" && BASE_TOKEN_ALIASES[upper]) {
    return {
      ok: true,
      chain: BASE_TOKEN_ALIASES[upper].chain,
      address: BASE_TOKEN_ALIASES[upper].address,
      alias: upper,
    };
  }

  if (/^0x[a-fA-F0-9]{40}$/.test(raw)) {
    return { ok: true, chain: chainCheck.chain, address: raw.toLowerCase(), alias: null };
  }
  if (chainCheck.chain === "solana" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw)) {
    return { ok: true, chain: "solana", address: raw, alias: null };
  }

  return { ok: false, reason: "Token must be a 40-hex 0x address, Solana mint, or known Base alias (USDC, WETH, AERO, VIRTUAL, DEGEN, BRETT, CBETH, CBBTC)" };
}

export function validateProtocolSlug(rawSlug) {
  const slug = String(rawSlug || "").trim().toLowerCase();
  if (!slug) return { ok: false, reason: "Missing DeFiLlama protocol slug" };
  if (slug.length > 64 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) {
    return { ok: false, reason: "Invalid protocol slug format (expected lowercase alphanumeric/hyphen slug)" };
  }
  return { ok: true, slug };
}

export function validateNumericParam(rawVal, defaultVal, minVal, maxVal, label) {
  if (rawVal === null || rawVal === undefined || String(rawVal).trim() === "") {
    return { ok: true, value: defaultVal };
  }
  const num = Number(String(rawVal).trim());
  if (!Number.isFinite(num) || num < minVal || num > maxVal) {
    return { ok: false, reason: `${label} must be between ${minVal} and ${maxVal}` };
  }
  return { ok: true, value: num };
}

async function fetchJsonSafe(url, fetchFn = fetch, maxBytes = MAX_JSON_BYTES) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetchFn(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": `x402-crypto-intel/${VERSION}`,
      },
    });
    const rawText = await resp.text();
    if (rawText.length > maxBytes) {
      return { ok: false, status: resp.status, json: null, error: "UPSTREAM_PAYLOAD_TOO_LARGE" };
    }
    let json = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      json = null;
    }
    return { ok: resp.ok, status: resp.status, json, error: resp.ok ? null : `UPSTREAM_HTTP_${resp.status}` };
  } finally {
    clearTimeout(timer);
  }
}

export function analyzeDexPairs(pairs, targetChain, tokenAddress, tradeUsd = 5000, nowMs = Date.now()) {
  const filtered = (Array.isArray(pairs) ? pairs : []).filter(
    (p) => p && String(p.chainId || "").toLowerCase() === targetChain
  );
  if (filtered.length === 0) {
    return {
      found: false,
      chain: targetChain,
      token: tokenAddress,
      pool_count: 0,
      total_liquidity_usd: 0,
      top_pool_liquidity_usd: 0,
      est_price_impact_pct: 100,
      risk_score: 100,
      risk_flags: ["NO_DEX_LIQUIDITY_FOUND"],
      verdict: "HIGH_SLIPPAGE_OR_RUG_RISK",
      disclaimer: "Objective DEX telemetry only; not investment advice.",
    };
  }

  const sorted = [...filtered].sort((a, b) => Number(b?.liquidity?.usd || 0) - Number(a?.liquidity?.usd || 0));
  const top = sorted[0];
  let totalLiq = 0;
  let totalVol24 = 0;
  let totalBuys = 0;
  let totalSells = 0;

  for (const p of sorted) {
    totalLiq += Number(p?.liquidity?.usd || 0);
    totalVol24 += Number(p?.volume?.h24 || 0);
    totalBuys += Number(p?.txns?.h24?.buys || 0);
    totalSells += Number(p?.txns?.h24?.sells || 0);
  }

  const topLiq = Number(top?.liquidity?.usd || 0);
  const topSharePct = totalLiq > 0 ? roundNum((topLiq / totalLiq) * 100, 2) : 0;
  const fdv = Number(top?.fdv || 0);
  const mcap = Number(top?.marketCap || 0);
  const fdvToLiq = totalLiq > 0 && fdv > 0 ? roundNum(fdv / totalLiq, 2) : null;
  const impactPct = topLiq > 0 ? roundNum(Math.min(100, (tradeUsd / (topLiq + tradeUsd)) * 100), 3) : 100;
  const ageHours = top?.pairCreatedAt ? roundNum(Math.max(0, (nowMs - Number(top.pairCreatedAt)) / 3_600_000), 1) : null;
  const buySellRatio = totalSells > 0 ? roundNum(totalBuys / totalSells, 3) : totalBuys > 0 ? totalBuys : 0;

  const flags = [];
  let risk = 0;
  if (totalLiq < 10_000) {
    flags.push("CRITICAL_LOW_LIQUIDITY");
    risk += 45;
  } else if (totalLiq < 50_000) {
    flags.push("THIN_LIQUIDITY");
    risk += 25;
  }
  if (fdvToLiq !== null && (fdvToLiq > 150 || (fdvToLiq > 25 && totalLiq < 1_000_000))) {
    flags.push("HIGH_FDV_TO_LIQ");
    risk += 20;
  }
  if (totalVol24 < 500) {
    flags.push("LOW_OR_STAGNANT_VOLUME");
    risk += 15;
  }
  if (totalSells >= 10 && totalSells > totalBuys * 3) {
    flags.push("ONE_SIDED_SELL_PRESSURE");
    risk += 20;
  }
  if (ageHours !== null && ageHours < 72) {
    flags.push("NEW_POOL_AGE_LT_72H");
    risk += 15;
  }
  if (sorted.length === 1 && totalLiq < 100_000) {
    flags.push("SINGLE_SHALLOW_POOL");
    risk += 10;
  }
  risk = Math.min(100, risk);

  const verdict = risk >= 45 ? "HIGH_SLIPPAGE_OR_RUG_RISK" : risk >= 20 ? "CAUTION" : "HEALTHY_DEPTH";

  return {
    found: true,
    chain: targetChain,
    token: tokenAddress,
    symbol: top?.baseToken?.symbol || null,
    name: top?.baseToken?.name || null,
    price_usd: top?.priceUsd !== undefined ? Number(top.priceUsd) : null,
    price_change_24h_pct: top?.priceChange?.h24 !== undefined ? Number(top.priceChange.h24) : null,
    pool_count: sorted.length,
    total_liquidity_usd: roundNum(totalLiq, 2),
    top_pool: {
      dex_id: top?.dexId || null,
      pair_address: top?.pairAddress || null,
      quote_symbol: top?.quoteToken?.symbol || null,
      liquidity_usd: roundNum(topLiq, 2),
      share_pct: topSharePct,
      age_hours: ageHours,
    },
    volume_24h_usd: roundNum(totalVol24, 2),
    txns_24h: { buys: totalBuys, sells: totalSells, buy_sell_ratio: buySellRatio },
    fdv_usd: fdv > 0 ? roundNum(fdv, 2) : null,
    market_cap_usd: mcap > 0 ? roundNum(mcap, 2) : null,
    fdv_to_liquidity_ratio: fdvToLiq,
    simulated_trade_usd: tradeUsd,
    est_price_impact_pct: impactPct,
    risk_score: risk,
    risk_flags: flags,
    verdict,
    disclaimer: "Objective DEX telemetry only; not investment advice.",
  };
}

export function summarizeProtocolHealth(rawProtocol, slug) {
  const chainMap = rawProtocol?.currentChainTvls || {};
  const primaryChains = [];
  let currentTvl = 0;
  let baseTvl = 0;

  for (const [chainName, tvlVal] of Object.entries(chainMap)) {
    if (!chainName || chainName.includes("-") || chainName === "staking" || chainName === "pool2" || chainName === "borrowed") {
      continue;
    }
    const v = Number(tvlVal || 0);
    if (!Number.isFinite(v) || v < 0) continue;
    currentTvl += v;
    if (chainName.toLowerCase() === "base") baseTvl = v;
    primaryChains.push({ chain: chainName, tvl_usd: roundNum(v, 2) });
  }
  primaryChains.sort((a, b) => b.tvl_usd - a.tvl_usd);

  const hist = Array.isArray(rawProtocol?.tvl) ? rawProtocol.tvl : [];
  const latestPoint = hist.length > 0 ? hist[hist.length - 1] : null;
  const latestTvl = latestPoint ? Number(latestPoint.totalLiquidityUSD || currentTvl) : currentTvl;
  const latestTs = latestPoint ? Number(latestPoint.date || 0) : 0;

  const pctChangeFromDays = (days) => {
    if (!latestTs || hist.length < 2) return null;
    const targetTs = latestTs - days * 86_400;
    let closest = null;
    let bestDiff = Infinity;
    for (const pt of hist) {
      const diff = Math.abs(Number(pt.date || 0) - targetTs);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = pt;
      }
    }
    if (!closest || Number(closest.totalLiquidityUSD || 0) <= 0 || bestDiff > days * 86_400 * 0.5) return null;
    const prev = Number(closest.totalLiquidityUSD);
    return roundNum(((latestTvl - prev) / prev) * 100, 2);
  };

  const change1d = pctChangeFromDays(1);
  const change7d = pctChangeFromDays(7);
  const change30d = pctChangeFromDays(30);
  const audits = Number.parseInt(String(rawProtocol?.audits || "0"), 10) || 0;
  const auditLinks = Array.isArray(rawProtocol?.audit_links) ? rawProtocol.audit_links.length : 0;
  const baseSharePct = currentTvl > 0 ? roundNum((baseTvl / currentTvl) * 100, 2) : 0;

  const flags = [];
  if (audits === 0 && auditLinks === 0) flags.push("NO_LISTED_AUDIT");
  if (change1d !== null && change1d <= -15) flags.push("SHARP_1D_OUTFLOW");
  if (change7d !== null && change7d <= -25) flags.push("SHARP_7D_OUTFLOW");
  if (primaryChains.length === 1 && currentTvl > 0) flags.push("SINGLE_CHAIN_DEPLOYMENT");
  if (currentTvl < 1_000_000) flags.push("SUB_1M_TVL");

  const verdict =
    (change7d !== null && change7d <= -25) || (change1d !== null && change1d <= -15)
      ? "SEVERE_TVL_DRAWDOWN"
      : flags.length >= 2
      ? "WATCH_OUTFLOW_OR_AUDIT"
      : "STABLE_OR_GROWING";

  return {
    protocol: slug,
    name: rawProtocol?.name || slug,
    category: rawProtocol?.category || null,
    url: rawProtocol?.url || null,
    gecko_id: rawProtocol?.gecko_id || null,
    current_tvl_usd: roundNum(currentTvl || latestTvl, 2),
    base_tvl_usd: roundNum(baseTvl, 2),
    base_share_pct: baseSharePct,
    tvl_change_1d_pct: change1d,
    tvl_change_7d_pct: change7d,
    tvl_change_30d_pct: change30d,
    top_chains: primaryChains.slice(0, 5),
    audits_reported: audits,
    audit_links_count: auditLinks,
    risk_flags: flags,
    verdict,
    disclaimer: "Objective DeFiLlama telemetry only; not investment advice.",
  };
}

export function normalizeGeckoPools(rawData, minLiq = 50_000, limit = 10) {
  const rows = Array.isArray(rawData?.data) ? rawData.data : [];
  const parsed = [];

  for (const item of rows) {
    const attr = item?.attributes || {};
    const reserve = Number(attr.reserve_in_usd || 0);
    if (!Number.isFinite(reserve) || reserve < minLiq) continue;

    const vol24 = Number(attr?.volume_usd?.h24 || 0);
    const fdv = attr.fdv_usd !== null && attr.fdv_usd !== undefined ? Number(attr.fdv_usd) : null;
    const tx24 = attr?.transactions?.h24 || {};
    const buys = Number(tx24.buys || 0);
    const sells = Number(tx24.sells || 0);
    const dexId = item?.relationships?.dex?.data?.id || null;
    const fdvToLiq = fdv !== null && reserve > 0 ? roundNum(fdv / reserve, 2) : null;
    const turnover = reserve > 0 ? roundNum(vol24 / reserve, 3) : 0;

    const flags = [];
    if (fdvToLiq !== null && fdvToLiq > 25) flags.push("HIGH_FDV_TO_LIQ");
    if (sells >= 10 && sells > buys * 3) flags.push("SELL_PRESSURE_SKEW");
    if (reserve < 100_000) flags.push("MODERATE_DEPTH");

    parsed.push({
      pool_id: item?.id || null,
      address: attr.address || null,
      name: attr.name || null,
      dex: dexId,
      base_token_price_usd: attr.base_token_price_usd !== undefined ? Number(attr.base_token_price_usd) : null,
      price_change_24h_pct: attr?.price_change_percentage?.h24 !== undefined ? Number(attr.price_change_percentage.h24) : null,
      reserve_usd: roundNum(reserve, 2),
      volume_24h_usd: roundNum(vol24, 2),
      volume_to_liq_ratio: turnover,
      fdv_usd: fdv !== null && fdv > 0 ? roundNum(fdv, 2) : null,
      fdv_to_liquidity_ratio: fdvToLiq,
      txns_24h: { buys, sells },
      risk_flags: flags,
    });
  }

  parsed.sort((a, b) => b.volume_24h_usd - a.volume_24h_usd || b.reserve_usd - a.reserve_usd);
  return {
    network: "base",
    min_liq_usd: minLiq,
    matched_count: parsed.length,
    returned_count: Math.min(limit, parsed.length),
    pairs: parsed.slice(0, limit),
    disclaimer: "Objective DEX market telemetry only; not investment advice.",
  };
}

async function runCheckTokenSpot(rawToken, rawChain, fetchFn) {
  const tok = resolveTokenInput(rawToken, rawChain);
  if (!tok.ok) throw new Error(`INVALID_ARG:${tok.reason}`);

  const url = `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(tok.address)}`;
  const res = await fetchJsonSafe(url, fetchFn);
  if (!res.ok || !res.json) {
    throw new Error(res.status === 404 ? "NOT_FOUND:Token not found" : res.error || "UPSTREAM_DEXSCREENER_ERROR");
  }
  const summary = analyzeDexPairs(res.json.pairs, tok.chain, tok.address, 1000);
  if (!summary.found) {
    throw new Error(`NOT_FOUND:No ${tok.chain} DEX pools found for ${tok.address}`);
  }
  return {
    chain: tok.chain,
    token: tok.address,
    alias: tok.alias,
    symbol: summary.symbol,
    name: summary.name,
    price_usd: summary.price_usd,
    price_change_24h_pct: summary.price_change_24h_pct,
    total_liquidity_usd: summary.total_liquidity_usd,
    volume_24h_usd: summary.volume_24h_usd,
    top_pool: summary.top_pool,
    timestamp_utc: new Date().toISOString(),
  };
}

async function runDexLiquidity(rawToken, rawChain, rawTradeUsd, fetchFn) {
  const tok = resolveTokenInput(rawToken, rawChain);
  if (!tok.ok) throw new Error(`INVALID_ARG:${tok.reason}`);
  const tradeCheck = validateNumericParam(rawTradeUsd, 5000, 10, 10_000_000, "trade_usd");
  if (!tradeCheck.ok) throw new Error(`INVALID_ARG:${tradeCheck.reason}`);

  const url = `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(tok.address)}`;
  const res = await fetchJsonSafe(url, fetchFn);
  if (!res.ok || !res.json) {
    throw new Error(res.status === 404 ? "NOT_FOUND:Token not found" : res.error || "UPSTREAM_DEXSCREENER_ERROR");
  }
  return analyzeDexPairs(res.json.pairs, tok.chain, tok.address, tradeCheck.value);
}

async function runDefiHealth(rawProtocol, fetchFn) {
  const pc = validateProtocolSlug(rawProtocol);
  if (!pc.ok) throw new Error(`INVALID_ARG:${pc.reason}`);

  const url = `https://api.llama.fi/protocol/${encodeURIComponent(pc.slug)}`;
  const res = await fetchJsonSafe(url, fetchFn, MAX_JSON_BYTES);
  if (!res.ok || !res.json) {
    throw new Error(res.status === 404 ? `NOT_FOUND:Protocol '${pc.slug}' not found` : res.error || "UPSTREAM_DEFILLAMA_ERROR");
  }
  return summarizeProtocolHealth(res.json, pc.slug);
}

async function runBasePairs(rawMinLiq, rawLimit, fetchFn) {
  const minCheck = validateNumericParam(rawMinLiq, 50_000, 0, 100_000_000, "min_liq");
  if (!minCheck.ok) throw new Error(`INVALID_ARG:${minCheck.reason}`);
  const limCheck = validateNumericParam(rawLimit, 10, 1, 20, "limit");
  if (!limCheck.ok) throw new Error(`INVALID_ARG:${limCheck.reason}`);

  const url = "https://api.geckoterminal.com/api/v2/networks/base/trending_pools?page=1";
  const res = await fetchJsonSafe(url, fetchFn);
  if (!res.ok || !res.json) {
    throw new Error(res.error || "UPSTREAM_GECKOTERMINAL_ERROR");
  }
  return normalizeGeckoPools(res.json, minCheck.value, Math.trunc(limCheck.value));
}

function buildBazaarExtension(meta) {
  const queryProps = {};
  for (const [k, doc] of Object.entries(meta.paramDocs || {})) {
    queryProps[k] = { type: doc.type || "string", description: doc.description || k };
  }
  return {
    bazaar: {
      info: {
        title: meta.title,
        description: meta.description,
        input: meta.input,
        output: { type: "json", example: meta.outputExample },
      },
      schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        properties: {
          input: {
            type: "object",
            properties: {
              type: { type: "string", const: "http" },
              method: { type: "string", enum: ["GET"] },
              queryParams: {
                type: "object",
                properties: queryProps,
                required: meta.requiredParams || [],
                additionalProperties: false,
              },
            },
            required: ["type", "method", "queryParams"],
          },
          output: { type: "object", properties: { type: { type: "string", const: "json" } } },
        },
        required: ["input"],
      },
    },
  };
}

function buildPaymentRequiredPayload(resourceUrl, meta) {
  return {
    x402Version: 2,
    error: "Payment required via x402 v2 (Base Mainnet USDC)",
    resource: { url: resourceUrl, description: meta.description, mimeType: "application/json" },
    accepts: [
      {
        scheme: "exact",
        network: BASE_NETWORK,
        amount: meta.priceAtomic,
        asset: BASE_USDC,
        payTo: PAY_TO,
        maxTimeoutSeconds: 300,
        extra: { name: "USD Coin", version: "2", assetTransferMethod: "eip3009" },
      },
    ],
    extensions: buildBazaarExtension(meta),
  };
}

function paymentRequiredResponse(resourceUrl, meta) {
  const payload = buildPaymentRequiredPayload(resourceUrl, meta);
  return jsonResponse(payload, 402, {
    "PAYMENT-REQUIRED": encodeBase64Json(payload),
    "X-Payment-Required": "x402",
  });
}

function mcpPaymentRequiredResponse(id, resourceUrl, meta, params = {}) {
  const payload = buildPaymentRequiredPayload(resourceUrl, meta);
  const useMcpV2 = Boolean(params && params._meta && params._meta["x402/mcp-v2"] === true);
  return jsonResponse(
    {
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text: JSON.stringify(payload) }],
        structuredContent: payload,
      },
    },
    useMcpV2 ? 200 : 402,
    {
      "PAYMENT-REQUIRED": encodeBase64Json(payload),
      "X-Payment-Required": "x402",
    }
  );
}

async function settleWithSingleFacilitator(facUrl, body, fetchFn) {
  const headers = { "Content-Type": "application/json" };
  let vResp;
  try {
    vResp = await fetchFn(`${facUrl}/verify`, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (err) {
    return { ok: false, stage: "verify_network", retryable: true, detail: String(err) };
  }
  if (!vResp.ok) {
    const txt = await vResp.text();
    const retryable = vResp.status === 429 || vResp.status >= 500 || txt.includes("free_tier_exhausted");
    return { ok: false, stage: "verify", retryable, detail: txt };
  }
  const vJson = await vResp.json();
  if (!vJson.isValid && !vJson.valid) {
    return { ok: false, stage: "verify_rejected", retryable: JSON.stringify(vJson).includes("free_tier_exhausted"), detail: vJson };
  }

  let sResp;
  try {
    sResp = await fetchFn(`${facUrl}/settle`, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (err) {
    return { ok: false, stage: "settle_network", retryable: true, detail: String(err) };
  }
  if (!sResp.ok) {
    const txt = await sResp.text();
    const retryable = sResp.status === 429 || sResp.status >= 500 || txt.includes("free_tier_exhausted");
    return { ok: false, stage: "settle", retryable, detail: txt };
  }
  const sJson = await sResp.json();
  if (sJson.success === false) {
    return { ok: false, stage: "settle_rejected", retryable: JSON.stringify(sJson).includes("free_tier_exhausted"), detail: sJson };
  }
  return { ok: true, facilitator: facUrl, detail: sJson };
}

export async function verifyAndSettle(paymentInput, resourceUrl, meta, facilitatorUrl, fetchFn, fallbackUrl = FALLBACK_FACILITATOR) {
  let paymentPayload;
  if (typeof paymentInput === "object" && paymentInput !== null && !Array.isArray(paymentInput)) {
    paymentPayload = paymentInput;
  } else if (typeof paymentInput === "string") {
    try {
      paymentPayload = decodeBase64Json(paymentInput);
    } catch {
      try {
        paymentPayload = JSON.parse(paymentInput);
      } catch {
        return { ok: false, stage: "decode", detail: "Malformed base64 PAYMENT-SIGNATURE header" };
      }
    }
  } else {
    return { ok: false, stage: "decode", detail: "Unsupported x402 payment payload" };
  }

  const paymentRequirements = buildPaymentRequiredPayload(resourceUrl, meta).accepts[0];
  const serverExtensions = buildBazaarExtension(meta);
  const body = { x402Version: 2, paymentPayload, paymentRequirements, serverExtensions };

  const primary = await settleWithSingleFacilitator(facilitatorUrl, body, fetchFn);
  if (primary.ok || !primary.retryable || !fallbackUrl || fallbackUrl === facilitatorUrl) {
    return primary;
  }
  return settleWithSingleFacilitator(fallbackUrl, body, fetchFn);
}

function buildOpenApiSpec(origin) {
  const makePaidGetOp = (operationId, meta) => ({
    get: {
      operationId,
      summary: meta.title,
      description: meta.description,
      "x-payment-info": {
        protocols: ["x402"],
        price: { mode: "fixed", currency: "USD", amount: meta.priceUsd },
      },
      parameters: Object.entries(meta.paramDocs || {}).map(([name, doc]) => ({
        name,
        in: "query",
        required: (meta.requiredParams || []).includes(name),
        description: doc.description || name,
        schema: { type: doc.type || "string" },
        ...(meta.input && meta.input.queryParams && meta.input.queryParams[name] !== undefined
          ? { example: String(meta.input.queryParams[name]) }
          : {}),
      })),
      responses: {
        "200": {
          description: "Paid DeFi & DEX intelligence result (includes PAYMENT-RESPONSE header)",
          headers: {
            "PAYMENT-RESPONSE": { description: "Base64-encoded x402 v2 settlement receipt", schema: { type: "string" } },
          },
          content: { "application/json": { schema: { type: "object" }, example: meta.outputExample } },
        },
        "402": {
          description: "Payment Required (x402 v2 Base Mainnet USDC; includes PAYMENT-REQUIRED header)",
          headers: {
            "PAYMENT-REQUIRED": { description: "Base64-encoded x402 v2 payment requirements", schema: { type: "string" } },
          },
          content: { "application/json": { schema: { type: "object" } } },
        },
      },
    },
  });

  return {
    openapi: "3.1.0",
    info: { title: "x402 Crypto Intel", version: VERSION, description: SERVER_DESCRIPTION },
    servers: [{ url: origin }],
    paths: {
      "/health": {
        get: {
          operationId: "getHealth",
          summary: "Service health and x402 payment configuration",
          responses: { "200": { description: "Service health status", content: { "application/json": { schema: { type: "object" } } } } },
        },
      },
      "/v1/intel/spot": {
        get: {
          operationId: "checkTokenSpot",
          summary: "Free token USD spot price & top DEX pool check",
          parameters: [
            { name: "token", in: "query", required: true, description: "Token address or Base alias (AERO, WETH, VIRTUAL)", schema: { type: "string" } },
            { name: "chain", in: "query", required: false, description: "Target chain (default base)", schema: { type: "string" } },
          ],
          responses: { "200": { description: "Token spot price metadata", content: { "application/json": { schema: { type: "object" } } } } },
        },
      },
      "/v1/intel/dex-liquidity": makePaidGetOp("analyzeDexLiquidity", BAZAAR_META.dexLiquidity),
      "/v1/intel/defi-health": makePaidGetOp("getDefiProtocolHealth", BAZAAR_META.defiHealth),
      "/v1/intel/base-pairs": makePaidGetOp("screenBasePairs", BAZAAR_META.basePairs),
    },
  };
}

function buildServerCard(origin) {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
    name: "io.github.importecuadorsa-maker/x402-crypto-intel",
    title: "x402 Crypto Intel",
    version: VERSION,
    description: SERVER_DESCRIPTION,
    websiteUrl: origin,
    remotes: [{ type: "streamable-http", url: `${origin}/mcp` }],
  };
}

function buildAgentCard(origin) {
  return {
    name: "x402 Crypto Intel",
    description: SERVER_DESCRIPTION,
    url: origin,
    version: VERSION,
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    skills: [
      { id: "dex-liquidity", name: "Multi-Pool DEX Liquidity & Slippage Analyzer", description: BAZAAR_META.dexLiquidity.description, tags: ["defi", "dex", "liquidity", "base", "x402"] },
      { id: "defi-health", name: "DeFiLlama Protocol TVL & Outflow Oracle", description: BAZAAR_META.defiHealth.description, tags: ["tvl", "defillama", "protocol", "base", "x402"] },
      { id: "base-pairs", name: "Base Network Trending DEX Pair Screener", description: BAZAAR_META.basePairs.description, tags: ["base", "geckoterminal", "pools", "x402"] },
    ],
  };
}

function validatePaidRouteArgs(routeKey, args) {
  if (routeKey === "dexLiquidity") {
    const tok = resolveTokenInput(args.token, args.chain);
    if (!tok.ok) return tok;
    return validateNumericParam(args.trade_usd, 5000, 10, 10_000_000, "trade_usd");
  }
  if (routeKey === "defiHealth") {
    return validateProtocolSlug(args.protocol);
  }
  if (routeKey === "basePairs") {
    const mc = validateNumericParam(args.min_liq, 50_000, 0, 100_000_000, "min_liq");
    if (!mc.ok) return mc;
    return validateNumericParam(args.limit, 10, 1, 20, "limit");
  }
  return { ok: false, reason: "Unknown route" };
}

async function handleMcpPost(request, facilitatorUrl, fetchFn, fallbackUrl = FALLBACK_FACILITATOR) {
  let msg;
  try {
    msg = await request.json();
  } catch {
    return jsonResponse({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  const id = msg?.id ?? null;
  const method = msg?.method;

  if (method === "initialize") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "x402-crypto-intel", version: VERSION },
      },
    });
  }
  if (method === "notifications/initialized") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (method === "tools/list") {
    return jsonResponse({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } });
  }
  if (method === "tools/call") {
    const params = msg.params || {};
    const toolName = params.name;
    const args = params.arguments || {};

    if (toolName === "check_token_spot") {
      try {
        const data = await runCheckTokenSpot(args.token, args.chain, fetchFn);
        return jsonResponse({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data },
        });
      } catch (err) {
        return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32602, message: String(err) } }, 400);
      }
    }

    const toolCfg = {
      analyze_dex_liquidity: { key: "dexLiquidity", meta: BAZAAR_META.dexLiquidity, run: () => runDexLiquidity(args.token, args.chain, args.trade_usd, fetchFn) },
      get_defi_protocol_health: { key: "defiHealth", meta: BAZAAR_META.defiHealth, run: () => runDefiHealth(args.protocol, fetchFn) },
      screen_base_pairs: { key: "basePairs", meta: BAZAAR_META.basePairs, run: () => runBasePairs(args.min_liq, args.limit, fetchFn) },
    }[toolName];

    if (!toolCfg) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } }, 404);
    }

    const paymentInput =
      (params._meta && params._meta["x402/payment"]) ||
      request.headers.get("PAYMENT-SIGNATURE") ||
      request.headers.get("X-PAYMENT") ||
      (params._meta && params._meta.x402Payment) ||
      args._x402_payment;

    const resourceUrl = `${new URL(request.url).origin}/mcp#${toolName}`;
    if (!paymentInput) {
      return mcpPaymentRequiredResponse(id, resourceUrl, toolCfg.meta, params);
    }

    const argCheck = validatePaidRouteArgs(toolCfg.key, args);
    if (!argCheck.ok) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32602, message: argCheck.reason } }, 400);
    }

    const settlement = await verifyAndSettle(paymentInput, resourceUrl, toolCfg.meta, facilitatorUrl, fetchFn, fallbackUrl);
    if (!settlement.ok) {
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: 402, message: "Invalid or unsettled x402 payment", data: settlement.detail } }, 402);
    }

    try {
      const out = await toolCfg.run();
      const paymentResponseMeta = { success: true, network: BASE_NETWORK, settlement: settlement.detail };
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
            structuredContent: out,
            _meta: { "x402/payment-response": paymentResponseMeta },
          },
        },
        200,
        { "PAYMENT-RESPONSE": encodeBase64Json(paymentResponseMeta) }
      );
    } catch (err) {
      const msgText = String(err);
      const status = msgText.includes("NOT_FOUND") ? 404 : 502;
      return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32000, message: msgText } }, status);
    }
  }
  return jsonResponse({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } }, 404);
}

export async function handleRequest(request, env = {}, fetchFn = fetch) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const facilitatorUrl = (env && env.X402_FACILITATOR_URL) || DEFAULT_FACILITATOR;
  const fallbackUrl = (env && env.X402_FALLBACK_FACILITATOR) || FALLBACK_FACILITATOR;

  if (url.pathname === "/health") {
    return jsonResponse({
      status: "ok",
      service: "x402-crypto-intel",
      version: VERSION,
      x402Version: 2,
      mcpEndpoint: `${url.origin}/mcp`,
      network: BASE_NETWORK,
      payTo: PAY_TO,
    });
  }

  if (url.pathname === "/llms.txt") {
    const llms = [
      "# x402 Crypto Intel",
      "",
      "> Paid Remote MCP Server & Multi-Source Base/DeFi DEX Liquidity, Rug-Risk & TVL Oracle (`eip155:8453`, Base Mainnet USDC).",
      "",
      `- Remote MCP (Streamable HTTP): ${url.origin}/mcp`,
      `- Free Token Spot Lookup: ${url.origin}/v1/intel/spot?chain=base&token=AERO`,
      `- Paid Multi-Pool DEX Liquidity & Slippage ($0.008 USDC): ${url.origin}/v1/intel/dex-liquidity?chain=base&token=AERO`,
      `- Paid DeFiLlama Protocol Health ($0.010 USDC): ${url.origin}/v1/intel/defi-health?protocol=morpho`,
      `- Paid Base DEX Pair Screener ($0.015 USDC): ${url.origin}/v1/intel/base-pairs?min_liq=50000&limit=10`,
      `- Discovery Manifest: ${url.origin}/.well-known/x402.json`,
      `- x402 Resource Index: ${url.origin}/.well-known/x402`,
      `- OpenAPI 3.1 Spec: ${url.origin}/openapi.json`,
      `- MCP Server Card: ${url.origin}/.well-known/mcp/server-card.json`,
      `- A2A Agent Card: ${url.origin}/.well-known/agent-card.json`,
    ].join("\n");
    return new Response(llms, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS } });
  }

  if (url.pathname === "/.well-known/x402" && request.method === "GET") {
    return jsonResponse({
      version: 1,
      resources: [
        `${url.origin}/v1/intel/dex-liquidity`,
        `${url.origin}/v1/intel/defi-health`,
        `${url.origin}/v1/intel/base-pairs`,
      ],
      instructions: `x402 v2 Base Mainnet (${BASE_NETWORK}) USDC DeFi liquidity, slippage & TVL oracle. Send GET requests to any resource above to receive HTTP 402 with PAYMENT-REQUIRED, inspect ${url.origin}/openapi.json, or connect via Streamable HTTP MCP at ${url.origin}/mcp.`,
    });
  }

  if (url.pathname === "/openapi.json" && request.method === "GET") {
    return jsonResponse(buildOpenApiSpec(url.origin));
  }

  if ((url.pathname === "/.well-known/mcp/server-card.json" || url.pathname === "/mcp/server-card") && request.method === "GET") {
    return jsonResponse(buildServerCard(url.origin));
  }

  if (url.pathname === "/.well-known/agent-card.json" && request.method === "GET") {
    return jsonResponse(buildAgentCard(url.origin));
  }

  if (url.pathname === "/.well-known/mcp.json") {
    return jsonResponse({
      name: "x402-crypto-intel",
      version: VERSION,
      transport: "streamable-http",
      url: `${url.origin}/mcp`,
      payment: { protocol: "x402", version: 2, network: BASE_NETWORK, asset: BASE_USDC, payTo: PAY_TO },
      tools: MCP_TOOLS,
    });
  }

  if (url.pathname === "/" || url.pathname === "/.well-known/x402.json" || url.pathname === "/.well-known/agent.json") {
    return jsonResponse({
      name: "x402-crypto-intel",
      version: VERSION,
      x402Version: 2,
      description: SERVER_DESCRIPTION,
      network: BASE_NETWORK,
      asset: BASE_USDC,
      payTo: PAY_TO,
      mcp_url: `${url.origin}/mcp`,
      bazaarDiscoverable: true,
      endpoints: [
        { method: "GET", path: "/v1/intel/spot", query: { chain: "base", token: "AERO" }, price_usdc: "0", description: "Free Base/EVM token spot price & top DEX pool lookup." },
        { method: "GET", path: "/v1/intel/dex-liquidity", query: { chain: "base", token: "AERO", trade_usd: "5000" }, price_usdc: BAZAAR_META.dexLiquidity.priceUsd, description: BAZAAR_META.dexLiquidity.description },
        { method: "GET", path: "/v1/intel/defi-health", query: { protocol: "morpho" }, price_usdc: BAZAAR_META.defiHealth.priceUsd, description: BAZAAR_META.defiHealth.description },
        { method: "GET", path: "/v1/intel/base-pairs", query: { min_liq: "50000", limit: "10" }, price_usdc: BAZAAR_META.basePairs.priceUsd, description: BAZAAR_META.basePairs.description },
        { method: "POST", path: "/mcp", description: "Streamable HTTP MCP server (free tools/list + x402-gated paid tools/call)." },
      ],
    });
  }

  if (url.pathname === "/mcp") {
    if (request.method === "POST") {
      return handleMcpPost(request, facilitatorUrl, fetchFn, fallbackUrl);
    }
    return jsonResponse({ error: "Method Not Allowed", allowed: ["POST", "OPTIONS"] }, 405, { Allow: "POST, OPTIONS" });
  }

  if (url.pathname === "/v1/intel/spot" && request.method === "GET") {
    try {
      const out = await runCheckTokenSpot(url.searchParams.get("token"), url.searchParams.get("chain") || "base", fetchFn);
      return jsonResponse(out);
    } catch (err) {
      const msgText = String(err);
      const status = msgText.includes("NOT_FOUND") ? 404 : msgText.includes("INVALID_ARG") ? 400 : 502;
      return jsonResponse({ error: msgText }, status);
    }
  }

  const paidRoutes = {
    "/v1/intel/dex-liquidity": {
      key: "dexLiquidity",
      meta: BAZAAR_META.dexLiquidity,
      extractArgs: () => ({
        token: url.searchParams.get("token"),
        chain: url.searchParams.get("chain") || "base",
        trade_usd: url.searchParams.get("trade_usd"),
      }),
      hasAnyParam: () => Boolean(url.searchParams.get("token") || url.searchParams.get("chain") || url.searchParams.get("trade_usd")),
      execute: (a) => runDexLiquidity(a.token, a.chain, a.trade_usd, fetchFn),
    },
    "/v1/intel/defi-health": {
      key: "defiHealth",
      meta: BAZAAR_META.defiHealth,
      extractArgs: () => ({ protocol: url.searchParams.get("protocol") }),
      hasAnyParam: () => Boolean(url.searchParams.get("protocol")),
      execute: (a) => runDefiHealth(a.protocol, fetchFn),
    },
    "/v1/intel/base-pairs": {
      key: "basePairs",
      meta: BAZAAR_META.basePairs,
      extractArgs: () => ({ min_liq: url.searchParams.get("min_liq"), limit: url.searchParams.get("limit") }),
      hasAnyParam: () => Boolean(url.searchParams.get("min_liq") || url.searchParams.get("limit")),
      execute: (a) => runBasePairs(a.min_liq, a.limit, fetchFn),
    },
  };

  const route = paidRoutes[url.pathname];
  if (route && request.method === "GET") {
    const args = route.extractArgs();
    const canonicalResourceUrl = `${url.origin}${url.pathname}`;
    const paymentHeader = request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");

    if (!paymentHeader) {
      if (route.hasAnyParam()) {
        const argCheck = validatePaidRouteArgs(route.key, args);
        if (!argCheck.ok) return jsonResponse({ error: argCheck.reason }, 400);
      }
      return paymentRequiredResponse(canonicalResourceUrl, route.meta);
    }

    const argCheck = validatePaidRouteArgs(route.key, args);
    if (!argCheck.ok) return jsonResponse({ error: argCheck.reason }, 400);

    const settlement = await verifyAndSettle(paymentHeader, canonicalResourceUrl, route.meta, facilitatorUrl, fetchFn, fallbackUrl);
    if (!settlement.ok) {
      return jsonResponse({ error: "Invalid or unsettled x402 payment", detail: settlement.detail }, 402);
    }

    try {
      const result = await route.execute(args);
      return jsonResponse({ paid: true, result }, 200, {
        "PAYMENT-RESPONSE": encodeBase64Json({ success: true, network: BASE_NETWORK, settlement: settlement.detail }),
      });
    } catch (err) {
      const msgText = String(err);
      const status = msgText.includes("NOT_FOUND") ? 404 : 502;
      return jsonResponse({ error: `Upstream market intel fetch failed: ${msgText}` }, status);
    }
  }

  return jsonResponse({ error: "Not Found" }, 404);
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  },
};
