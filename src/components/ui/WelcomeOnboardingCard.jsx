import React from 'react';
import { useNavigate } from 'react-router-dom';
import { UploadCloud, MessageCircleHeart, Clock, ShieldCheck, ArrowRight } from 'lucide-react';

export default function WelcomeOnboardingCard({ userName }) {
  const navigate = useNavigate();

  return (
    <div className="welcome-onboarding-card virexa-card">
      <div className="onboarding-header">
        <div>
          <h2>Welcome to Virexa, {userName || 'Friend'}</h2>
          <p className="subtitle">Get started in 3 easy steps. Everything stays organized for you.</p>
        </div>
      </div>

      <div className="three-steps-grid">
        <div className="step-card">
          <div className="step-number-badge">Step 1</div>
          <div className="step-icon-circle bg-peach">
            <UploadCloud size={20} className="text-cyan" aria-hidden="true" />
          </div>
          <h4>Add a report or prescription</h4>
          <p>Take a photo or upload a PDF of your lab results, clinic note, or prescription.</p>
        </div>

        <div className="step-card">
          <div className="step-number-badge">Step 2</div>
          <div className="step-icon-circle bg-mint">
            <MessageCircleHeart size={20} className="text-emerald" aria-hidden="true" />
          </div>
          <h4>Review &amp; understand simply</h4>
          <p>Check the extracted details, ask everyday questions, and get clear explanations.</p>
        </div>

        <div className="step-card">
          <div className="step-number-badge">Step 3</div>
          <div className="step-icon-circle bg-lavender">
            <Clock size={20} className="text-violet" aria-hidden="true" />
          </div>
          <h4>Keep everything in one timeline</h4>
          <p>Compare older reports, review medicines, and set helpful reminders.</p>
        </div>
      </div>

      <div className="onboarding-cta-footer">
        <button
          type="button"
          onClick={() => navigate('/upload')}
          className="btn btn-primary"
          style={{ padding: '12px 24px', fontSize: '1rem' }}
        >
          <UploadCloud size={19} aria-hidden="true" />
          <span>Add Your First Document</span>
          <ArrowRight size={17} aria-hidden="true" />
        </button>

        <div className="privacy-trust-note">
          <ShieldCheck size={15} className="text-emerald" aria-hidden="true" />
          <span>Your medical records remain private to your signed-in account.</span>
        </div>
      </div>

      <style>{`
        .welcome-onboarding-card {
          padding: 26px;
          display: flex;
          flex-direction: column;
          gap: 20px;
          background: var(--cream);
          border: 1px solid var(--border-light);
        }

        .onboarding-header h2 {
          font-size: 1.35rem;
          color: var(--text-primary);
        }

        .subtitle {
          font-size: 0.95rem;
          color: var(--text-secondary);
          margin-top: 4px;
        }

        .three-steps-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }

        .step-card {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding: 18px;
          background: var(--white);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
        }

        .step-number-badge {
          position: absolute;
          top: 12px;
          right: 14px;
          font-size: 0.78rem;
          font-weight: 700;
          color: var(--text-secondary);
        }

        .step-icon-circle {
          width: 42px;
          height: 42px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .bg-peach { background: var(--peach-pale); }
        .bg-mint { background: var(--mint); }
        .bg-lavender { background: var(--lavender); }

        .step-card h4 {
          font-size: 0.98rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .step-card p {
          font-size: 0.875rem;
          color: var(--text-secondary);
          line-height: 1.5;
        }

        .onboarding-cta-footer {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          padding-top: 6px;
        }

        .privacy-trust-note {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.84rem;
          color: var(--text-secondary);
        }

        @media (max-width: 900px) {
          .three-steps-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
