import { create } from 'zustand';

export const useMatchmakingStore = create((set) => ({
  inQueue: false,
  timeControl: null, // e.g., '1+0', '3+2', '5+0', '10+0'
  rated: true,
  searchingSince: null,
  error: null,

  startSearch: (timeControl, rated = true) =>
    set({
      inQueue: true,
      timeControl,
      rated,
      searchingSince: Date.now(),
      error: null,
    }),

  cancelSearch: () =>
    set({
      inQueue: false,
      timeControl: null,
      searchingSince: null,
      error: null,
    }),

  setError: (error) =>
    set({
      inQueue: false,
      searchingSince: null,
      error,
    }),
}));
