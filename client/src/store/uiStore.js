import { create } from 'zustand';

let toastCounter = 0;

const getInitialTheme = () =>
  typeof localStorage !== 'undefined' && localStorage.getItem('chess_arena_theme') === 'light'
    ? 'light'
    : 'dark';

const applyTheme = (theme) => {
  if (typeof document === 'undefined') return;

  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.classList.remove('dark', 'light');
  document.documentElement.classList.add(theme);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', theme === 'light' ? '#f5f3ee' : '#161512');
  }
};

const initialTheme = getInitialTheme();
applyTheme(initialTheme);

export const useUiStore = create((set, get) => ({
  toasts: [],
  soundEnabled: true,
  theme: initialTheme,

  addToast: ({ type = 'info', title, message, duration = 4000 }) => {
    const id = ++toastCounter;
    set((state) => ({
      toasts: [...state.toasts, { id, type, title, message }],
    }));

    if (duration > 0) {
      setTimeout(() => {
        set((state) => ({
          toasts: state.toasts.filter((t) => t.id !== id),
        }));
      }, duration);
    }
    return id;
  },

  removeToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  toggleSound: () =>
    set((state) => ({
      soundEnabled: !state.soundEnabled,
    })),

  toggleTheme: () => {
    const theme = get().theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('chess_arena_theme', theme);
    applyTheme(theme);
    set({ theme });
  },

  setTheme: (theme) => {
    if (theme !== 'dark' && theme !== 'light') {
      throw new Error(`Unsupported theme: ${theme}`);
    }

    localStorage.setItem('chess_arena_theme', theme);
    applyTheme(theme);
    set({ theme });
  },
}));
