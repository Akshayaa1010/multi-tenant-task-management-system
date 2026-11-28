import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';
import { refreshSession } from './axios';

export const socket = io(SERVER_URL, {
  autoConnect: false, // Connect only once signed in
  transports: ['websocket'],
  withCredentials: true, // the handshake is authenticated by the session cookie
});

// If the handshake is rejected because the 15-minute access token expired,
// refresh it once and try again.
let retried = false;
socket.on('connect', () => { retried = false; });
socket.on('connect_error', async (err) => {
  if (retried || !err.message?.startsWith('Authentication error')) return;
  retried = true;
  try {
    await refreshSession();
    socket.connect();
  } catch {
    // Session is gone; AuthContext handles the logout.
  }
});

export const connectSocket = () => {
  if (!socket.connected && !socket.active) {
    socket.connect();
    console.log('📡 Attempting to connect to WebSocket...');
  }
};

export const disconnectSocket = () => {
  if (socket.connected || socket.active) {
    socket.disconnect();
    console.log('🔌 Disconnected from WebSocket');
  }
};
