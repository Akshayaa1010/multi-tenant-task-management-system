import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';
import { useAuth } from './context/AuthContext';

// Pages
import LoginPage         from './pages/LoginPage';
import RegisterPage      from './pages/RegisterPage';
import AuthCallbackPage  from './pages/AuthCallbackPage';
import BoardPage         from './pages/BoardPage';
import OverviewPage      from './pages/OverviewPage';
import MembersPage       from './pages/MembersPage';
import OrganizationsPage from './pages/OrganizationsPage';
import AuditPage         from './pages/AuditPage';
import SecurityAuditPage from './pages/SecurityAuditPage';

/** Home: the task board for tenants, the platform overview for super admins. */
const HomePage = () => {
  const { user } = useAuth();
  return user.role === 'super_admin' ? <OverviewPage /> : <BoardPage />;
};

const App = () => {
  return (
    <Routes>
      {/* Public Routes */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      {/* Signed-in area: sidebar + top bar around every page */}
      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<HomePage />} />
        <Route path="/tasks" element={<Navigate to="/dashboard" replace />} />
        <Route path="/members" element={<ProtectedRoute requiredRole="admin"><MembersPage /></ProtectedRoute>} />
        <Route path="/audit" element={<ProtectedRoute requiredRole="admin"><AuditPage /></ProtectedRoute>} />
        <Route path="/organizations" element={<ProtectedRoute requiredRole="super_admin"><OrganizationsPage /></ProtectedRoute>} />
        <Route path="/security-audit" element={<ProtectedRoute requiredRole="super_admin"><SecurityAuditPage /></ProtectedRoute>} />

        <Route path="/unauthorized" element={
          <main className="content single">
            <section className="panel empty">
              <h1 className="panel-title">Access denied</h1>
              <p className="muted" style={{ margin: '8px 0 20px' }}>You don&apos;t have permission to view this page.</p>
              <button onClick={() => window.history.back()} className="btn btn-primary">Go back</button>
            </section>
          </main>
        } />
      </Route>

      {/* Default Redirect */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
};

export default App;
