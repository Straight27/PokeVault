// services/scanService.js
// Orchestrates the full scan → identify → price loop.
// Call scanCard() with a base64 image and get back a priced card result.

import { extractTextFromImage } from './visionService';
import { lookupCard } from './pokemonTcgService';

/**
 * Full pipeline: image → text → card identity → price
 *
 * @param {string} base64Image - base64 image string (no data URI prefix)
 * @returns {Promise<ScanResult>}
 *
 * @typedef {Object} ScanResult
 * @property {'success'|'partial'|'error'} status
 * @property {object|null} card       - formatted card + pricing (if found)
 * @property {object|null} parsed     - raw Vision parse result (for debugging)
 * @property {string|null} error      - human-readable error if status === 'error'
 */
export async function scanCard(base64Image) {
  // Step 1: Extract text from image via Google Vision
  let parsed;
  try {
    parsed = await extractTextFromImage(base64Image);
  } catch (err) {
    return {
      status: 'error',
      card: null,
      parsed: null,
      error: `Image recognition failed: ${err.message}`,
    };
  }

  // Sanity check — did we get a usable card name?
  if (!parsed.name && !parsed.number) {
    return {
      status: 'error',
      card: null,
      parsed,
      error: 'Could not detect a card name or number. Try better lighting, hold the card flat, and make sure the full card is in frame.',
    };
  }

  // Step 2: Look up the card + pricing on PokémonTCG.io
  let card;
  try {
    card = await lookupCard(parsed);
  } catch (err) {
    // Vision worked but TCG lookup failed — return partial so UI can let
    // the user correct the name manually
    return {
      status: 'partial',
      card: null,
      parsed,
      error: err.message,
    };
  }

  return {
    status: 'success',
    card,
    parsed,
    error: null,
  };
}
