import mongoose from 'mongoose';
import { z } from 'zod';
import { Chat } from '../models/Chat.js';
import { Game } from '../models/Game.js';
import { getPlayerColor } from '../utils/chessHelpers.js';
import { ERROR_CODES, GameError, emitSocketError } from '../utils/socketErrors.js';
import { gameRoom } from './roomManager.js';

const chatMessageSchema = z.object({
  gameId: z.string().trim().min(1, 'gameId is required'),
  text: z.string().trim().min(1, 'Message cannot be empty').max(500, 'Message too long'),
});

const chatToggleSchema = z.object({
  gameId: z.string().trim().min(1, 'gameId is required'),
  disabled: z.boolean(),
});

const chatMuteSchema = z.object({
  gameId: z.string().trim().min(1, 'gameId is required'),
  muted: z.boolean(),
});

const DEFAULT_PROFANITY_LIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'slut',
  'whore',
];

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function filterProfanity(text, words = DEFAULT_PROFANITY_LIST) {
  let cleaned = String(text);
  for (const word of words) {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    cleaned = cleaned.replace(regex, '***');
  }
  return cleaned;
}

export function sanitizeChatText(rawText) {
  return escapeHtml(filterProfanity(rawText));
}

/**
 * Register in-game chat Socket.io handlers (P1).
 * Only players in the game may send chat messages; spectators are blocked.
 */
export function registerChatHandlers({
  io,
  socket,
  rateLimiter,
  GameModel = Game,
  ChatModel = Chat,
}) {
  socket.on('chat:message', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'chat:message');

      const userId = socket.data?.userId;
      if (!userId) {
        throw new GameError(ERROR_CODES.UNAUTHORIZED, 'Socket is not authenticated.');
      }

      const parsed = chatMessageSchema.safeParse(rawPayload);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new GameError(
          ERROR_CODES.INVALID_PAYLOAD,
          issue ? issue.message : 'Invalid chat message.'
        );
      }

      const { gameId, text } = parsed.data;
      if (!mongoose.isValidObjectId(gameId)) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }

      const game = await GameModel.findById(gameId).select('_id white black status').lean();
      if (!game) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }

      const playerColor = getPlayerColor(game, userId);
      if (!playerColor) {
        throw new GameError(
          ERROR_CODES.FORBIDDEN,
          'Only players in this game may send chat messages.'
        );
      }

      const existingChat = await ChatModel.findOne({ gameId: game._id })
        .select('disabled mutedUserIds')
        .lean();

      if (existingChat?.disabled) {
        throw new GameError(ERROR_CODES.FORBIDDEN, 'Chat is disabled for this game.');
      }

      if (
        Array.isArray(existingChat?.mutedUserIds) &&
        existingChat.mutedUserIds.some((id) => String(id) === String(userId))
      ) {
        throw new GameError(ERROR_CODES.FORBIDDEN, 'You are muted in this game chat.');
      }

      const sanitizedText = sanitizeChatText(text);
      const now = new Date();
      const entry = {
        userId,
        username: socket.data?.username || 'Player',
        text: sanitizedText,
        at: now,
      };

      const updatedChat = await ChatModel.findOneAndUpdate(
        { gameId: game._id },
        { $push: { messages: entry } },
        { upsert: true, new: true }
      );

      const savedMessage =
        updatedChat?.messages?.[updatedChat.messages.length - 1] || entry;

      io.to(gameRoom(gameId)).emit('chat:message', {
        gameId: String(gameId),
        id: savedMessage._id ? String(savedMessage._id) : undefined,
        userId: String(userId),
        senderId: String(userId),
        username: entry.username,
        text: sanitizedText,
        at: now.toISOString(),
        timestamp: now.toISOString(),
      });
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('chat:toggle', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'chat:message');
      const userId = socket.data?.userId;
      if (!userId) {
        throw new GameError(ERROR_CODES.UNAUTHORIZED, 'Socket is not authenticated.');
      }

      const parsed = chatToggleSchema.safeParse(rawPayload);
      if (!parsed.success) {
        throw new GameError(ERROR_CODES.INVALID_PAYLOAD, 'Valid gameId and disabled boolean required.');
      }
      const { gameId, disabled } = parsed.data;
      if (!mongoose.isValidObjectId(gameId)) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }

      const game = await GameModel.findById(gameId).select('_id white black').lean();
      if (!game) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }
      if (!getPlayerColor(game, userId)) {
        throw new GameError(ERROR_CODES.FORBIDDEN, 'Only players in this game can toggle chat.');
      }

      await ChatModel.findOneAndUpdate(
        { gameId: game._id },
        { $set: { disabled: Boolean(disabled) } },
        { upsert: true, new: true }
      );

      io.to(gameRoom(gameId)).emit('chat:status', {
        gameId: String(gameId),
        disabled: Boolean(disabled),
        by: String(userId),
      });
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('chat:mute', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'chat:message');
      const userId = socket.data?.userId;
      if (!userId) {
        throw new GameError(ERROR_CODES.UNAUTHORIZED, 'Socket is not authenticated.');
      }

      const parsed = chatMuteSchema.safeParse(rawPayload);
      if (!parsed.success) {
        throw new GameError(ERROR_CODES.INVALID_PAYLOAD, 'Valid gameId and muted boolean required.');
      }
      const { gameId, muted } = parsed.data;
      if (!mongoose.isValidObjectId(gameId)) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }

      const game = await GameModel.findById(gameId).select('_id white black').lean();
      if (!game) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }
      if (!getPlayerColor(game, userId)) {
        throw new GameError(ERROR_CODES.FORBIDDEN, 'Only players in this game can mute chat.');
      }

      const existing = await ChatModel.findOne({ gameId: game._id }).lean();
      const prevMutedBy = Array.isArray(existing?.mutedByUserIds)
        ? existing.mutedByUserIds.map(String)
        : [];
      const uidStr = String(userId);
      const nextMutedBy = muted
        ? Array.from(new Set([...prevMutedBy, uidStr]))
        : prevMutedBy.filter((id) => id !== uidStr);

      await ChatModel.findOneAndUpdate(
        { gameId: game._id },
        { $set: { mutedByUserIds: nextMutedBy } },
        { upsert: true, new: true }
      );

      socket.emit('chat:status', {
        gameId: String(gameId),
        muted: Boolean(muted),
      });
    } catch (error) {
      emitSocketError(socket, error);
    }
  });
}
