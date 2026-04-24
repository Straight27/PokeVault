// services/visionService.js
// Sends a captured card image to Google Cloud Vision API
// and extracts structured text (card name, set number, etc.)

const GOOGLE_VISION_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_VISION_KEY;
const VISION_ENDPOINT = `https://vision.googleapis.com/v1/images:annotate?key=${GOOGLE_VISION_API_KEY}`;
/**
 * Sends a base64-encoded image to Google Vision and returns parsed card fields.
 * @param {string} base64Image - base64 string WITHOUT the data:image/... prefix
 * @returns {Promise<{ name: string, number: string|null, hp: string|null, rawText: string }>}
 */
export async function extractTextFromImage(base64Image) {
  const requestBody = {
    requests: [
      {
        image: { content: base64Image },
        features: [
          { type: 'TEXT_DETECTION', maxResults: 20 },
        ],
      },
    ],
  };

  const response = await fetch(VISION_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Vision API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  const annotations = data.responses?.[0]?.textAnnotations;

  if (!annotations || annotations.length === 0) {
    throw new Error('No text detected in image. Try better lighting or a flatter card angle.');
  }

  // First annotation is the full detected text block.
  // Remaining ones are individual words — useful for targeted parsing.
  const fullText = annotations[0].description;
  return parseCardText(fullText);
}

/**
 * Parses the raw Vision text dump into structured card fields.
 * Pokémon cards have a consistent layout we can exploit:
 *   - Card name is usually the largest text (first meaningful line)
 *   - Set number looks like "123/189" or "SV01"
 *   - HP is always a number preceded or followed by "HP"
 *
 * @param {string} rawText - full text block returned by Vision
 * @returns {{ name: string|null, number: string|null, hp: string|null, rawText: string }}
 */
function parseCardText(rawText) {
  const lines = rawText
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  // Card name: first non-trivial line (skip single chars, numbers-only, common labels)
  const skipPatterns = /^(hp|basic|stage|item|trainer|supporter|stadium|energy|\d+)$/i;
  const name = lines.find(l => l.length > 2 && !skipPatterns.test(l) && !/^\d+$/.test(l)) ?? null;

  // Set number: pattern like 123/189, 025/078, SV045, TG01/TG30
  const numberMatch = rawText.match(/\b(\d{1,3}\/\d{1,3}|[A-Z]{1,3}\d{2,4}\/[A-Z]{0,3}\d{2,4}|[A-Z]{1,3}\d{2,4})\b/);
  const number = numberMatch?.[1] ?? null;

  // HP: Pokémon cards print HP as e.g. "230 HP" or "HP 230"
  const hpMatch = rawText.match(/\b(\d{2,3})\s*HP\b|\bHP\s*(\d{2,3})\b/i);
  const hp = hpMatch?.[1] ?? hpMatch?.[2] ?? null;

  return { name, number, hp, rawText };
}
