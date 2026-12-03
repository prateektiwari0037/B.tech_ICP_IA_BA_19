import { useEffect, useState } from 'react';
import {
  connectSocket,
  getConnectionStatus,
  getSocket,
  registerSocketHandlers,
  subscribeConnectionStatus,
} from '../socket/socket';

export function useSocket(handlers = null, { autoConnect = true } = {}) {
  const [connectionStatus, setConnectionStatus] = useState(getConnectionStatus());

  useEffect(() => {
    const unsubscribe = subscribeConnectionStatus(setConnectionStatus);
    if (autoConnect) {
      connectSocket();
    }
    return unsubscribe;
  }, [autoConnect]);

  useEffect(() => {
    if (!handlers) return undefined;
    return registerSocketHandlers(handlers);
  }, [handlers]);

  return {
    socket: getSocket(),
    connectionStatus,
  };
}
