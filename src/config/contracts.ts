import type { Address } from 'viem';

export const BSC_TESTNET_CHAIN_ID = 97;

export const BSC_TESTNET_EXPLORER_URL = 'https://testnet.bscscan.com';

/** Contracts deployed on BSC Testnet. The demo links to them and signs for them, but never calls them. */
export const PQ_VERIFY_ADDRESS: Address = '0x801Bf600f74e2aAcD204a14c31D7Eb736008E3c7';
export const PQ_REGISTER_ADDRESS: Address = '0x7AD025d237E0219Cf783609f3B099C53DEb04776';
export const FACTORY_ADDRESS: Address = '0x4Aff64D2c1d91532dEDC23b532aB11E9252cfb9b';
export const DEMO_TOKEN_ADDRESS: Address = '0x91585057ae8FDD07e640716964E59b89651dE2C1';

/** Moves approved PQD into the owner's smart account. The upgrade approves it once. */
export const SWEEPER_ADDRESS: Address = '0x65c63De995900D978E24da6D55a9bc5eaFE9dA23';
