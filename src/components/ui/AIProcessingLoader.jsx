import React from 'react';
import { Loader2 } from 'lucide-react';

export default function AIProcessingLoader({
  message = 'Checking your records...',
  subMessage = 'Reading your saved reports and preparing a clear answer.'
}) {
  return (
    <div className="ai-loader-container virexa-card" role="status" aria-live="polite">
      <div className="loader-ring-outer" aria-hidden="true">
        <Loader2 size={24} className="animate-spin text-cyan" />
      </div>

      <div className="loader-text-group">
        <h4 className="loader-title">{message}</h4>
        <span className="loader-sub">{subMessage}</span>
      </div>

      <div className="loader-progress-bar" aria-hidden="true">
        <div className="loader-progress-fill"></div>
      </div>

      <style>{`
        .ai-loader-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 20px;
          text-align: center;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
        }

        .loader-ring-outer {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .loader-text-group {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .loader-title {
          font-size: 0.96rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .loader-sub {
          font-size: 0.84rem;
          color: var(--text-secondary);
        }

        .loader-progress-bar {
          width: 60%;
          height: 5px;
          background: var(--border-light);
          border-radius: var(--radius-full);
          overflow: hidden;
        }

        .loader-progress-fill {
          height: 100%;
          width: 40%;
          background: var(--primary);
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
