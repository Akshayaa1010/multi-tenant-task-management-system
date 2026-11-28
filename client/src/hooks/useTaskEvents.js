import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { socket, connectSocket } from '../api/socket';

const TASK_EVENTS = ['task_created', 'task_updated', 'task_deleted', 'task_assigned'];

/**
 * Keeps the ['tasks'] query fresh: connects the WebSocket while signed in and
 * refetches whenever the server announces a task change.
 */
export function useTaskEvents() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user) return;
    connectSocket();

    const refresh = () => queryClient.invalidateQueries({ queryKey: ['tasks'] });
    TASK_EVENTS.forEach(e => socket.on(e, refresh));
    return () => TASK_EVENTS.forEach(e => socket.off(e, refresh));
  }, [user, queryClient]);
}
