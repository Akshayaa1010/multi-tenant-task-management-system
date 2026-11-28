import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell from '../components/layout/AuthShell';
import { usePageTitle } from '../hooks/usePageTitle';

/**
 * Landing page after Google sign-in. The API has already set the session
 * cookies before redirecting here, so we only need to load the user.
 */
const AuthCallbackPage = () => {
  usePageTitle('Signing in');
  const { reloadUser } = useAuth();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    reloadUser().then((user) => {
      if (user) navigate('/dashboard', { replace: true });
      else setFailed(true);
    });
  }, [reloadUser, navigate]);

  return (
    <AuthShell>
      {failed ? (
        <div className="text-center">
          <p className="form-error" style={{ marginBottom: 16 }}>Google sign-in failed.</p>
          <Link to="/login" className="btn btn-primary">Back to sign in</Link>
        </div>
      ) : (
        <div className="row" style={{ justifyContent: 'center' }}>
          <div className="spinner" /> <span className="muted">Signing you in…</span>
        </div>
      )}
    </AuthShell>
  );
};

export default AuthCallbackPage;
