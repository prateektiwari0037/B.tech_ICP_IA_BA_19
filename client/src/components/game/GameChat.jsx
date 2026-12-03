import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  MessageSquare,
  MessageSquareOff,
  Send,
} from 'lucide-react';
import { formatTimeShort } from '../../utils/formatters';

const BLOCKED_WORDS = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'slut'];

function containsProfanity(text) {
  const lower = text.toLowerCase();
  return BLOCKED_WORDS.some((word) => new RegExp(`\\b${word}\\b`, 'i').test(lower));
}

export default function GameChat({
  messages = [],
  currentUser = null,
  disabled = false,
  disabledReason = 'Chat is disabled.',
  isPlayer = true,
  muted = false,
  onToggleMute = null,
  onToggleDisabled = null,
  isSending = false,
  error = '',
  onSendMessage,
}) {
  const [text, setText] = useState('');
  const [localFeedback, setLocalFeedback] = useState('');
  const listRef = useRef(null);

  const visibleMessages = muted
    ? messages.filter(
        (msg) =>
          currentUser &&
          (msg.senderId === currentUser.id ||
            msg.userId === currentUser.id ||
            msg.username === currentUser.username)
      )
    : messages;

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [visibleMessages.length]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (disabled || isSending) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    if (containsProfanity(trimmed)) {
      setLocalFeedback('Please keep chat respectful. Message was blocked by profanity filter.');
      return;
    }

    setLocalFeedback('');
    onSendMessage?.(trimmed);
    setText('');
  };

  return (
    <div className="flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5 gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          <MessageSquare className="h-3.5 w-3.5 text-[#F5A524]" />
          <span>Game Chat</span>
        </div>

        <div className="flex items-center gap-1.5">
          {isPlayer && onToggleMute ? (
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute opponent messages' : 'Mute opponent messages'}
              aria-label={muted ? 'Unmute opponent' : 'Mute opponent'}
              className={`rounded-md p-1 text-xs transition-colors ${
                muted
                  ? 'bg-[#F5A524]/15 text-[#F5A524]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {muted ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            </button>
          ) : null}

          {isPlayer && onToggleDisabled ? (
            <button
              type="button"
              onClick={onToggleDisabled}
              title={disabled ? 'Enable game chat' : 'Disable game chat'}
              aria-label={disabled ? 'Enable chat' : 'Disable chat'}
              className={`rounded-md p-1 text-xs transition-colors ${
                disabled
                  ? 'bg-[#E5484D]/15 text-[#E5484D]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {disabled ? (
                <MessageSquareOff className="h-3.5 w-3.5" />
              ) : (
                <MessageSquare className="h-3.5 w-3.5" />
              )}
            </button>
          ) : disabled ? (
            <span className="text-[11px] text-[var(--text-muted)]">Disabled</span>
          ) : null}
        </div>
      </div>

      <div
        ref={listRef}
        className="h-48 overflow-y-auto space-y-2 p-3 text-xs"
        aria-live="polite"
      >
        {visibleMessages.length === 0 ? (
          <p className="py-10 text-center text-[var(--text-muted)]">
            {disabled
              ? disabledReason
              : muted
                ? 'Opponent messages are muted.'
                : 'Say hello to your opponent.'}
          </p>
        ) : (
          visibleMessages.map((msg, idx) => {
            const senderName = msg.username || msg.senderName || 'Player';
            const isOwn =
              currentUser &&
              (msg.senderId === currentUser.id ||
                msg.userId === currentUser.id ||
                msg.username === currentUser.username);

            return (
              <div
                key={msg.id || idx}
                className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                  <span className="font-medium text-[var(--text-secondary)]">{senderName}</span>
                  {msg.timestamp || msg.at ? (
                    <span>{formatTimeShort(msg.timestamp || msg.at)}</span>
                  ) : null}
                </div>
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-1.5 break-words ${
                    isOwn
                      ? 'bg-[#769656] text-white'
                      : 'bg-[var(--background)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  {msg.text || msg.message}
                </div>
              </div>
            );
          })
        )}
      </div>

      {localFeedback || error ? (
        <p role="alert" className="px-3 pb-1.5 text-[11px] text-[#E5484D]">
          {localFeedback || error}
        </p>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-2.5"
      >
        <input
          type="text"
          value={text}
          disabled={disabled || isSending}
          maxLength={280}
          onChange={(e) => {
            setText(e.target.value);
            if (localFeedback) setLocalFeedback('');
          }}
          placeholder={disabled ? disabledReason : 'Message opponent...'}
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || isSending || !text.trim()}
          aria-label="Send message"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5A524] text-[#161512] hover:bg-[#ffb43b] disabled:opacity-40 transition-colors"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
