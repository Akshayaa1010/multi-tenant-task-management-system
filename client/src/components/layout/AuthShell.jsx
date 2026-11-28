import Logo from '../ui/Logo';

/** Centered card used by the sign-in, sign-up and OAuth callback pages. */
const AuthShell = ({ title, subtitle, children, footer }) => (
  <main className="auth">
    <div className="auth-card">
      <div className="auth-brand"><Logo size={32} /> Tenantly</div>
      {title && <h1 className="auth-title">{title}</h1>}
      {subtitle && <p className="auth-subtitle">{subtitle}</p>}
      {children}
      {footer && <p className="auth-footer">{footer}</p>}
    </div>
  </main>
);

export default AuthShell;
