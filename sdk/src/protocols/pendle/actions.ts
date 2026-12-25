import { allow } from "zodiac-roles-sdk/kit"
import { c, Permission } from "zodiac-roles-sdk"
import { allowErc20Approve, oneOf } from "../../conditions"
import { contracts } from "../../../eth-sdk/config"
import { Market } from "./types"

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000"

// The router is deployed at the same address on all chains
const router = contracts.mainnet.pendle.routerV4

// The router forwards `swapData` to an external swap aggregator, whose calldata
// cannot be scoped. We only allow `SwapType.NONE`, so the token goes straight
// in/out of the market's SY and none of the aggregator fields are used.
const noAggregator = {
  pendleSwap: ZERO_ADDRESS,
  swapData: { swapType: 0 },
} as const

// A limit order fill trades at whatever rate the (arbitrary) maker signed and
// lets the caller pick the limit router contract. We only allow the exact empty
// struct, so all volume goes through the market's AMM.
const noLimitOrders = c.eq({
  limitRouter: ZERO_ADDRESS,
  epsSkipMarket: 0,
  normalFills: [],
  flashFills: [],
  optData: "0x",
})

// `tokenIn` and `tokenMintSy` (resp. `tokenOut` and `tokenRedeemSy`) must be the
// same token, otherwise the router would pull one token but mint SY from another.
const tokenInput = (tokens: `0x${string}`[]) =>
  oneOf(
    tokens.map((token) => ({
      tokenIn: token,
      tokenMintSy: token,
      ...noAggregator,
    }))
  )

const tokenOutput = (tokens: `0x${string}`[]) =>
  oneOf(
    tokens.map((token) => ({
      tokenOut: token,
      tokenRedeemSy: token,
      ...noAggregator,
    }))
  )

const unique = <T>(values: T[]) => [...new Set(values)]

// All markets share a single condition per router function: a role can hold at
// most 256 condition nodes per function, and one branch per market would use
// that up after 3 markets. Tokens are therefore not tied to their market here.
// They don't need to be: a market's SY reverts on tokens it does not support.
export const deposit = (markets: readonly Market[]): Permission[] => {
  if (markets.length === 0) return []

  const tokensIn = unique(
    markets.flatMap((market) => market.tokensIn.map((token) => token.address))
  )
  const tokensOut = unique(
    markets.flatMap((market) => market.tokensOut.map((token) => token.address))
  )
  const marketAddresses = oneOf(markets.map((market) => market.address))

  return [
    ...allowErc20Approve(
      unique([...tokensIn, ...markets.map((market) => market.pt)]),
      [router]
    ),

    // Buy PT
    allow.mainnet.pendle.routerV4.swapExactTokenForPt(
      c.avatar,
      marketAddresses,
      undefined,
      // `guessOffchain: 0` together with the empty limit order data makes the
      // router compute the swap on-chain and ignore all other fields. With an
      // off-chain guess, a sloppy `eps` would leave part of the input in the market.
      { guessOffchain: 0 },
      tokenInput(tokensIn),
      noLimitOrders
    ),

    // Sell PT before maturity
    allow.mainnet.pendle.routerV4.swapExactPtForToken(
      c.avatar,
      marketAddresses,
      undefined,
      tokenOutput(tokensOut),
      noLimitOrders
    ),

    // Redeem PT at maturity
    allow.mainnet.pendle.routerV4.redeemPyToToken(
      c.avatar,
      oneOf(markets.map((market) => market.yt)),
      undefined,
      tokenOutput(tokensOut)
    ),
  ]
}
