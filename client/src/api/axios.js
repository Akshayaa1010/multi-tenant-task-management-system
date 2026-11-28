import axios from 'axios';
import { API_URL } from '../config';

/**
 * Axios Instance Configuration
 *
 * - baseURL: VITE_API_URL (see src/config.js).
 * - withCredentials: sends the httpOnly session cookies. The client never
 *   sees or stores the tokens itself.
 * - X-Requested-With: required by the API's CSRF guard on every
 *   state-changing request.
 * - Response Interceptor: on a 401, refreshes the access token once
 *   (POST /auth/refresh) and retries. If that fails too, it fires an
 *   `auth:expired` event that AuthContext turns into a logout.
 */
const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

// Calls whose 401 means "wrong credentials" or "no session", not "access token expired"
const NO_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

let refreshing = null; // share one refresh between concurrent 401s

export const refreshSession = () => {
  refreshing ??= api.post('/auth/refresh').finally(() => { refreshing = null; });
  return refreshing;
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    const url = config?.url || '';

    if (response?.status === 401 && config && !config._retried && !NO_REFRESH.some(p => url.startsWith(p))) {
      config._retried = true;
      try {
        await refreshSession();
        return api(config);
      } catch {
        window.dispatchEvent(new Event('auth:expired'));
      }
    }
    return Promise.reject(error);
  }
);

export default api;
