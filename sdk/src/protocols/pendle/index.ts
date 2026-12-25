import { NotFoundError } from "../../errors"
import ethMarkets from "./_ethInfo"
import arb1Markets from "./_arb1Info"
import baseMarkets from "./_baseInfo"
import { EthMarket, Arb1Market, BaseMarket, Market } from "./types"
import { deposit } from "./actions"

// Market names are not unique (same asset, different maturities), so markets
// are only ever identified by their address.
export const findMarket = (
  markets: readonly Market[],
  address: string
): Market => {
  const market = markets.find(
    (market) => market.address.toLowerCase() === address.toLowerCase()
  )
  if (!market) {
    throw new NotFoundError(`Market not found: ${address}`)
  }
  return market
}

export const eth = {
  deposit: async ({ targets }: { targets: EthMarket["address"][] }) => {
    return deposit(targets.map((target) => findMarket(ethMarkets, target)))
  },
}

export const arb1 = {
  deposit: async ({ targets }: { targets: Arb1Market["address"][] }) => {
    return deposit(targets.map((target) => findMarket(arb1Markets, target)))
  },
}

export const base = {
  deposit: async ({ targets }: { targets: BaseMarket["address"][] }) => {
    return deposit(targets.map((target) => findMarket(baseMarkets, target)))
  },
}
