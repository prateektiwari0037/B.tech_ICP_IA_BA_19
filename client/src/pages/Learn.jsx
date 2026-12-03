import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  FlipVertical2,
  GraduationCap,
  Lightbulb,
  RotateCcw,
  Send,
  Sparkles,
  Swords,
} from 'lucide-react';
import ChessBoard from '../components/board/ChessBoard';
import AppLayout from '../components/layout/AppLayout';
import { CHESS_LESSONS, QUICK_COACH_QUESTIONS } from '../data/chessLessons';
import { analysisApi } from '../services/analysis.api';
import { createChessInstance, INITIAL_FEN, validateLocalMove } from '../utils/chessHelpers';

const COMPLETED_STORAGE_KEY = 'chess_arena_learn_completed';

function loadCompletedLessons() {
  try {
    const raw = localStorage.getItem(COMPLETED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function Learn() {
  const [selectedLessonId, setSelectedLessonId] = useState(CHESS_LESSONS[0].id);
  const activeLesson = useMemo(
    () => CHESS_LESSONS.find((l) => l.id === selectedLessonId) || CHESS_LESSONS[0],
    [selectedLessonId]
  );

  const [fen, setFen] = useState(activeLesson.fen);
  const [fenHistory, setFenHistory] = useState([activeLesson.fen]);
  const [lastMove, setLastMove] = useState(null);
  const [orientation, setOrientation] = useState('white');
  const [skillLevel, setSkillLevel] = useState(activeLesson.level || 'beginner');
  const [showHint, setShowHint] = useState(false);
  const [lessonSolved, setLessonSolved] = useState(false);
  const [moveFeedback, setMoveFeedback] = useState('');
  const [completedIds, setCompletedIds] = useState(loadCompletedLessons);

  // Interactive AI Coach chat state
  const [messages, setMessages] = useState([
    {
      id: 'intro-1',
      role: 'assistant',
      content: activeLesson.coachIntro,
      keyTakeaway: activeLesson.instruction,
      suggestedMove: activeLesson.hintMove || null,
      source: 'lesson',
    },
  ]);
  const [questionInput, setQuestionInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [coachError, setCoachError] = useState('');
  const [coachSuggestedArrow, setCoachSuggestedArrow] = useState(null);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, asking]);

  const selectLesson = (lesson) => {
    setSelectedLessonId(lesson.id);
    setFen(lesson.fen);
    setFenHistory([lesson.fen]);
    setLastMove(null);
    setOrientation('white');
    setShowHint(false);
    setLessonSolved(false);
    setMoveFeedback('');
    setCoachSuggestedArrow(null);
    setCoachError('');
    setSkillLevel(lesson.level || 'beginner');
    setMessages([
      {
        id: `intro-${lesson.id}`,
        role: 'assistant',
        content: lesson.coachIntro,
        keyTakeaway: lesson.instruction,
        suggestedMove: lesson.hintMove || null,
        source: 'lesson',
      },
    ]);
  };

  const resetLessonBoard = () => {
    setFen(activeLesson.fen);
    setFenHistory([activeLesson.fen]);
    setLastMove(null);
    setShowHint(false);
    setLessonSolved(false);
    setMoveFeedback('');
    setCoachSuggestedArrow(null);
  };

  const handleUndo = () => {
    if (fenHistory.length <= 1) return;
    const nextHistory = fenHistory.slice(0, -1);
    setFenHistory(nextHistory);
    setFen(nextHistory[nextHistory.length - 1]);
    setLastMove(null);
    setLessonSolved(false);
    setMoveFeedback('');
    setCoachSuggestedArrow(null);
  };

  const markLessonDone = (lessonId) => {
    setCompletedIds((prev) => {
      if (prev.includes(lessonId)) return prev;
      const next = [...prev, lessonId];
      try {
        localStorage.setItem(COMPLETED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleBoardMove = ({ from, to, promotion }) => {
    const applied = validateLocalMove(fen, { from, to, promotion });
    if (!applied) return false;

    setFen(applied.fen);
    setFenHistory((prev) => [...prev, applied.fen]);
    setLastMove({ from, to });
    setCoachSuggestedArrow(null);

    if (
      !lessonSolved &&
      fen === activeLesson.fen &&
      Array.isArray(activeLesson.goalMoves) &&
      activeLesson.goalMoves.includes(applied.san)
    ) {
      setLessonSolved(true);
      setShowHint(false);
      setMoveFeedback(`Great job! ${applied.san} solves "${activeLesson.title}".`);
      markLessonDone(activeLesson.id);
    } else if (fen === activeLesson.fen && activeLesson.goalMoves?.length) {
      setMoveFeedback(
        `You played ${applied.san}. That is legal, though this drill looks for ${activeLesson.goalMoves.join(
          ' or '
        )}. Try Undo or ask the AI Coach!`
      );
    } else {
      setMoveFeedback(`Played ${applied.san}. Ask the AI Coach about this resulting position!`);
    }

    return true;
  };

  const askCoach = async (rawQuestion, topic = activeLesson.topic || 'general') => {
    const trimmed = String(rawQuestion || '').trim();
    if (!trimmed || asking) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setQuestionInput('');
    setAsking(true);
    setCoachError('');

    try {
      const historyPayload = nextMessages
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content }));

      const data = await analysisApi.askCoachTutor({
        question: trimmed,
        fen,
        topic,
        skillLevel,
        history: historyPayload,
      });

      const reply = data?.reply || data;
      const suggested = reply?.suggestedMove || null;
      if (suggested?.from && suggested?.to) {
        setCoachSuggestedArrow({
          startSquare: suggested.from,
          endSquare: suggested.to,
          color: 'rgba(70, 167, 88, 0.88)',
        });
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `coach-${Date.now()}`,
          role: 'assistant',
          content: reply?.answer || 'Let us examine the position together!',
          keyTakeaway: reply?.keyTakeaway || '',
          nextStep: reply?.nextStep || '',
          suggestedMove: suggested,
          source: reply?.source || 'llm',
        },
      ]);
    } catch (err) {
      setCoachError(err.message || 'Unable to reach AI Chess Coach right now.');
    } finally {
      setAsking(false);
    }
  };

  const handleSubmitQuestion = (e) => {
    e.preventDefault();
    askCoach(questionInput);
  };

  const chess = useMemo(() => createChessInstance(fen), [fen]);
  const boardStatus = useMemo(() => {
    if (chess.isCheckmate()) return 'Checkmate!';
    if (chess.isStalemate()) return 'Stalemate (Draw)';
    if (chess.isCheck()) return `${chess.turn() === 'w' ? 'White' : 'Black'} is in check`;
    return `${chess.turn() === 'w' ? 'White' : 'Black'} to move`;
  }, [chess]);

  const arrows = useMemo(() => {
    const list = [];
    if (showHint && activeLesson.hintMove) {
      list.push({
        startSquare: activeLesson.hintMove.from,
        endSquare: activeLesson.hintMove.to,
        color: 'rgba(245, 165, 36, 0.85)',
      });
    }
    if (coachSuggestedArrow) {
      list.push(coachSuggestedArrow);
    }
    return list;
  }, [showHint, activeLesson, coachSuggestedArrow]);

  return (
    <AppLayout showFooter={false} compact>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5A524]/15 text-[#F5A524]">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)]">
              AI Chess Coach &amp; Academy
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Learn chess interactively on the board and ask the Groq AI Coach any question — open to all players.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/ai"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
          >
            <Bot className="h-3.5 w-3.5 text-[#F5A524]" />
            Practice vs AI
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Swords className="h-3.5 w-3.5" />
            Play Online
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Left: Interactive Practice Board + Lesson Curriculum */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F5A524]">
                  Lesson {activeLesson.order} &bull; {activeLesson.level}
                </span>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  {activeLesson.title}
                </h2>
              </div>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
                {boardStatus}
              </span>
            </div>

            <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Goal: </strong>
              {activeLesson.instruction}
            </p>

            {lessonSolved ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#46a758]/40 bg-[#46a758]/15 px-3 py-2 text-xs font-semibold text-[#46a758]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{moveFeedback}</span>
              </div>
            ) : moveFeedback ? (
              <div className="rounded-lg border border-[#F5A524]/30 bg-[#F5A524]/10 px-3 py-2 text-xs text-[var(--text-primary)]">
                {moveFeedback}
              </div>
            ) : null}

            <div className="mx-auto max-w-[540px]">
              <ChessBoard
                fen={fen}
                orientation={orientation}
                interactive
                allowedColor={null}
                lastMove={lastMove}
                arrows={arrows}
                onMove={handleBoardMove}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5A524]/40 bg-[#F5A524]/10 px-3 py-1.5 text-xs font-semibold text-[#F5A524] hover:bg-[#F5A524]/20"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {showHint ? 'Hide Hint' : 'Show Hint'}
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={fenHistory.length <= 1}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={resetLessonBoard}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Board
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFen(INITIAL_FEN);
                    setFenHistory([INITIAL_FEN]);
                    setLastMove(null);
                    setLessonSolved(false);
                    setShowHint(false);
                    setCoachSuggestedArrow(null);
                    setMoveFeedback('Free Sandbox Mode — play any moves and ask the AI Coach!');
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Free Board
                </button>
              </div>

              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                Flip
              </button>
            </div>
          </div>

          {/* Interactive Lesson Cards */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Interactive Lessons ({completedIds.length}/{CHESS_LESSONS.length} completed)
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {CHESS_LESSONS.map((lesson) => {
                const isActive = lesson.id === activeLesson.id;
                const isDone = completedIds.includes(lesson.id);
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => selectLesson(lesson)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      isActive
                        ? 'border-[#F5A524] bg-[#F5A524]/10'
                        : 'border-[var(--border-subtle)] bg-[var(--background)] hover:bg-[var(--surface-elevated)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase text-[#F5A524]">
                        Lesson {lesson.order} &bull; {lesson.level}
                      </span>
                      {isDone ? (
                        <CheckCircle2 className="h-4 w-4 text-[#46a758]" />
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                      {lesson.title}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">{lesson.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Groq AI Chess Tutor Chat */}
        <div className="lg:col-span-5 flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden lg:h-[760px]">
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#F5A524]" />
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Ask AI Chess Coach
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Grounded in legal chess rules &amp; your current board
                </p>
              </div>
            </div>

            <select
              aria-label="Coaching skill level"
              value={skillLevel}
              onChange={(e) => setSkillLevel(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>

          {/* Quick prompts */}
          <div className="border-b border-[var(--border-subtle)] bg-[var(--background)]/60 px-3 py-2 flex flex-wrap gap-1.5">
            {QUICK_COACH_QUESTIONS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={asking}
                onClick={() => askCoach(item.prompt, item.topic)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[#F5A524]/60 hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Conversation */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-3 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'ml-8 bg-[#F5A524]/15 border border-[#F5A524]/30 text-[var(--text-primary)]'
                    : 'mr-4 bg-[var(--background)] border border-[var(--border-subtle)] text-[var(--text-primary)] space-y-2'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <span>{msg.role === 'user' ? 'You' : 'AI Coach'}</span>
                  {msg.source === 'tutor-fallback' ? (
                    <span className="text-[#F5A524]">Built-in Coach</span>
                  ) : msg.source === 'llm' ? (
                    <span className="text-[#46a758]">Groq Coach</span>
                  ) : null}
                </div>

                <p className="whitespace-pre-line">{msg.content}</p>

                {msg.keyTakeaway ? (
                  <div className="rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
                    <strong className="text-[#F5A524]">Key Tip: </strong>
                    {msg.keyTakeaway}
                  </div>
                ) : null}

                {msg.nextStep ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">Next: </strong>
                    {msg.nextStep}
                  </p>
                ) : null}

                {msg.suggestedMove?.from && msg.suggestedMove?.to ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCoachSuggestedArrow({
                        startSquare: msg.suggestedMove.from,
                        endSquare: msg.suggestedMove.to,
                        color: 'rgba(70, 167, 88, 0.88)',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#46a758]/40 bg-[#46a758]/15 px-2 py-1 text-[11px] font-semibold text-[#46a758] hover:bg-[#46a758]/25"
                  >
                    Show move {msg.suggestedMove.san} on board
                  </button>
                ) : null}
              </div>
            ))}

            {asking ? (
              <div className="mr-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3 text-xs text-[var(--text-secondary)]">
                AI Coach is thinking about your question...
              </div>
            ) : null}

            {coachError ? (
              <div
                role="alert"
                className="rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/10 px-3 py-2 text-xs text-[#E5484D]"
              >
                {coachError}
              </div>
            ) : null}

            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={handleSubmitQuestion}
            className="border-t border-[var(--border-subtle)] bg-[var(--background)] p-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              maxLength={500}
              placeholder="Ask anything: rules, openings, forks, or this board..."
              className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!questionInput.trim() || asking}
              aria-label="Ask AI Coach"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5A524] px-3.5 py-2 text-xs font-semibold text-[#161512] hover:bg-[#ffb43b] disabled:opacity-50 transition-colors"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
          </form>
        </div>
      </div>
    </AppLayout>
  );
}
