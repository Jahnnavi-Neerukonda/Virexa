import React from 'react';
import { 
  GitCompare, 
  PlusCircle, 
  MinusCircle, 
  TrendingUp, 
  FileCheck, 
  AlertCircle,
  Sparkles,
  X
} from 'lucide-react';

export default function ReportComparisonCard({ 
  comparison, 
  recordA, 
  recordB, 
  onClose 
}) {
  if (!comparison) return null;

  return (
    <div className="comparison-timeline-card virexa-card virexa-card-glow">
      <div className="card-top-header">
        <div className="header-left">
          <div className="icon-badge-box">
            <GitCompare size={20} className="text-cyan animate-pulse" />
          </div>
          <div>
            <h3>Medical Report Comparison Matrix</h3>
            <span className="card-subtitle">
              Comparing <strong>{recordA?.title || 'Record A'}</strong> vs <strong>{recordB?.title || 'Record B'}</strong>
            </span>
          </div>
        </div>

        {onClose && (
          <button onClick={onClose} className="close-btn" title="Close Comparison">
            <X size={18} />
          </button>
        )}
      </div>

      {/* Safety Notice Banner */}
      <div className="safety-disclaimer-bar">
        <AlertCircle size={14} className="text-amber" />
        <span>Objective summary of record differences. No clinical diagnoses or medical conclusions provided.</span>
      </div>

      {/* Objective Summary Text */}
      <div className="summary-box">
        <Sparkles size={16} className="text-cyan mt-1" />
        <p>{comparison.summary}</p>
      </div>

      {/* 4 Category Matrix Grid */}
      <div className="matrix-grid">
        {/* 1. New Findings */}
        <div className="matrix-column">
          <div className="col-header">
            <FileCheck size={16} className="text-cyan" />
            <h4>New Findings & Diagnosis</h4>
          </div>
          <div className="items-list">
            {comparison.newFindings && comparison.newFindings.length > 0 ? (
              comparison.newFindings.map((item, idx) => (
                <div key={idx} className="matrix-item item-blue">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">No new clinical findings detected.</span>
            )}
          </div>
        </div>

        {/* 2. Added Medications */}
        <div className="matrix-column">
          <div className="col-header">
            <PlusCircle size={16} className="text-emerald" />
            <h4>Added Medications</h4>
          </div>
          <div className="items-list">
            {comparison.addedMedications && comparison.addedMedications.length > 0 ? (
              comparison.addedMedications.map((item, idx) => (
                <div key={idx} className="matrix-item item-green">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">No new medications added.</span>
            )}
          </div>
        </div>

        {/* 3. Removed Medications */}
        <div className="matrix-column">
          <div className="col-header">
            <MinusCircle size={16} className="text-amber" />
            <h4>Discontinued Medications</h4>
          </div>
          <div className="items-list">
            {comparison.removedMedications && comparison.removedMedications.length > 0 ? (
              comparison.removedMedications.map((item, idx) => (
                <div key={idx} className="matrix-item item-amber">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">No medications discontinued.</span>
            )}
          </div>
        </div>

        {/* 4. Trends & Shifts */}
        <div className="matrix-column">
          <div className="col-header">
            <TrendingUp size={16} className="text-teal" />
            <h4>Vitals & Lab Trends</h4>
          </div>
          <div className="items-list">
            {comparison.trends && comparison.trends.length > 0 ? (
              comparison.trends.map((item, idx) => (
                <div key={idx} className="matrix-item item-teal">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">Lab values stable across both reports.</span>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .comparison-timeline-card {
          display: flex;
          flex-direction: column;
          gap: 16px;
          padding: 20px;
          margin-bottom: 20px;
          border: 1px solid rgba(6, 182, 212, 0.4);
          background: rgba(13, 23, 38, 0.95);
        }

        .card-top-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .header-left {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .icon-badge-box {
          width: 44px;
          height: 44px;
          border-radius: var(--radius-sm);
          background: rgba(2, 132, 199, 0.2);
          border: 1px solid rgba(6, 182, 212, 0.4);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .card-subtitle {
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        .close-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
        }
        .close-btn:hover {
          color: var(--text-primary);
        }

        .safety-disclaimer-bar {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 12px;
          background: rgba(245, 158, 11, 0.1);
          border: 1px solid rgba(245, 158, 11, 0.25);
          border-radius: 4px;
          color: #fbbf24;
          font-size: 0.775rem;
        }

        .summary-box {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          padding: 12px;
          background: rgba(2, 132, 199, 0.1);
          border: 1px solid rgba(6, 182, 212, 0.2);
          border-radius: var(--radius-sm);
          font-size: 0.85rem;
          color: var(--text-primary);
          line-height: 1.5;
        }

        .matrix-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 14px;
        }

        .matrix-column {
          display: flex;
          flex-direction: column;
          gap: 10px;
          background: rgba(0, 0, 0, 0.25);
          border: 1px solid var(--border-light);
          padding: 12px;
          border-radius: var(--radius-sm);
        }

        .col-header {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .col-header h4 {
          font-size: 0.85rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .items-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .matrix-item {
          padding: 6px 10px;
          border-radius: 4px;
          font-size: 0.775rem;
          line-height: 1.4;
        }

        .item-blue {
          background: rgba(2, 132, 199, 0.15);
          color: #38bdf8;
        }

        .item-green {
          background: rgba(16, 185, 129, 0.15);
          color: #34d399;
        }

        .item-amber {
          background: rgba(245, 158, 11, 0.15);
          color: #fbbf24;
        }

        .item-teal {
          background: rgba(13, 148, 136, 0.15);
          color: #2dd4bf;
        }

        .no-diff {
          font-size: 0.75rem;
          color: var(--text-muted);
          font-style: italic;
        }

        @media (max-width: 768px) {
          .matrix-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
