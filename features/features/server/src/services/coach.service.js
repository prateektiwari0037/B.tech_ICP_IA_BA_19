export async function explainMoveFromAnalysis({ analysis, ply, apiKey = process.env.AI_API_KEY, model = process.env.AI_MODEL || 'gemini-2.0-flash' }) {
  if (!apiKey) { const error = new Error('AI Coach is not configured. Set AI_API_KEY on the server.'); error.statusCode = 503; throw error; }
  const move = analysis?.moves?.find((item) => item.ply === Number(ply));
  if (!move) { const error = new Error('No engine analysis exists for this move.'); error.statusCode = 404; throw error; }
  const facts = { san: move.san, color: move.color === 'w' ? 'White' : 'Black', classification: move.classification, evaluationCp: move.evalCp, mate: move.mate, engineBestMove: move.bestMoveSan || move.bestMoveUci, principalVariation: move.pv || [], depth: move.depth };
  const prompt = `You are a patient chess coach teaching an approximately 1200-rated player. Explain the move in at most 80 words. Use ONLY these supplied Stockfish facts. Do not invent tactics, threats, variations, or moves. If the data is insufficient, say so. Return JSON with keys summary, bestMove, missedThreat, takeaway.\nFACTS: ${JSON.stringify(facts)}`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 180, responseMimeType: 'application/json' } }),
  });
  if (!response.ok) throw new Error(`AI Coach provider returned HTTP ${response.status}.`);
  const data = await response.json();
  const raw = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '{}';
  try { return JSON.parse(raw); } catch { return { summary: raw.slice(0, 700), bestMove: facts.engineBestMove, takeaway: 'Review the engine variation before applying this idea.' }; }
}
