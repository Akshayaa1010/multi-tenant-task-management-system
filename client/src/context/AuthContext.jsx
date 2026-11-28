import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/axios';
import { disconnectSocket } from '../api/socket';

const AuthContext = createContext(null);

const withUserId = (user) => (user ? { ...user, userId: user.id } : null);

/**
 * AuthProvider Component
 *
 * Manages the global authentication state:
 * - user: The current user from the API (id, orgId, email, name, role)
 *
 * The session itself lives in httpOnly cookies set by the API, so there is
 * no token in JavaScript. On load we ask the server who we are (GET /auth/me);
 * the axios interceptor transparently refreshes an expired access token.
 *
 * Functions:
 * - login: Records the user returned by login/register
 * - logout: Ends this browser's session
 * - logoutAll: Ends the session on every device
 * - reloadUser: Re-fetches the current user (e.g. after Google sign-in)
 */
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    disconnectSocket();
    setUser(null);
  }, []);

  const reloadUser = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(withUserId(data));
      return data;
    } catch {
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Restore the session on page load
  useEffect(() => {
    // Older versions kept the JWT in localStorage; don't leave it lying around
    localStorage.removeItem('token');
    reloadUser();
  }, [reloadUser]);

  // The refresh token expired or was revoked mid-session
  useEffect(() => {
    window.addEventListener('auth:expired', clearSession);
    return () => window.removeEventListener('auth:expired', clearSession);
  }, [clearSession]);

  const login = useCallback((newUser) => {
    disconnectSocket();
    setUser(withUserId(newUser));
    setIsLoading(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const logoutAll = useCallback(async () => {
    try {
      await api.post('/auth/logout-all');
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const value = {
    user,
    login,
    logout,
    logoutAll,
    reloadUser,
    isAuthenticated: !!user,
    isLoading
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

/**
 * useAuth Hook
 *
 * Custom hook to easily access auth state from any functional component.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
