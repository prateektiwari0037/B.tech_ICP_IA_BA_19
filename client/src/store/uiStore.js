import { create } from 'zustand';

let toastCounter = 0;

export const useUiStore = create((set) => ({
  toasts: [],
  soundEnabled: true,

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
}));
