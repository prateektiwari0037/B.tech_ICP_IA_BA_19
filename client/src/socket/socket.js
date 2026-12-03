import { io } from 'socket.io-client';
import { getAuthToken } from '../services/api';

const RAW_SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace(/\/api\/v1\/?$/, '')
    : 'http://localhost:5000');

let socketInstance = null;
let connectionStatus = 'disconnected'; // 'connected' | 'reconnecting' | 'disconnected'
const statusListeners = new Set();

function notifyStatus(nextStatus) {
  if (connectionStatus === nextStatus) return;
  connectionStatus = nextStatus;
  statusListeners.forEach((listener) => {
    try {
      listener(nextStatus);
    } catch {
      // Ignore listener errors
    }
  });
}

export function getConnectionStatus() {
  return connectionStatus;
}

export function subscribeConnectionStatus(listener) {
  statusListeners.add(listener);
  listener(connectionStatus);
  return () => statusListeners.delete(listener);
}

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(RAW_SOCKET_URL, {
      autoConnect: false,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      auth: (cb) => {
        const token = getAuthToken();
        if (token) {
          cb({ token });
        } else if (
          typeof window !== 'undefined' &&
          window.location.pathname.startsWith('/watch/')
        ) {
          cb({ mode: 'spectate' });
        } else {
          cb({});
        }
      },
    });

    socketInstance.on('connect', () => {
      notifyStatus('connected');
    });

    socketInstance.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') {
        notifyStatus('disconnected');
      } else {
        notifyStatus('reconnecting');
      }
    });

    socketInstance.on('connect_error', () => {
      if (socketInstance?.active) {
        notifyStatus('reconnecting');
      } else {
        notifyStatus('disconnected');
      }
    });

    socketInstance.io.on('reconnect_attempt', () => {
      notifyStatus('reconnecting');
    });

    socketInstance.io.on('reconnect', () => {
      notifyStatus('connected');
    });

    socketInstance.io.on('reconnect_failed', () => {
      notifyStatus('disconnected');
    });
  }

  return socketInstance;
}

export function connectSocket() {
  const socket = getSocket();
  if (!socket.connected) {
    notifyStatus('reconnecting');
    socket.connect();
  }
  return socket;
}

export function reconnectSocketWithAuth() {
  const socket = getSocket();
  if (socket.connected) {
    socket.disconnect();
  }
  notifyStatus('reconnecting');
  socket.connect();
  return socket;
}

export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    notifyStatus('disconnected');
  }
}

export function registerSocketHandlers(handlers) {
  const socket = getSocket();
  const entries = Object.entries(handlers).filter(([, fn]) => typeof fn === 'function');

  entries.forEach(([event, handler]) => {
    socket.off(event, handler);
    socket.on(event, handler);
  });

  return () => {
    entries.forEach(([event, handler]) => {
      socket.off(event, handler);
    });
  };
}
