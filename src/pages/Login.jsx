import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { getGeminiModelDisplayName } from '../ai';
import { 
  ShieldCheck, 
  Sparkles, 
  Activity, 
  CheckCircle2, 
  ArrowRight,
  Stethoscope,
  Lock,
  Loader2
} from 'lucide-react';

export default function Login() {
  const { loginWithGoogle, enableDemoMode } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await loginWithGoogle();
      if (res.success) {
        navigate('/dashboard');
      } else if (res.demoFallback) {
        // Automatically entered Demo Mode on auth failure
        navigate('/dashboard');
      } else {
        setError(res.error || 'Authentication could not be completed.');
      }
    } catch (err) {
      console.error('[Login] Auth Exception:', err);
      setError('Unexpected error during sign in. Entering Demo Mode...');
      enableDemoMode('Signed in via Interactive Demo Mode.');
      navigate('/dashboard');
    } finally {
      // REQUIREMENT 1: Always reset loading state in a finally block
      setLoading(false);
    }
  };

  const handleDemoLogin = () => {
    enableDemoMode('Interactive Demo Mode enabled with patient profile Jahnavi.');
    navigate('/dashboard');
  };

  return (
    <div className="login-page">
      <div className="login-hero-container">
        {/* Left Branding & Highlights */}
        <div className="login-left">
          <div className="brand-header">
            <div className="logo-badge" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                <rect width="24" height="24" rx="7" fill="#F8E9E2" />
                <path d="M12 6.5V17.5M6.5 12H17.5" stroke="#C95D52" strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="17.5" cy="6.5" r="2.2" fill="#829B82" />
              </svg>
            </div>
            <div>
              <span className="logo-title">Virexa</span>
              <span className="logo-tagline">Healthcare made easier to understand.</span>
            </div>
          </div>

          <h1 className="hero-headline">
            Your medical records and everyday health guidance, <span className="hero-accent">clearly organized.</span>
          </h1>

          <p className="hero-description">
            Keep your reports, prescriptions, consultation notes, and reminders in one calm place—with plain-language answers powered by {getGeminiModelDisplayName()}.
          </p>

          <div className="feature-grid">
            <div className="feature-item">
              <CheckCircle2 size={19} className="text-emerald" aria-hidden="true" />
              <span>Private medical record storage tied strictly to your account</span>
            </div>
            <div className="feature-item">
              <CheckCircle2 size={19} className="text-cyan" aria-hidden="true" />
              <span>Plain-English lab report and prescription explanations</span>
            </div>
            <div className="feature-item">
              <CheckCircle2 size={19} className="text-amber" aria-hidden="true" />
              <span>Medication overlap checks and doctor-visit note capture</span>
            </div>
            <div className="feature-item">
              <CheckCircle2 size={19} className="text-emerald" aria-hidden="true" />
              <span>Simple food guidance grounded in your documented health history</span>
            </div>
          </div>
        </div>

        {/* Right Authentication Card */}
        <div className="login-right">
          <div className="auth-card virexa-card">
            <div className="auth-header">
              <div className="auth-icon-circle" aria-hidden="true">
                <Stethoscope size={26} className="text-cyan" />
              </div>
              <h2>Welcome to Virexa</h2>
              <p>Sign in to open your private health workspace</p>
            </div>

            {error && (
              <div className="error-alert" role="alert">
                <span>{error}</span>
              </div>
            )}

            <div className="auth-actions">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="btn btn-google w-full"
              >
                {loading ? (
                  <Loader2 size={20} className="animate-spin text-cyan" aria-hidden="true" />
                ) : (
                  <svg className="google-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                )}
                <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
              </button>

              <div className="divider">
                <span>OR TRY SAMPLE WORKSPACE</span>
              </div>

              <button type="button" onClick={handleDemoLogin} className="btn btn-secondary w-full">
                <span>Try Interactive Demo (Sample Patient)</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="security-footer">
              <Lock size={13} aria-hidden="true" />
              <span>Protected by Firebase Authentication. Use synthetic records during free-tier testing.</span>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .login-page {
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 40px 24px;
          background: var(--bg-main);
        }

        .login-hero-container {
          display: grid;
          grid-template-columns: 1.12fr 0.88fr;
          gap: 56px;
          max-width: 1120px;
          width: 100%;
          align-items: center;
        }

        .login-left {
          display: flex;
          flex-direction: column;
          gap: 22px;
        }

        .brand-header {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .logo-badge {
          width: 48px;
          height: 48px;
          border-radius: 12px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .logo-title {
          font-size: 1.65rem;
          font-weight: 700;
          color: var(--text-primary);
          display: block;
          line-height: 1.15;
        }

        .logo-tagline {
          font-size: 0.88rem;
          color: var(--text-secondary);
          display: block;
        }

        .hero-headline {
          font-size: 2.45rem;
          font-weight: 700;
          line-height: 1.18;
          color: var(--text-primary);
        }

        .hero-accent {
          color: var(--primary);
        }

        .hero-description {
          font-size: 1.05rem;
          color: var(--text-secondary);
          line-height: 1.65;
        }

        .feature-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 12px;
          margin-top: 4px;
        }

        .feature-item {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 0.96rem;
          color: var(--text-primary);
        }

        .auth-card {
          padding: 36px 30px;
          display: flex;
          flex-direction: column;
          gap: 22px;
          background: var(--white);
          border: 1px solid var(--border-light);
        }

        .auth-header {
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
        }

        .auth-icon-circle {
          width: 56px;
          height: 56px;
          border-radius: 16px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 6px;
        }

        .auth-header h2 {
          font-size: 1.5rem;
          font-weight: 700;
        }

        .auth-header p {
          font-size: 0.92rem;
          color: var(--text-secondary);
        }

        .auth-actions {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .google-svg {
          width: 20px;
          height: 20px;
        }

        .w-full {
          width: 100%;
        }

        .divider {
          display: flex;
          align-items: center;
          text-align: center;
          color: var(--text-secondary);
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: 0.04em;
        }
        .divider::before, .divider::after {
          content: '';
          flex: 1;
          border-bottom: 1px solid var(--border-light);
        }
        .divider span {
          padding: 0 12px;
        }

        .error-alert {
          background: #FDECEB;
          border: 1px solid #E5A49D;
          color: #8E2820;
          padding: 10px 14px;
          border-radius: var(--radius-sm);
          font-size: 0.9rem;
          text-align: center;
        }

        .security-footer {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 0.8rem;
          color: var(--text-secondary);
          text-align: center;
        }

        @media (max-width: 960px) {
          .login-hero-container {
            grid-template-columns: 1fr;
            gap: 32px;
          }
          .hero-headline {
            font-size: 2rem;
          }
        }
      `}</style>
    </div>
  );
}
