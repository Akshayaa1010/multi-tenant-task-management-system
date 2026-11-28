import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import { useToast, apiError } from '../components/feedback/FeedbackProvider';
import AuthShell from '../components/layout/AuthShell';
import { usePageTitle } from '../hooks/usePageTitle';

const RegisterPage = () => {
  usePageTitle('Create your organization');
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();

  const onSubmit = async (data) => {
    try {
      const response = await api.post('/auth/register', data);
      login(response.data.user);
      navigate('/dashboard');
    } catch (err) {
      toast.error(apiError(err, 'Registration failed. Please try again.'));
    }
  };

  return (
    <AuthShell
      title="Get started"
      subtitle="Create a workspace for your organization"
      footer={<>Already have an account? <Link to="/login" className="link">Sign in</Link></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label htmlFor="reg-org">Organization name</label>
          <input
            id="reg-org"
            type="text"
            className="input"
            placeholder="Acme Corp"
            {...register('orgName', { required: 'Organization name is required' })}
          />
          {errors.orgName && <p className="form-error">{errors.orgName.message}</p>}
        </div>

        <div className="field">
          <label htmlFor="reg-name">Your name</label>
          <input
            id="reg-name"
            type="text"
            className="input"
            placeholder="John Doe"
            autoComplete="name"
            {...register('name', { required: 'Full name is required' })}
          />
          {errors.name && <p className="form-error">{errors.name.message}</p>}
        </div>

        <div className="field">
          <label htmlFor="reg-email">Work email</label>
          <input
            id="reg-email"
            type="email"
            className="input"
            placeholder="admin@example.com"
            autoComplete="email"
            {...register('email', { required: 'Email is required' })}
          />
          {errors.email && <p className="form-error">{errors.email.message}</p>}
        </div>

        <div className="field">
          <label htmlFor="reg-password">Password</label>
          <input
            id="reg-password"
            type="password"
            className="input"
            placeholder="At least 8 characters"
            autoComplete="new-password"
            {...register('password', {
              required: 'Password is required',
              minLength: { value: 8, message: 'Password must be at least 8 characters' }
            })}
          />
          {errors.password && <p className="form-error">{errors.password.message}</p>}
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={isSubmitting} style={{ marginTop: 8 }}>
          {isSubmitting ? 'Creating workspace…' : 'Create organization'}
        </button>
      </form>
    </AuthShell>
  );
};

export default RegisterPage;
