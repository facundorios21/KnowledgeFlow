import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io } from 'socket.io-client';

import { getToken } from './auth';
import { config } from './config';

/** The notices arrive at once. This is only for when the connection does not work. */
export const POLL_MS = 10_000;

const CHANGING = ['documents', 'document', 'stats', 'admin'];

/** While there is a session, reloads the documents when the server says that one changed. */
export function useRealtime(enabled: boolean): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const socket = io(config.apiUrl, {
      transports: ['websocket'],
      auth: (send) => void getToken().then((token) => send({ token })),
    });
    const reload = () =>
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) => CHANGING.includes(queryKey[0] as string),
      });
    // On every connection too: something may have changed while there was none
    socket.on('ready', reload);
    socket.on('document', reload);

    // The server closes it when the token expires, and then the library does not try again
    let retry: ReturnType<typeof setTimeout> | undefined;
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') retry = setTimeout(() => socket.connect(), 5000);
    });
    return () => {
      clearTimeout(retry);
      socket.disconnect();
    };
  }, [enabled, queryClient]);
}
