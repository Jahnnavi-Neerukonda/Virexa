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
            <div className="logo-badge">
              <Activity size={24} className="text-teal" />
            </div>
            <span className="logo-title font-display">Virexa</span>
          </div>

          <h1 className="hero-headline">
            Intelligent Medical Records & <span className="gradient-text">AI HealthPilot</span>
          </h1>

          <p className="hero-description">
            Unify your medical reports, track health timelines, and understand prescriptions with {getGeminiModelDisplayName()} and Firebase Cloud Infrastructure.
          </p>

          <div className="feature-grid">
            <div className="feature-item">
              <CheckCircle2 size={18} className="text-teal" />
              <span>Firebase Google Auth & Firestore Storage</span>
            </div>
            <div className="feature-item">
              <CheckCircle2 size={18} className="text-cyan" />
              <span>Instant AI OCR & Medical Report Summarization</span>
            </div>
            <div className="feature-item">
              <CheckCircle2 size={18} className="text-purple" />
              <span>Interactive Patient Timeline & Vitals Analytics</span>
            </div>
            <div className="feature-item">
              <CheckCircle2 size={18} className="text-emerald" />
              <span>HIPAA Compliant & End-to-End Encryption Shell</span>
            </div>
          </div>
        </div>

        {/* Right Authentication Card */}
        <div className="login-right">
          <div className="auth-card virexa-card virexa-card-glow">
            <div className="auth-header">
              <div className="auth-icon-circle">
                <Stethoscope size={28} className="text-teal" />
              </div>
              <h2>Welcome to Virexa</h2>
              <p>Sign in to access your secure AI health workspace</p>
            </div>

            {error && (
              <div className="error-alert">
                <span>{error}</span>
              </div>
            )}

            <div className="auth-actions">
              {/* Primary Google Sign-In */}
              <button 
                onClick={handleGoogleLogin} 
                disabled={loading}
                className="btn btn-google w-full"
              >
                {loading ? (
                  <Loader2 size={20} className="animate-spin text-cyan" />
                ) : (
                  <svg className="google-svg" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                )}
                <span>{loading ? 'Authenticating...' : 'Sign in with Google'}</span>
              </button>

              <div className="divider">
                <span>OR PREVIEW DEMO</span>
              </div>

              {/* Demo Mode Quick Access */}
              <button onClick={handleDemoLogin} className="btn btn-secondary w-full">
                <span>Explore Interactive Demo (Jahnavi)</span>
                <ArrowRight size={16} />
              </button>
            </div>

            <div className="security-footer">
              <Lock size={12} />
              <span>Protected by Firebase Authentication & OAuth 2.0</span>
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
          padding: 40px 20px;
        }

        .login-hero-container {
          display: grid;
          grid-template-columns: 1.1fr 0.9fr;
          gap: 60px;
          max-width: 1200px;
          width: 100%;
          align-items: center;
        }

        .login-left {
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        .brand-header {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .logo-badge {
          width: 44px;
          height: 44px;
          border-radius: var(--radius-md);
          background: rgba(13, 148, 136, 0.15);
          border: 1px solid rgba(13, 148, 136, 0.3);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .logo-title {
          font-size: 1.8rem;
          font-weight: 800;
          color: var(--text-primary);
        }

        .hero-headline {
          font-size: 2.75rem;
          font-weight: 800;
          line-height: 1.15;
          letter-spacing: -0.03em;
        }

        .hero-description {
          font-size: 1.05rem;
          color: var(--text-secondary);
          line-height: 1.6;
        }

        .feature-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 14px;
          margin-top: 10px;
        }

        .feature-item {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 0.925rem;
          color: var(--text-primary);
        }

        .auth-card {
          padding: 36px 32px;
          display: flex;
          flex-direction: column;
          gap: 24px;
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
          border-radius: 50%;
          background: rgba(2, 132, 199, 0.15);
          border: 1px solid rgba(2, 132, 199, 0.3);
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 8px;
        }

        .auth-header h2 {
          font-size: 1.5rem;
          font-weight: 700;
        }

        .auth-header p {
          font-size: 0.875rem;
          color: var(--text-muted);
        }

        .auth-actions {
          display: flex;
          flex-direction: column;
          gap: 16px;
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
          color: var(--text-muted);
          font-size: 0.725rem;
          font-weight: 700;
          letter-spacing: 0.05em;
        }
        .divider::before, .divider::after {
          content: '';
          flex: 1;
          border-bottom: 1px solid var(--border-light);
        }
        .divider span {
          padding: 0 10px;
        }

        .error-alert {
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.3);
          color: #f87171;
          padding: 10px 14px;
          border-radius: var(--radius-sm);
          font-size: 0.85rem;
          text-align: center;
        }

        .security-footer {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 0.725rem;
          color: var(--text-muted);
        }

        @media (max-width: 1024px) {
          .login-hero-container {
            grid-template-columns: 1fr;
            gap: 40px;
          }
          .hero-headline {
            font-size: 2.2rem;
          }
        }
      `}</style>
    </div>
  );
}
