import requests
from defabipedia import Chain
from karpatkit.functions import get_contract, get_symbol
from karpatkit.node import get_node
from lib.dump import dump

# Active markets as listed by Pendle. Only used for discovering market addresses and names,
# everything a permission is scoped to (PT, YT, SY, tokens) is read from the chain.
API_URL = "https://api-v2.pendle.finance/core/v1/{chain_id}/markets/active"

CHAIN_IDS = {
    Chain.ETHEREUM: 1,
    Chain.ARBITRUM: 42161,
    Chain.BASE: 8453,
}

ZERO_ADDRESS = "0x0000000000000000000000000000000000000000"

MARKET_ABI = '[{"inputs":[],"name":"readTokens","outputs":[{"internalType":"address","name":"_SY","type":"address"},{"internalType":"address","name":"_PT","type":"address"},{"internalType":"address","name":"_YT","type":"address"}],"stateMutability":"view","type":"function"}]'
SY_ABI = '[{"inputs":[],"name":"getTokensIn","outputs":[{"internalType":"address[]","name":"","type":"address[]"}],"stateMutability":"view","type":"function"},{"inputs":[],"name":"getTokensOut","outputs":[{"internalType":"address[]","name":"","type":"address[]"}],"stateMutability":"view","type":"function"}]'


def tokens(addresses, chain, web3):
    # The native token (zero address) is left out: the kit does not allow sending value to the router.
    return [
        {
            "address": web3.to_checksum_address(address),
            "symbol": get_symbol(address, chain, web3=web3),
        }
        for address in addresses
        if address != ZERO_ADDRESS
    ]


def protocol_data(chain):
    web3 = get_node(chain)
    response = requests.get(API_URL.format(chain_id=CHAIN_IDS[chain]), timeout=30)
    response.raise_for_status()
    markets = response.json()["markets"]

    result = []
    # sort for stable diffs between runs
    for market in sorted(markets, key=lambda m: (m["name"].lower(), m["expiry"], m["address"])):
        address = web3.to_checksum_address(market["address"])
        try:
            sy, pt, yt = get_contract(address, chain, web3=web3, abi=MARKET_ABI).functions.readTokens().call()
            sy_contract = get_contract(sy, chain, web3=web3, abi=SY_ABI)
            result.append({
                "address": address,
                "name": market["name"],
                "expiry": market["expiry"][:10],
                "pt": web3.to_checksum_address(pt),
                "yt": web3.to_checksum_address(yt),
                "sy": web3.to_checksum_address(sy),
                "tokensIn": tokens(sy_contract.functions.getTokensIn().call(), chain, web3),
                "tokensOut": tokens(sy_contract.functions.getTokensOut().call(), chain, web3),
            })
        except Exception as e:
            print(f"Error processing market {address}: {e}")

    suffixes = {
        Chain.ETHEREUM: '_ethInfo.ts',
        Chain.ARBITRUM: '_arb1Info.ts',
        Chain.BASE: '_baseInfo.ts',
    }
    dump(result, 'pendle', suffixes[chain])


for chain in [Chain.ETHEREUM, Chain.ARBITRUM, Chain.BASE]:
    protocol_data(chain)
