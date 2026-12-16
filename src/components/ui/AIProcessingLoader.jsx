import React from 'react';
import { Brain, Loader2, Sparkles } from 'lucide-react';

export default function AIProcessingLoader({ message = 'Virexa is analyzing your medical history...', subMessage = 'Synthesizing Firestore patient records & running Gemini AI reasoning...' }) {
  return (
    <div className="ai-loader-container virexa-card">
      <div className="loader-ring-outer">
        <div className="loader-ring-inner">
          <Brain size={28} className="text-cyan animate-pulse" />
        </div>
      </div>

      <div className="loader-text-group">
        <h4 className="loader-title">{message}</h4>
        <span className="loader-sub">{subMessage}</span>
      </div>

      <div className="loader-progress-bar">
        <div className="loader-progress-fill"></div>
      </div>

      <style>{`
        .ai-loader-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 14px;
          padding: 24px;
          text-align: center;
          background: rgba(2, 132, 199, 0.06);
          border: 1px solid rgba(6, 182, 212, 0.3);
          border-radius: var(--radius-md);
        }

        .loader-ring-outer {
          position: relative;
          width: 64px;
          height: 64px;
          border-radius: 50%;
          border: 2px solid rgba(6, 182, 212, 0.2);
          border-top-color: #38bdf8;
          animation: spinRing 1.5s linear infinite;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .loader-ring-inner {
          display: flex;
          align-items: center;
          justify-content: center;
        }

        @keyframes spinRing {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }

        .loader-text-group {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .loader-title {
          font-size: 0.95rem;
          font-weight: 700;
          color: #38bdf8;
        }

        .loader-sub {
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        .loader-progress-bar {
          width: 60%;
          height: 4px;
          background: rgba(255, 255, 255, 0.1);
          border-radius: var(--radius-full);
          overflow: hidden;
        }

        .loader-progress-fill {
          height: 100%;
          width: 40%;
          background: linear-gradient(90deg, #0284c7, #0d9488);
          border-radius: var(--radius-full);
          animation: progressIndeterminate 1.8s ease-in-out infinite;
        }

        @keyframes progressIndeterminate {
          0% { transform: translateX(-100%); width: 30%; }
          50% { transform: translateX(100%); width: 60%; }
          100% { transform: translateX(300%); width: 30%; }
        }
      `}</style>
    </div>
  );
}
