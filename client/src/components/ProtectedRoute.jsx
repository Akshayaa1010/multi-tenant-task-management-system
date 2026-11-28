import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * ProtectedRoute Component
 *
 * A wrapper component for routes that require authentication.
 *
 * Props:
 * - children: The component(s) to render if authenticated.
 * - requiredRole: (Optional) The specific role required for this route.
 *
 * Logic:
 * 1. While the session is being restored, show a spinner.
 * 2. If not signed in, redirect to /login.
 * 3. If requiredRole is specified and user.role doesn't match, redirect to /unauthorized.
 * 4. Otherwise, render the children.
 */
const ProtectedRoute = ({ children, requiredRole }) => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="center-screen" role="status">
        <div className="spinner" />
        <span className="visually-hidden">Loading…</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Redirect to login but save the current location so we can go back
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredRole && user.role !== requiredRole) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
};

export default ProtectedRoute;
