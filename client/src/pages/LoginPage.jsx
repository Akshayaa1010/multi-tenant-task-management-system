import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import { API_URL } from '../config';
import { useToast, apiError } from '../components/feedback/FeedbackProvider';
import AuthShell from '../components/layout/AuthShell';
import { usePageTitle } from '../hooks/usePageTitle';

const LoginPage = () => {
  usePageTitle('Sign in');
  const { login, isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  const [params] = useSearchParams();
  const from = location.state?.from?.pathname || '/dashboard';

  // Only show the Google button when the server has OAuth configured
  const { data: providers } = useQuery({
    queryKey: ['auth-providers'],
    queryFn: async () => (await api.get('/auth/providers')).data,
    staleTime: Infinity,
  });

  if (isAuthenticated) return <Navigate to={from} replace />;

  const onSubmit = async (data) => {
    try {
      const response = await api.post('/auth/login', data);
      login(response.data.user);
      navigate(from, { replace: true });
    } catch (err) {
      toast.error(apiError(err, 'Login failed. Please check your credentials.'));
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to manage your team's tasks"
      footer={<>Don&apos;t have an account? <Link to="/register" className="link">Register your organization</Link></>}
    >
      {params.get('error') === 'google' && (
        <p className="form-error text-center" style={{ marginBottom: 16 }}>Google sign-in failed. Please try again.</p>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            className="input"
            placeholder="alice@acme.com"
            autoComplete="email"
            {...register('email', { required: 'Email is required' })}
          />
          {errors.email && <p className="form-error">{errors.email.message}</p>}
        </div>

        <div className="field">
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            className="input"
            placeholder="••••••••"
            autoComplete="current-password"
            {...register('password', { required: 'Password is required' })}
          />
          {errors.password && <p className="form-error">{errors.password.message}</p>}
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={isSubmitting} style={{ marginTop: 8 }}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      {providers?.google && (
        <>
          <div className="divider">or</div>
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => { window.location.href = `${API_URL}/auth/google`; }}
          >
            Continue with Google
          </button>
        </>
      )}
    </AuthShell>
  );
};

export default LoginPage;
