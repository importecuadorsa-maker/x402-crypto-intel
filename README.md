# x402 Crypto Intel

Multi-source Base & DeFi DEX liquidity depth, slippage/rug-risk, and protocol TVL oracle exposed as a **Paid Remote MCP Server** and REST API with native **x402 v2 Base Mainnet USDC** settlement.

- **Remote MCP Endpoint**: `https://x402-crypto-intel.xiaolin-tools.workers.dev/mcp`
- **Network**: Base Mainnet (`eip155:8453`) · **Asset**: Native USDC (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`)
- **Receiver**: `0x2433dAA9832b62AA506C3691EE40141b549a2f96`

## Endpoints & Tools

| Tool / Route | Price (USDC) | Purpose |
| :--- | :---: | :--- |
| `check_token_spot` (`GET /v1/intel/spot`) | **Free** | Real-time token spot USD price & top DEX pool lookup |
| `analyze_dex_liquidity` (`GET /v1/intel/dex-liquidity`) | **$0.008** | Multi-pool liquidity depth, price impact estimate & rug-risk flags |
| `get_defi_protocol_health` (`GET /v1/intel/defi-health`) | **$0.010** | DeFiLlama protocol TVL, Base share & 1d/7d/30d outflow health |
| `screen_base_pairs` (`GET /v1/intel/base-pairs`) | **$0.015** | GeckoTerminal Base trending DEX pair screener with min-liquidity filter |

> Objective on-chain and DEX telemetry only — does not constitute financial advice or execute orders.
