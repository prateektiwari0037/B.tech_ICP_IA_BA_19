import { Chess } from 'chess.js';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ANALYSIS_STATUSES, Analysis } from '../models/Analysis.js';
import { GAME_STATUSES, Game } from '../models/Game.js';
import { HttpError } from '../utils/httpErrors.js';
import { uciToSan } from './analysis.service.js';

/**
 * Validate a Stockfish Principal Variation (PV) using chess.js.
 * Stops immediately if any move is illegal, preventing fabricated/hallucinated lines.
 */
export function validatePvWithChessJs(fenBefore, pvUciList = []) {
  const validPvUci = [];
  const validPvSan = [];
  if (!fenBefore || !Array.isArray(pvUciList)) {
    return { validPvUci, validPvSan };
  }

  let chess;
  try {
    chess = new Chess(fenBefore);
  } catch {
    return { validPvUci, validPvSan };
  }

  for (const rawUci of pvUciList.slice(0, 6)) {
    const uci = String(rawUci || '').trim();
    if (uci.length < 4) break;
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      });
      if (!move) break;
      validPvUci.push(`${move.from}${move.to}${move.promotion || ''}`);
      validPvSan.push(move.san);
    } catch {
      break;
    }
  }

  return { validPvUci, validPvSan };
}

function formatEvalText(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = (Number(cp || 0) / 100).toFixed(2);
  return Number(pawns) > 0 ? `+${pawns}` : `${pawns}`;
}

/**
 * Build a strictly grounded explanation directly from Stockfish facts when
 * an external LLM provider is unconfigured or unavailable.
 */
export function buildEngineFallbackExplanation(facts) {
  const {
    playedSan,
    colorLabel,
    classification,
    cpLoss,
    bestMoveSan,
    evalBeforeText,
    evalAfterText,
    validPvSan,
  } = facts;

  const lossPawns = (Number(cpLoss || 0) / 100).toFixed(2);
  const pvText = validPvSan.length ? validPvSan.join(' ') : bestMoveSan || playedSan;

  let whyBad;
  if (classification === 'best' || classification === 'excellent') {
    whyBad = `${colorLabel}'s move ${playedSan} was ${classification}, keeping the evaluation at ${evalAfterText} (eval shift ${lossPawns} pawns).`;
  } else if (classification === 'good') {
    whyBad = `${colorLabel} played ${playedSan} (good), shifting the evaluation from ${evalBeforeText} to ${evalAfterText} (${lossPawns} pawns loss).`;
  } else {
    whyBad = `${colorLabel}'s ${playedSan} is classified as a ${classification}: the evaluation shifted from ${evalBeforeText} to ${evalAfterText} (${lossPawns} pawns loss).`;
  }

  const bestMove =
    bestMoveSan && bestMoveSan !== playedSan
      ? `${bestMoveSan} (engine line: ${pvText})`
      : `${playedSan} (matches engine top choice)`;

  const missedThreat =
    bestMoveSan && bestMoveSan !== playedSan && validPvSan.length > 0
      ? `Instead of ${playedSan}, the engine preferred ${bestMoveSan} followed by ${validPvSan.slice(1, 4).join(' ') || 'stronger piece coordination'}.`
      : `No stronger tactical continuation was found by Stockfish over ${playedSan}.`;

  const takeaway =
    classification === 'blunder' || classification === 'mistake'
      ? `Before committing to ${playedSan}, compare candidate moves like ${bestMoveSan || playedSan} and check your opponent's immediate replies.`
      : `Solid calculation — continue verifying forcing checks, captures, and threats before moving.`;

  return {
    summary: whyBad,
    whyBad,
    bestMove,
    missedThreat,
    takeaway,
    improvement: takeaway,
    validatedPv: validPvSan,
    source: 'engine-fallback',
  };
}

const DEFAULT_GROQ_MODELS = [
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
];

function extractJsonObject(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('LLM returned non-JSON coaching response.');
  }
}

function buildCandidateModels(primaryModel, provider = 'groq') {
  const seen = new Set();
  const list = [];
  const defaults = provider === 'gemini' ? DEFAULT_GEMINI_MODELS : DEFAULT_GROQ_MODELS;
  for (const candidate of [primaryModel, ...defaults]) {
    const name = String(candidate || '').trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      list.push(name);
    }
  }
  return list;
}

async function requestStructuredLlmJson({
  systemPrompt,
  userPrompt,
  provider = env.aiProvider,
  apiKey = env.aiApiKey,
  model = env.aiModel,
  fetchImpl = fetch,
}) {
  const trimmedApiKey = String(apiKey || '').trim();
  const activeProvider =
    String(provider || 'groq').toLowerCase() === 'gemini' ? 'gemini' : 'groq';

  if (!trimmedApiKey) {
    throw new Error('AI_API_KEY is not configured on the server.');
  }

  const candidates = buildCandidateModels(model, activeProvider);
  let lastError = null;

  for (const candidateModel of candidates) {
    try {
      const response =
        activeProvider === 'gemini'
          ? await fetchImpl(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                candidateModel
              )}:generateContent?key=${encodeURIComponent(trimmedApiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [
                    { parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] },
                  ],
                  generationConfig: {
                    temperature: 0.25,
                    maxOutputTokens: 1024,
                    responseMimeType: 'application/json',
                  },
                }),
              }
            )
          : await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${trimmedApiKey}`,
              },
              body: JSON.stringify({
                model: candidateModel,
                temperature: 0.25,
                max_tokens: 1200,
                response_format: { type: 'json_object' },
                messages: [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: userPrompt },
                ],
              }),
            });

      if (!response.ok) {
        const retryable = [404, 429, 500, 502, 503, 504].includes(response.status);
        lastError = new Error(
          `LLM provider returned HTTP ${response.status} (${candidateModel})`
        );
        if (retryable) {
          continue;
        }
        throw lastError;
      }

      const json = await response.json();
      const rawText =
        activeProvider === 'gemini'
          ? json?.candidates?.[0]?.content?.parts
              ?.map((p) => p.text || '')
              .join('') || ''
          : json?.choices?.[0]?.message?.content || '';
      return {
        parsed: extractJsonObject(rawText),
        modelUsed: candidateModel,
        providerUsed: activeProvider,
      };
    } catch (err) {
      lastError = err;
      if (/HTTP 40[013]/.test(String(err?.message || ''))) {
        break;
      }
    }
  }

  throw lastError || new Error('LLM provider failed.');
}

/**
 * Generate or return a cached AI Coach explanation grounded strictly in Stockfish data.
 */
export async function explainMoveWithCoach({
  gameId,
  ply,
  forceRetry = false,
  provider = env.aiProvider,
  apiKey = env.aiApiKey,
  model = env.aiModel,
  GameModel = Game,
  AnalysisModel = Analysis,
  fetchImpl = fetch,
}) {
  if (!mongoose.isValidObjectId(gameId)) {
    throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
  }

  const game = await GameModel.findById(gameId).lean();
  if (!game) {
    throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
  }

  // Requirement: Prevent access to AI assistance for ongoing rated games (and active games).
  if (game.status !== GAME_STATUSES.FINISHED) {
    throw new HttpError(
      403,
      'AI_ASSISTANCE_FORBIDDEN',
      'AI Coach is disabled while a game is still in progress.'
    );
  }

  const analysis = await AnalysisModel.findOne({ gameId }).lean();
  if (!analysis || analysis.status !== ANALYSIS_STATUSES.COMPLETED) {
    throw new HttpError(
      409,
      'ANALYSIS_REQUIRED',
      'Completed Stockfish analysis is required before requesting AI Coach explanations.'
    );
  }

  const targetPly = Number(ply);
  const move = (analysis.moves || []).find((m) => m.ply === targetPly);
  if (!move) {
    throw new HttpError(404, 'NOT_FOUND', `Move at ply ${targetPly} was not found.`);
  }

  const trimmedApiKey = String(apiKey || '').trim();

  // Check persistent MongoDB explanation cache first.
  // If an API key is configured, re-try stale engine-fallback entries automatically.
  const cachedEntry = (analysis.coachExplanations || []).find(
    (entry) => entry.ply === targetPly
  );
  if (
    cachedEntry &&
    (cachedEntry.source === 'llm' || (!forceRetry && !trimmedApiKey))
  ) {
    return {
      ...cachedEntry,
      cached: true,
    };
  }

  // Validate engine PV and best move using chess.js
  const bestMoveSan =
    move.bestMoveSan || uciToSan(move.fenBefore, move.bestMoveUci) || move.san;
  const { validPvSan } = validatePvWithChessJs(move.fenBefore, move.pv || []);
  const evalBeforeText = formatEvalText(move.evalBeforeCp, move.mateBefore);
  const evalAfterText = formatEvalText(move.evalAfterCp, move.mateAfter);

  const facts = {
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    playedSan: move.san,
    playedUci: move.uci,
    colorLabel: move.color === 'w' ? 'White' : 'Black',
    classification: move.classification,
    cpLoss: move.cpLoss,
    evalBeforeText,
    evalAfterText,
    bestMoveUci: move.bestMoveUci,
    bestMoveSan,
    validPvSan,
    depth: move.depth || analysis.depth || 12,
  };

  let explanation;
  let fallbackReason = null;

  if (!trimmedApiKey) {
    fallbackReason = 'AI_API_KEY is not configured on the server.';
    explanation = buildEngineFallbackExplanation(facts);
  } else {
    const systemPrompt =
      'You are an accurate chess coach. Respond strictly with valid JSON matching keys: whyBad, bestMove, missedThreat, takeaway.';
    const userPrompt = [
      'You are a chess coach explaining a move to a ~1200 Elo player.',
      'Explain in <= 85 words in simple, actionable language.',
      'STRICT GROUNDING RULE: Use ONLY the supplied Stockfish facts and validated SAN moves below.',
      'NEVER invent chess moves, tactics, or evaluations not present in FACTS.',
      'Return strict JSON with keys: whyBad, bestMove, missedThreat, takeaway.',
      `FACTS: ${JSON.stringify(facts)}`,
    ].join('\n');

    try {
      const { parsed } = await requestStructuredLlmJson({
        systemPrompt,
        userPrompt,
        provider,
        apiKey: trimmedApiKey,
        model,
        fetchImpl,
      });

      explanation = {
        summary: String(parsed.whyBad || parsed.summary || '').slice(0, 700),
        whyBad: String(parsed.whyBad || parsed.summary || '').slice(0, 700),
        bestMove: String(parsed.bestMove || bestMoveSan).slice(0, 300),
        missedThreat: String(parsed.missedThreat || '').slice(0, 500),
        takeaway: String(parsed.takeaway || '').slice(0, 400),
        improvement: String(parsed.takeaway || '').slice(0, 400),
        validatedPv: validPvSan,
        source: 'llm',
      };
    } catch (err) {
      fallbackReason = err?.message || 'LLM provider failed.';
      explanation = buildEngineFallbackExplanation(facts);
    }
  }

  const cachePayload = {
    ply: targetPly,
    ...explanation,
    createdAt: new Date(),
  };

  // Persist into Analysis.coachExplanations (replace any previous entry for this ply)
  const filtered = (analysis.coachExplanations || []).filter(
    (item) => item.ply !== targetPly
  );
  filtered.push(cachePayload);
  await AnalysisModel.updateOne(
    { _id: analysis._id },
    { $set: { coachExplanations: filtered } }
  );

  return {
    ...cachePayload,
    cached: false,
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

function pickLegalSuggestedMove(legalMoves = [], candidateRaw = '') {
  if (!Array.isArray(legalMoves) || legalMoves.length === 0) return null;

  const cleaned = String(candidateRaw || '').trim();
  if (cleaned) {
    const exact = legalMoves.find(
      (m) =>
        m.san === cleaned ||
        m.san.replace(/[+#]$/, '') === cleaned.replace(/[+#]$/, '') ||
        `${m.from}${m.to}${m.promotion || ''}` === cleaned.toLowerCase()
    );
    if (exact) {
      return {
        san: exact.san,
        uci: `${exact.from}${exact.to}${exact.promotion || ''}`,
        from: exact.from,
        to: exact.to,
      };
    }
  }

  return null;
}

function pickHelpfulFallbackMove(legalMoves = []) {
  if (!legalMoves.length) return null;
  const check = legalMoves.find((m) => m.san.includes('#') || m.san.includes('+'));
  if (check) return check;
  const castle = legalMoves.find((m) => m.san === 'O-O' || m.san === 'O-O-O');
  if (castle) return castle;
  const centerPush = legalMoves.find((m) =>
    ['e4', 'd4', 'e5', 'd5', 'Nf3', 'Nc3', 'Nf6', 'Nc6'].includes(m.san)
  );
  if (centerPush) return centerPush;
  const capture = legalMoves.find((m) => Boolean(m.captured));
  return capture || legalMoves[0];
}

function buildTutorFallbackResponse({
  question,
  topic,
  skillLevel,
  fen,
  sideToMove,
  isCheck,
  isCheckmate,
  isStalemate,
  legalMoves,
}) {
  const q = `${topic || ''} ${question || ''}`.toLowerCase();
  const fallbackMoveObj = pickHelpfulFallbackMove(legalMoves);
  const suggestedMove = fallbackMoveObj
    ? {
        san: fallbackMoveObj.san,
        uci: `${fallbackMoveObj.from}${fallbackMoveObj.to}${fallbackMoveObj.promotion || ''}`,
        from: fallbackMoveObj.from,
        to: fallbackMoveObj.to,
      }
    : null;

  let answer;
  let keyTakeaway;
  let nextStep;

  if (isCheckmate) {
    answer = `This position is checkmate! ${sideToMove === 'White' ? 'Black' : 'White'} has trapped the ${sideToMove} king so it cannot escape capture, block the attack, or capture the attacker.`;
    keyTakeaway = 'Checkmate ends the game immediately regardless of material count.';
    nextStep = 'Reset the board or choose the next lesson to practice spotting checkmates.';
  } else if (isStalemate) {
    answer = `This position is stalemate — ${sideToMove} has zero legal moves, yet their king is not in check. In chess, stalemate is an immediate draw!`;
    keyTakeaway = 'When winning, always leave the opponent’s king either in check or with at least one legal square to avoid accidental stalemate.';
    nextStep = 'Try creating a checkmate pattern where every move delivers check or covers escape squares cleanly.';
  } else if (q.includes('castle') || q.includes('castling')) {
    answer = 'Castling lets you tuck your king to safety and activate your rook in a single turn (O-O kingside or O-O-O queenside). You can only castle if neither the king nor rook has moved, squares between them are empty, and the king is not in or passing through check.';
    keyTakeaway = 'Castle early (usually within moves 5–10) to keep your king safe from center attacks.';
    nextStep = suggestedMove
      ? `Try playing ${suggestedMove.san} on the board to keep developing.`
      : 'Clear the knights and bishops between your king and rook to test castling.';
  } else if (q.includes('en passant') || q.includes('promotion') || q.includes('pawn')) {
    answer = 'Pawns move forward 1 square (or 2 squares on their very first move) and capture diagonally forward. If a pawn advances two squares beside an enemy pawn, the opponent may capture it "en passant" on the very next move only. Reaching the 8th rank promotes a pawn into a Queen, Rook, Bishop, or Knight.';
    keyTakeaway = 'Pawns cannot move backward, so push them deliberately to control central squares like e4, d4, e5, and d5.';
    nextStep = suggestedMove
      ? `Practice by trying ${suggestedMove.san} in the current position.`
      : 'Advance a central pawn to claim space.';
  } else if (q.includes('knight') || q.includes('fork') || q.includes('tactic') || q.includes('pin')) {
    answer = 'Knights move in an L-shape (two squares in one direction, then one perpendicular) and are the only pieces that can jump over others. Because of this unique jump, knights excel at "forks" — attacking two higher-value pieces like a king and rook at the exact same time!';
    keyTakeaway = 'Always scan for Checks, Captures, and Threats (especially forks and pins) on every turn.';
    nextStep = suggestedMove
      ? `Look closely at ${suggestedMove.san} on the board as a candidate move.`
      : 'Look for a square where one piece attacks two undefended enemy targets.';
  } else if (q.includes('opening') || q.includes('start') || q.includes('begin') || q.includes('how to play')) {
    answer = `Chess is played between White and Black with the goal of checkmating the opponent’s king. As a ${skillLevel} player, follow the 3 Golden Opening Rules: (1) Control the center with pawns (e4/d4), (2) Develop Knights and Bishops toward the center before moving the Queen too early, and (3) Castle your king to safety.`;
    keyTakeaway = 'Develop each minor piece once in the opening instead of moving the same piece repeatedly.';
    nextStep = suggestedMove
      ? `Make a strong opening or active move like ${suggestedMove.san} on the board.`
      : 'Play a central pawn move such as e4 or d4.';
  } else {
    answer = `${sideToMove} is to move${isCheck ? ' and is currently in check (you must get the king out of check immediately)' : ''}. There are ${legalMoves.length} legal moves available in this position. Prioritize king safety, defending hanging pieces, and activating your least active piece.`;
    keyTakeaway = isCheck
      ? 'When in check, check your 3 escapes: Capture the attacker, Block the check, or Run with the king.'
      : 'Before every move, ask what your opponent just threatened and whether any piece is undefended.';
    nextStep = suggestedMove
      ? `Try exploring ${suggestedMove.san} on the board and see how the position responds.`
      : 'Test a move on the interactive board to continue practicing.';
  }

  return {
    answer,
    keyTakeaway,
    nextStep,
    suggestedMove,
    fen,
    sideToMove,
    legalMovesCount: legalMoves.length,
    source: 'tutor-fallback',
  };
}

/**
 * Interactive AI Chess Tutor that teaches rules, openings, tactics, and position plans
 * for any user (authenticated or guest) grounded in chess.js legal moves.
 */
export async function teachChessWithCoach({
  question,
  fen,
  topic = 'general',
  skillLevel = 'beginner',
  history = [],
  provider = env.aiProvider,
  apiKey = env.aiApiKey,
  model = env.aiModel,
  fetchImpl = fetch,
}) {
  const targetFen =
    String(fen || '').trim() ||
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  let chess;
  try {
    chess = new Chess(targetFen);
  } catch {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid FEN position provided.');
  }

  const legalMoves = chess.moves({ verbose: true });
  const sideToMove = chess.turn() === 'w' ? 'White' : 'Black';
  const isCheck = chess.isCheck();
  const isCheckmate = chess.isCheckmate();
  const isStalemate = chess.isStalemate();
  const legalSanSample = legalMoves.slice(0, 28).map((m) => m.san);

  const trimmedApiKey = String(apiKey || '').trim();
  if (!trimmedApiKey) {
    return {
      ...buildTutorFallbackResponse({
        question,
        topic,
        skillLevel,
        fen: chess.fen(),
        sideToMove,
        isCheck,
        isCheckmate,
        isStalemate,
        legalMoves,
      }),
      fallbackReason: 'AI_API_KEY is not configured on the server.',
    };
  }

  const sanitizedHistory = (Array.isArray(history) ? history : [])
    .slice(-6)
    .map((turn) => ({
      role: turn?.role === 'assistant' ? 'assistant' : 'user',
      content: String(turn?.content || '').slice(0, 350),
    }))
    .filter((t) => t.content);

  const systemPrompt = [
    'You are an encouraging, clear AI Chess Coach teaching a player how to play and improve at chess.',
    `Tailor your explanation to a "${skillLevel}" level student.`,
    'STRICT GROUNDING RULE: Never suggest an illegal move. If you recommend a move for the current board, choose ONLY from legalMovesSample.',
    'Respond strictly with valid JSON containing keys: answer, keyTakeaway, nextStep, suggestedMoveSan.',
    'Keep "answer" clear and friendly (<= 130 words). Set "suggestedMoveSan" to null if no move applies (e.g., checkmate/stalemate or pure concept question).',
  ].join(' ');

  const boardContext = {
    fen: chess.fen(),
    sideToMove,
    isCheck,
    isCheckmate,
    isStalemate,
    topic,
    skillLevel,
    legalMovesCount: legalMoves.length,
    legalMovesSample: legalSanSample,
    recentConversation: sanitizedHistory,
    studentQuestion: String(question || '').trim(),
  };

  try {
    const { parsed, modelUsed, providerUsed } = await requestStructuredLlmJson({
      systemPrompt,
      userPrompt: `TEACHING_CONTEXT: ${JSON.stringify(boardContext)}`,
      provider,
      apiKey: trimmedApiKey,
      model,
      fetchImpl,
    });

    const suggestedMove = pickLegalSuggestedMove(
      legalMoves,
      parsed.suggestedMoveSan || parsed.suggestedMove || ''
    );

    return {
      answer: String(parsed.answer || parsed.explanation || '').slice(0, 1200),
      keyTakeaway: String(parsed.keyTakeaway || parsed.takeaway || '').slice(0, 400),
      nextStep: String(parsed.nextStep || parsed.nextExercise || '').slice(0, 400),
      suggestedMove,
      fen: chess.fen(),
      sideToMove,
      legalMovesCount: legalMoves.length,
      source: 'llm',
      provider: providerUsed,
      model: modelUsed,
    };
  } catch (err) {
    return {
      ...buildTutorFallbackResponse({
        question,
        topic,
        skillLevel,
        fen: chess.fen(),
        sideToMove,
        isCheck,
        isCheckmate,
        isStalemate,
        legalMoves,
      }),
      fallbackReason: err?.message || 'LLM provider failed.',
    };
  }
}
