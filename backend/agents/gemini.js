const { loadSettings } = require('../db/store');

async function callGemini({ systemPrompt, contents, responseMimeType = null }) {
  const settings = loadSettings();
  const apiKey = (settings.geminiApiKey || '').trim();
  if (!apiKey) {
    return { ok: false, reason: 'NO_API_KEY' };
  }

  const model = settings.model || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const payload = {
    contents,
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 1024,
    },
  };

  if (systemPrompt) {
    payload.systemInstruction = {
      parts: [{ text: systemPrompt }],
    };
  }

  if (responseMimeType) {
    payload.generationConfig.responseMimeType = responseMimeType;
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      return { ok: false, reason: 'API_ERROR', error: msg };
    }

    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!text) {
      return { ok: false, reason: 'EMPTY_RESPONSE', error: 'Respons Gemini kosong.' };
    }

    return { ok: true, text, model };
  } catch (err) {
    return { ok: false, reason: 'NETWORK_ERROR', error: err.message };
  }
}

async function testGeminiConnection() {
  const result = await callGemini({
    systemPrompt: 'Balas dengan singkat dalam bahasa Indonesia.',
    contents: [{ role: 'user', parts: [{ text: 'Halo! Jawab dengan kalimat: Koneksi Gemini KosSmart AI berhasil.' }] }],
  });
  return result;
}

module.exports = {
  callGemini,
  testGeminiConnection,
};
