import { env } from '../config/env.js';

export async function callGroq(messages, { temperature = 0.3, maxTokens = 120 } = {}) {
  if (!env.groqApiKey) {
    return null;
  }

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.groqApiKey}`,
    },
    body: JSON.stringify({
      model: env.groqModel,
      messages,
      temperature,
      max_tokens: maxTokens,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const err = new Error(`Groq API error: ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content?.trim() || null;
}
