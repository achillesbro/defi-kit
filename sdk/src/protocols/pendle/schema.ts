import { z } from "zod"
import ethMarkets from "./_ethInfo"
import arb1Markets from "./_arb1Info"
import baseMarkets from "./_baseInfo"

const addresses = (markets: readonly { address: string }[]) =>
  markets.map((market) => market.address) as [string, ...string[]]

export const eth = {
  deposit: z.object({ targets: z.enum(addresses(ethMarkets)).array() }),
}

export const arb1 = {
  deposit: z.object({ targets: z.enum(addresses(arb1Markets)).array() }),
}

export const base = {
  deposit: z.object({ targets: z.enum(addresses(baseMarkets)).array() }),
}
