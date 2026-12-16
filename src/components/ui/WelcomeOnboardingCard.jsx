import React from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  UploadCloud, 
  Sparkles, 
  Clock, 
  ShieldCheck, 
  ArrowRight,
  HeartPulse
} from 'lucide-react';

export default function WelcomeOnboardingCard({ userName }) {
  const navigate = useNavigate();

  return (
    <div className="welcome-onboarding-card virexa-card virexa-card-glow">
      <div className="onboarding-header">
        <div className="onboarding-badge-icon">
          <HeartPulse size={28} className="text-cyan animate-pulse" />
        </div>
        <div>
          <h2>Welcome to Virexa, {userName || 'Patient'}!</h2>
          <p className="subtitle">Your intelligent, history-first AI healthcare pilot. Let's set up your medical profile in 3 simple steps.</p>
        </div>
      </div>

      {/* 3 Short Steps */}
      <div className="three-steps-grid">
        <div className="step-card">
          <div className="step-number-badge">1</div>
          <div className="step-icon-circle bg-cyan">
            <UploadCloud size={20} className="text-cyan" />
          </div>
          <h4>Upload Medical Records</h4>
          <p>Drop your lab reports, prescriptions, doctor notes, or imaging scans in PDF or image format.</p>
        </div>

        <div className="step-card">
          <div className="step-number-badge">2</div>
          <div className="step-icon-circle bg-teal">
            <Sparkles size={20} className="text-teal" />
          </div>
          <h4>AI Extraction & Categorization</h4>
          <p>Gemini Vision parses your test values into Permanent Memory and Active Treatment records.</p>
        </div>

        <div className="step-card">
          <div className="step-number-badge">3</div>
          <div className="step-icon-circle bg-violet">
            <Clock size={20} className="text-violet" />
          </div>
          <h4>Ask HealthPilot & Track Timeline</h4>
          <p>Get clear, document-grounded explanations of your reports and prescriptions while tracking your chronological timeline.</p>
        </div>
      </div>

      {/* Large Primary Upload Button CTA */}
      <div className="onboarding-cta-footer">
        <button 
          onClick={() => navigate('/upload')}
          className="btn btn-primary large-upload-cta"
        >
          <UploadCloud size={20} />
          <span>Upload Your First Medical Record</span>
          <ArrowRight size={18} />
        </button>

        <div className="privacy-trust-note">
          <ShieldCheck size={14} className="text-emerald" />
          <span>HIPAA-compliant encrypted storage. You retain 100% control over your data.</span>
        </div>
      </div>

      <style>{`
        .welcome-onboarding-card {
          padding: 30px;
          display: flex;
          flex-direction: column;
          gap: 24px;
          background: linear-gradient(135deg, rgba(13, 23, 38, 0.95) 0%, rgba(9, 13, 22, 0.95) 100%);
          border: 1px solid rgba(6, 182, 212, 0.35);
        }

        .onboarding-header {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .onboarding-badge-icon {
          width: 56px;
          height: 56px;
          border-radius: 50%;
          background: rgba(2, 132, 199, 0.15);
          border: 1px solid rgba(6, 182, 212, 0.4);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .subtitle {
          font-size: 0.9rem;
          color: var(--text-muted);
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
          gap: 10px;
          padding: 20px;
          background: rgba(0, 0, 0, 0.25);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
        }

        .step-number-badge {
          position: absolute;
          top: 12px;
          right: 14px;
          font-size: 0.75rem;
          font-weight: 800;
          color: var(--text-muted);
          opacity: 0.5;
        }

        .step-icon-circle {
          width: 42px;
          height: 42px;
          border-radius: var(--radius-sm);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .bg-cyan { background: rgba(2, 132, 199, 0.15); }
        .bg-teal { background: rgba(13, 148, 136, 0.15); }
        .bg-violet { background: rgba(139, 92, 246, 0.15); }

        .step-card h4 {
          font-size: 0.95rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .step-card p {
          font-size: 0.8rem;
          color: var(--text-muted);
          line-height: 1.5;
        }

        .onboarding-cta-footer {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          padding-top: 10px;
        }

        .large-upload-cta {
          padding: 14px 32px;
          font-size: 1rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          gap: 10px;
          border-radius: var(--radius-md);
          box-shadow: 0 4px 20px rgba(2, 132, 199, 0.4);
        }

        .privacy-trust-note {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        @media (max-width: 900px) {
          .three-steps-grid {
            grid-template-columns: 1fr;
          }
          .onboarding-header {
            flex-direction: column;
            align-items: flex-start;
          }
        }
      `}</style>
    </div>
  );
}
