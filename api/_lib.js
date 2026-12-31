// Shared by the three AI endpoints. Keys stay on the server and are never sent to the browser.
import '../public/js/levels.js';

const GEMMA_MODEL = process.env.GEMMA_MODEL || 'gemma-4-26b-a4b-it';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const findLevel = (id) => {
  const level = globalThis.HMC.LEVELS.find((l) => l.id === id);
  if (!level) throw new ApiError(400, 'Unknown level.');
  return level;
};

export const clip = (value, max = 6000) => String(value ?? '').slice(0, max);

export const report = (body) => JSON.stringify({ attacks: body.attacks, legit: body.legit }).slice(0, 4000);

export async function gemma(system, prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ApiError(503, 'no Gemma API key is set up on this server.');
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } },
  });
  // Google sometimes answers 503 "high demand". Try both hosted Gemma models, twice each.
  const models = [...new Set([GEMMA_MODEL, 'gemma-4-26b-a4b-it', 'gemma-4-31b-it'])];
  let status = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const model of models) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body,
          signal: AbortSignal.timeout(12000),
        });
        status = response.status;
        if (!response.ok) {
          if (status === 429 || status >= 500) continue;
          break;
        }
        const data = await response.json();
        const text = (data.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
        if (text) return text;
      } catch {
        status = status || 504;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  throw new ApiError(502, `Gemma is busy right now (${status || 'no answer'}). Try again in a moment.`);
}

export async function cortex(system, prompt) {
  const { SNOWFLAKE_ACCOUNT: account, SNOWFLAKE_PAT: token } = process.env;
  if (!account || !token) throw new ApiError(503, 'no Snowflake account is set up on this server.');
  const response = await fetch(`https://${account}.snowflakecomputing.com/api/v2/cortex/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      model: process.env.SNOWFLAKE_MODEL || 'llama3.1-8b',
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new ApiError(502, `Snowflake returned an error (${response.status}).`);
  const text = (await response.json()).choices?.[0]?.message?.content?.trim();
  if (!text) throw new ApiError(502, 'Snowflake returned an empty answer.');
  return text;
}

// Wraps a function of the request body into a (req, res) handler.
export const endpoint = (work) => async (req, res) => {
  try {
    if (req.method !== 'POST') throw new ApiError(405, 'Use POST.');
    res.status(200).json(await work(req.body ?? {}));
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: status === 500 ? 'Something went wrong.' : error.message });
  }
};
