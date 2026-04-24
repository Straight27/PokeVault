// services/pokemonTcgService.js
// Looks up a card on PokémonTCG.io and returns card data + market pricing.
// API docs: https://docs.pokemontcg.io
// Free tier: 20,000 requests/day — more than enough for development.

const POKEMON_TCG_API_KEY = process.env.EXPO_PUBLIC_POKEMON_TCG_KEY;
const BASE_URL = 'https://api.pokemontcg.io/v2';

const headers = {
  'Content-Type': 'application/json',
  'X-Api-Key': POKEMON_TCG_API_KEY,
};

/**
 * Main entry point: takes parsed Vision output and returns a matched card
 * with full pricing data.
 *
 * Strategy:
 *   1. Try exact match by card number (most reliable if Vision caught it)
 *   2. Fall back to fuzzy name search
 *   3. Return the best match with pricing
 *
 * @param {{ name: string, number: string|null }} parsedCard
 * @returns {Promise<CardResult>}
 */
export async function lookupCard({ name, number }) {
  let card = null;

  // Strategy 1: search by number + set total (most precise)
  if (number) {
    const candidates = await searchByNumberCandidates(number);

    if (candidates.length === 1) {
      // Only one match — use it
      card = candidates[0];
    } else if (candidates.length > 1 && name) {
      // Multiple sets share this number+total — use name as tiebreaker
      const nameLower = name.toLowerCase();
      card = candidates.find(c => c.name.toLowerCase().includes(nameLower))
        ?? candidates[0];
    } else if (candidates.length > 0) {
      card = candidates[0];
    }
  }

  // Strategy 2: fall back to name search
  if (!card && name) {
    card = await searchByName(name);
  }

  if (!card) {
    throw new Error(`No card found for "${name}" (number: ${number ?? 'unknown'}). Try rescanning with better lighting.`);
  }

  return formatCardResult(card);
}

/**
 * Returns all candidate cards matching a number + set total.
 * Caller picks the best match using name as a tiebreaker.
 */
async function searchByNumberCandidates(number) {
  const [cardNum, total] = number.split('/');
  const cleanNum = cardNum.replace(/^0+/, ''); // strip leading zeros e.g. "058" → "58"

  const query = total
    ? `number:${cleanNum} set.printedTotal:${parseInt(total)}`
    : `number:${cleanNum}`;

  const url = `${BASE_URL}/cards?q=${encodeURIComponent(query)}&pageSize=10`;
  const res = await fetch(url, { headers });
  const data = await res.json();

  return data.data ?? [];
}

/**
 * Fuzzy name search — good fallback when number isn't detected.
 * Returns the card with the highest market price among name matches
 * (heuristic: most expensive = most notable version, likely what the user has).
 */
async function searchByName(name) {
  // Clean up OCR noise: remove common artifacts
  const cleanName = name
    .replace(/[^a-zA-Z\s\-]/g, '')
    .trim()
    .split(' ')
    .slice(0, 3) // first 3 words is usually enough
    .join(' ');

  const query = `name:"${cleanName}"`;
  const url = `${BASE_URL}/cards?q=${encodeURIComponent(query)}&pageSize=20&orderBy=-cardmarket.prices.averageSellPrice`;

  const res = await fetch(url, { headers });
  const data = await res.json();

  if (!data.data?.length) return null;

  // Prefer cards that have pricing data
  return data.data.find(c => c.tcgplayer?.prices) ?? data.data[0];
}

/**
 * Formats raw API card data into a clean result object for the UI.
 *
 * @param {object} card - raw card from PokémonTCG.io API
 * @returns {CardResult}
 *
 * @typedef {Object} CardResult
 * @property {string} id
 * @property {string} name
 * @property {string} number
 * @property {string} set
 * @property {string} rarity
 * @property {string} imageUrl
 * @property {PriceData} prices
 */
function formatCardResult(card) {
  const tcg = card.tcgplayer?.prices ?? {};
  const market = card.cardmarket?.prices ?? {};

  // TCGPlayer prices come in variants: holofoil, normal, reverseHolofoil, 1stEditionHolofoil
  // Pick the most relevant available variant
  const tcgPrices = tcg.holofoil ?? tcg['1stEditionHolofoil'] ?? tcg.normal ?? tcg.reverseHolofoil ?? null;

  return {
    id: card.id,
    name: card.name,
    number: `${card.number}/${card.set?.printedTotal ?? '??'}`,
    set: card.set?.name ?? 'Unknown Set',
    series: card.set?.series ?? '',
    rarity: card.rarity ?? 'Unknown',
    supertype: card.supertype,
    types: card.types ?? [],
    hp: card.hp ?? null,
    imageUrl: card.images?.large ?? card.images?.small ?? null,

    prices: {
      // TCGPlayer
      tcgMarket: tcgPrices?.market ?? null,
      tcgLow: tcgPrices?.low ?? null,
      tcgMid: tcgPrices?.mid ?? null,
      tcgHigh: tcgPrices?.high ?? null,
      tcgUrl: card.tcgplayer?.url ?? null,

      // Cardmarket (EU)
      cardmarketAvg: market.averageSellPrice ?? null,
      cardmarketLow: market.lowPrice ?? null,
      cardmarketTrend: market.trendPrice ?? null,

      // Last updated
      tcgUpdatedAt: card.tcgplayer?.updatedAt ?? null,
      cardmarketUpdatedAt: card.cardmarket?.updatedAt ?? null,
    },
  };
}