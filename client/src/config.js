// Single source for the API location. Set VITE_API_URL (e.g. in .env or the
// docker-compose environment) to point the client at a different server.
// In production the API serves this app itself, so VITE_API_URL=/api.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5005/api').replace(/\/$/, '');

// Origin of the API server, used for the WebSocket connection
// (the page's own origin when API_URL is relative).
export const SERVER_URL = API_URL.replace(/\/api$/, '') || window.location.origin;
