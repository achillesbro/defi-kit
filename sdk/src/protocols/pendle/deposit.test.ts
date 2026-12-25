import { Contract, parseEther } from "ethers"
import { eth } from "."
import ethMarkets from "./_ethInfo"
import { wallets } from "../../../test/wallets"
import { applyPermissions, stealErc20 } from "../../../test/helpers"
import { contracts } from "../../../eth-sdk/config"
import { Status } from "../../../test/types"
import { eth as kit } from "../../../test/kit"
import { getProvider } from "../../../test/provider"
import { Chain } from "../../../src"

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000"
const router = contracts.mainnet.pendle.routerV4
const weth = contracts.mainnet.weth
// official Pendle contracts that must not be reachable through the role
const pendleSwap = "0xd4F480965D2347d421F1bEC7F545682E5Ec2151D"
const limitRouter = "0x000000000000c9B3E2C3Ec88B1B4c0cD853f4321"

const market = ethMarkets.find(
  (market) => market.address === "0x34280882267ffa6383B363E278B027Be083bBe3b" // wstETH, 30 Dec 2027
)!
const otherMarket = ethMarkets.find((other) => other.sy !== market.sy)!
const wstEth = market.tokensOut[1].address

const approx = {
  guessMin: 0,
  guessMax: 2n ** 256n - 1n,
  guessOffchain: 0,
  maxIteration: 256,
  eps: 10n ** 14n,
}
const noSwap = {
  swapType: 0,
  extRouter: ZERO_ADDRESS,
  extCalldata: "0x",
  needScale: false,
}
const input = {
  tokenIn: weth,
  netTokenIn: parseEther("1"),
  tokenMintSy: weth,
  pendleSwap: ZERO_ADDRESS,
  swapData: noSwap,
}
const output = {
  tokenOut: wstEth,
  minTokenOut: 0,
  tokenRedeemSy: wstEth,
  pendleSwap: ZERO_ADDRESS,
  swapData: noSwap,
}
const noLimit = {
  limitRouter: ZERO_ADDRESS,
  epsSkipMarket: 0,
  normalFills: [],
  flashFills: [],
  optData: "0x",
}

const balanceOf = (token: string) =>
  new Contract(
    token,
    ["function balanceOf(address) view returns (uint256)"],
    getProvider(Chain.eth)
  ).balanceOf(wallets.avatar) as Promise<bigint>

describe("pendle", () => {
  describe("deposit", () => {
    beforeAll(async () => {
      await applyPermissions(
        Chain.eth,
        await eth.deposit({ targets: [market.address] })
      )
      await stealErc20(
        Chain.eth,
        weth,
        parseEther("2"),
        contracts.mainnet.balancerV2.vault
      )
    })

    it("only allows approving the router", async () => {
      await expect(
        kit.asMember.weth.approve(router, parseEther("2"))
      ).not.toRevert()
      await expect(
        kit.asMember.weth.approve(wallets.other, parseEther("2"))
      ).toBeForbidden(Status.ParameterNotAllowed)
    })

    it("allows buying PT with a token the SY accepts", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          approx,
          input,
          noLimit
        )
      ).not.toRevert()
      // PT trades at a discount, so 1 WETH buys more than 0.8 PT-wstETH
      expect(await balanceOf(market.pt)).toBeGreaterThan(parseEther("0.8"))
    })

    it("does not allow buying PT for another receiver", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.other,
          market.address,
          0,
          approx,
          input,
          noLimit
        )
      ).toBeForbidden(Status.ParameterNotAllowed)
    })

    it("does not allow markets that are not targeted", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          otherMarket.address,
          0,
          approx,
          input,
          noLimit
        )
      ).toBeForbidden(Status.ParameterNotAllowed)
    })

    it("does not allow routing through a swap aggregator", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          approx,
          {
            ...input,
            pendleSwap,
            swapData: { ...noSwap, swapType: 1, extRouter: wallets.other },
          },
          noLimit
        )
      ).toBeForbidden()

      // swap type alone is not enough to get through either
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          approx,
          { ...input, swapData: { ...noSwap, swapType: 1 } },
          noLimit
        )
      ).toBeForbidden()
    })

    it("does not allow minting SY from a different token than the one pulled", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          approx,
          { ...input, tokenMintSy: wstEth },
          noLimit
        )
      ).toBeForbidden()
    })

    it("does not allow tokens the SY does not accept", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          approx,
          {
            ...input,
            tokenIn: contracts.mainnet.usdc,
            tokenMintSy: contracts.mainnet.usdc,
          },
          noLimit
        )
      ).toBeForbidden()
    })

    it("does not allow limit order fills", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          approx,
          input,
          { ...noLimit, limitRouter }
        )
      ).toBeForbidden(Status.ParameterNotAllowed)

      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          approx,
          input,
          { ...noLimit, optData: "0x01" }
        )
      ).toBeForbidden(Status.ParameterNotAllowed)
    })

    it("does not allow off-chain approximation guesses", async () => {
      await expect(
        kit.asMember.pendle.routerV4.swapExactTokenForPt(
          wallets.avatar,
          market.address,
          0,
          { ...approx, guessOffchain: 1 },
          input,
          noLimit
        )
      ).toBeForbidden(Status.ParameterNotAllowed)
    })

    it("allows selling PT back to the avatar only", async () => {
      const pt = await balanceOf(market.pt)
      await expect(
        kit.asMember.weth.attach(market.pt).approve(router, pt)
      ).not.toRevert()

      await expect(
        kit.asMember.pendle.routerV4.swapExactPtForToken(
          wallets.other,
          market.address,
          pt / 2n,
          output,
          noLimit
        )
      ).toBeForbidden(Status.ParameterNotAllowed)

      await expect(
        kit.asMember.pendle.routerV4.swapExactPtForToken(
          wallets.avatar,
          market.address,
          pt / 2n,
          { ...output, pendleSwap, swapData: { ...noSwap, swapType: 1 } },
          noLimit
        )
      ).toBeForbidden()

      await expect(
        kit.asMember.pendle.routerV4.swapExactPtForToken(
          wallets.avatar,
          market.address,
          pt / 2n,
          output,
          noLimit
        )
      ).not.toRevert()
      expect(await balanceOf(wstEth)).toBeGreaterThan(0n)
      expect(await balanceOf(market.pt)).toBeLessThan(pt)
    })

    it("allows redeeming PT of targeted markets to the avatar only", async () => {
      // not testing the outcome: before maturity redeeming also burns YT, which the avatar does not hold
      await expect(
        kit.asMember.pendle.routerV4.redeemPyToToken(
          wallets.avatar,
          market.yt,
          1,
          output
        )
      ).toBeAllowed()

      await expect(
        kit.asMember.pendle.routerV4.redeemPyToToken(
          wallets.other,
          market.yt,
          1,
          output
        )
      ).toBeForbidden(Status.ParameterNotAllowed)

      await expect(
        kit.asMember.pendle.routerV4.redeemPyToToken(
          wallets.avatar,
          otherMarket.yt,
          1,
          output
        )
      ).toBeForbidden(Status.ParameterNotAllowed)
    })
  })
})
