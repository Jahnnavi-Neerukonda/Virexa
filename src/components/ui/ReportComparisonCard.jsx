import React from 'react';
import {
  GitCompare,
  PlusCircle,
  MinusCircle,
  TrendingUp,
  FileCheck,
  AlertCircle,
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
    <div className="comparison-timeline-card virexa-card">
      <div className="card-top-header">
        <div className="header-left">
          <div className="icon-badge-box">
            <GitCompare size={20} className="text-cyan" aria-hidden="true" />
          </div>
          <div>
            <h3>Report Comparison Summary</h3>
            <span className="card-subtitle">
              Comparing <strong>{recordA?.title || 'Earlier Report'}</strong> with <strong>{recordB?.title || 'Later Report'}</strong>
            </span>
          </div>
        </div>

        {onClose && (
          <button type="button" onClick={onClose} className="close-btn" aria-label="Close comparison">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="safety-disclaimer-bar">
        <AlertCircle size={15} className="text-amber" aria-hidden="true" />
        <span>This shows objective differences between your two documents. Always review changes with your doctor.</span>
      </div>

      <div className="summary-box">
        <p>{comparison.summary}</p>
      </div>

      <div className="matrix-grid">
        <div className="matrix-column">
          <div className="col-header">
            <FileCheck size={16} className="text-cyan" aria-hidden="true" />
            <h4>New Notes or Findings</h4>
          </div>
          <div className="items-list">
            {comparison.newFindings && comparison.newFindings.length > 0 ? (
              comparison.newFindings.map((item, idx) => (
                <div key={idx} className="matrix-item item-peach">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">No new findings listed.</span>
            )}
          </div>
        </div>

        <div className="matrix-column">
          <div className="col-header">
            <PlusCircle size={16} className="text-emerald" aria-hidden="true" />
            <h4>Added Medicines</h4>
          </div>
          <div className="items-list">
            {comparison.addedMedications && comparison.addedMedications.length > 0 ? (
              comparison.addedMedications.map((item, idx) => (
                <div key={idx} className="matrix-item item-mint">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">No new medicines added.</span>
            )}
          </div>
        </div>

        <div className="matrix-column">
          <div className="col-header">
            <MinusCircle size={16} className="text-amber" aria-hidden="true" />
            <h4>Medicines Not Listed in Newer Report</h4>
          </div>
          <div className="items-list">
            {comparison.removedMedications && comparison.removedMedications.length > 0 ? (
              comparison.removedMedications.map((item, idx) => (
                <div key={idx} className="matrix-item item-yellow">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">None removed.</span>
            )}
          </div>
        </div>

        <div className="matrix-column">
          <div className="col-header">
            <TrendingUp size={16} className="text-emerald" aria-hidden="true" />
            <h4>Lab &amp; Vital Changes</h4>
          </div>
          <div className="items-list">
            {comparison.trends && comparison.trends.length > 0 ? (
              comparison.trends.map((item, idx) => (
                <div key={idx} className="matrix-item item-mint">
                  <span>{item}</span>
                </div>
              ))
            ) : (
              <span className="no-diff">No lab value shifts listed.</span>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .comparison-timeline-card {
          display: flex;
          flex-direction: column;
          gap: 16px;
          padding: 22px;
          margin-bottom: 18px;
          border: 1px solid var(--border-light);
          background: var(--white);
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
          border-radius: 10px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .card-subtitle {
          font-size: 0.85rem;
          color: var(--text-secondary);
        }

        .close-btn {
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: 8px;
          color: var(--text-primary);
          cursor: pointer;
          min-width: 38px;
          min-height: 38px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .safety-disclaimer-bar {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 12px;
          background: #FBF1D9;
          border: 1px solid var(--warm-yellow);
          border-radius: var(--radius-sm);
          color: #634609;
          font-size: 0.85rem;
        }

        .summary-box {
          padding: 12px 14px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          font-size: 0.94rem;
          color: var(--text-primary);
          line-height: 1.55;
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
          background: var(--cream);
          border: 1px solid var(--border-light);
          padding: 14px;
          border-radius: var(--radius-sm);
        }

        .col-header {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .col-header h4 {
          font-size: 0.92rem;
          color: var(--text-primary);
        }

        .items-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .matrix-item {
          padding: 7px 10px;
          border-radius: 6px;
          font-size: 0.85rem;
          line-height: 1.4;
          color: var(--text-primary);
        }

        .item-peach { background: var(--peach-pale); }
        .item-mint { background: var(--mint); }
        .item-yellow { background: var(--warm-yellow); }

        .no-diff {
          font-size: 0.84rem;
          color: var(--text-secondary);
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
