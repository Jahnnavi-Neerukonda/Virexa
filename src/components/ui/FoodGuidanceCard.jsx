import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  BookOpen,
  FileText,
  ExternalLink,
  Info
} from 'lucide-react';

export default function FoodGuidanceCard({ guidance }) {
  const [expanded, setExpanded] = useState(false);

  if (!guidance) return null;

  const verdictConfig = {
    YES: {
      label: 'YES',
      className: 'fg-badge-yes',
      Icon: CheckCircle2
    },
    NO: {
      label: 'NO',
      className: 'fg-badge-no',
      Icon: XCircle
    },
    NEEDS_REVIEW: {
      label: 'NEEDS REVIEW',
      className: 'fg-badge-review',
      Icon: AlertTriangle
    }
  }[guidance.verdict] || {
    label: 'NEEDS REVIEW',
    className: 'fg-badge-review',
    Icon: AlertTriangle
  };

  const VerdictIcon = verdictConfig.Icon;

  return (
    <div className="food-guidance-card">
      <div className="fg-top-row">
        <span className={`fg-verdict-badge ${verdictConfig.className}`}>
          <VerdictIcon size={14} />
          <span>{verdictConfig.label}</span>
        </span>
        {guidance.foodItem && <span className="fg-food-chip">{guidance.foodItem}</span>}
      </div>

      <p className="fg-short-answer">{guidance.shortAnswer}</p>

      {!guidance.recordsAvailable && (
        <div className="fg-notice-banner">
          <Info size={14} />
          <span>No personal medical records were available on file for this check.</span>
        </div>
      )}

      {guidance.warnings && guidance.warnings.length > 0 && (
        <div className="fg-warnings-list">
          {guidance.warnings.map((w, idx) => (
            <div key={idx} className="fg-warning-line">
              <AlertTriangle size={13} />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {guidance.beneficialSuggestions && guidance.beneficialSuggestions.length > 0 && (
        <div className="fg-suggestions-row">
          <span className="fg-sub-label">Generally helpful options:</span>
          <div className="fg-pills-wrap">
            {guidance.beneficialSuggestions.map((item, idx) => (
              <span key={idx} className="fg-pill-good">{item}</span>
            ))}
          </div>
        </div>
      )}

      {guidance.moderationNotes && guidance.moderationNotes.length > 0 && (
        <div className="fg-suggestions-row">
          <span className="fg-sub-label">Moderate or use caution:</span>
          <div className="fg-pills-wrap">
            {guidance.moderationNotes.map((item, idx) => (
              <span key={idx} className="fg-pill-caution">{item}</span>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="fg-why-btn"
      >
        <span>Why?</span>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {expanded && (
        <div className="fg-why-drawer">
          <div className="fg-why-block">
            <div className="fg-why-heading">
              <BookOpen size={14} className="text-cyan" />
              <strong>Explanation & Context</strong>
            </div>
            <p className="fg-why-text">{guidance.whyExplanation}</p>
          </div>

          <div className="fg-why-block">
            <div className="fg-why-heading">
              <FileText size={14} className="text-teal" />
              <strong>Patient Records Checked</strong>
            </div>
            {guidance.patientRecordsUsed && guidance.patientRecordsUsed.length > 0 ? (
              <ul className="fg-list">
                {guidance.patientRecordsUsed.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            ) : (
              <p className="fg-muted">No relevant patient records were available on file.</p>
            )}
          </div>

          {guidance.evidenceSources && guidance.evidenceSources.length > 0 && (
            <>
              {guidance.evidenceSources.some(s => s.category === 'NUTRITION_FACT' || s.category === 'EVIDENCE_GAP') && (
                <div className="fg-why-block">
                  <div className="fg-why-heading">
                    <BookOpen size={14} className="text-cyan" />
                    <strong>Nutritional Composition Facts (Not Clinical Advice)</strong>
                  </div>
                  <ul className="fg-list">
                    {guidance.evidenceSources
                      .filter(s => s.category === 'NUTRITION_FACT' || s.category === 'EVIDENCE_GAP')
                      .map((src, idx) => (
                        <li key={`nf-${idx}`}>
                          <strong>{src.sourceName}:</strong> {src.detail}
                          {src.sourceUrl && (
                            <>
                              {' '}
                              <a href={src.sourceUrl} target="_blank" rel="noreferrer" className="fg-source-link">
                                Source <ExternalLink size={11} />
                              </a>
                            </>
                          )}
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              <div className="fg-why-block">
                <div className="fg-why-heading">
                  <BookOpen size={14} className="text-amber" />
                  <strong>Clinical Guideline References</strong>
                </div>
                <ul className="fg-list">
                  {guidance.evidenceSources
                    .filter(s => s.category !== 'NUTRITION_FACT' && s.category !== 'EVIDENCE_GAP')
                    .map((src, idx) => (
                      <li key={`cg-${idx}`}>
                        <strong>{src.sourceName}:</strong> {src.detail}
                        {src.sourceUrl && (
                          <>
                            {' '}
                            <a href={src.sourceUrl} target="_blank" rel="noreferrer" className="fg-source-link">
                              Source <ExternalLink size={11} />
                            </a>
                          </>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            </>
          )}
        </div>
      )}

      <style>{`
        .food-guidance-card {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 14px 16px;
          background: rgba(13, 23, 38, 0.95);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
          border-top-left-radius: 2px;
        }

        .fg-top-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .fg-verdict-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: var(--radius-full);
          font-size: 0.75rem;
          font-weight: 800;
          letter-spacing: 0.04em;
        }

        .fg-badge-yes {
          background: rgba(16, 185, 129, 0.18);
          color: #34d399;
          border: 1px solid rgba(16, 185, 129, 0.4);
        }

        .fg-badge-no {
          background: rgba(239, 68, 68, 0.18);
          color: #f87171;
          border: 1px solid rgba(239, 68, 68, 0.4);
        }

        .fg-badge-review {
          background: rgba(245, 158, 11, 0.18);
          color: #fbbf24;
          border: 1px solid rgba(245, 158, 11, 0.4);
        }

        .fg-food-chip {
          font-size: 0.75rem;
          padding: 2px 9px;
          border-radius: var(--radius-full);
          background: rgba(56, 189, 248, 0.12);
          color: #7dd3fc;
          text-transform: capitalize;
        }

        .fg-short-answer {
          font-size: 0.9rem;
          color: var(--text-primary);
          line-height: 1.5;
        }

        .fg-notice-banner {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 7px 10px;
          border-radius: 6px;
          background: rgba(2, 132, 199, 0.1);
          border: 1px solid rgba(56, 189, 248, 0.25);
          color: #7dd3fc;
          font-size: 0.775rem;
        }

        .fg-warnings-list {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .fg-warning-line {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.775rem;
          color: #fbbf24;
          background: rgba(245, 158, 11, 0.08);
          padding: 6px 9px;
          border-radius: 6px;
        }

        .fg-suggestions-row {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .fg-sub-label {
          font-size: 0.725rem;
          color: var(--text-muted);
          font-weight: 600;
        }

        .fg-pills-wrap {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        .fg-pill-good {
          font-size: 0.75rem;
          padding: 3px 9px;
          border-radius: var(--radius-full);
          background: rgba(16, 185, 129, 0.12);
          color: #6ee7b7;
          border: 1px solid rgba(16, 185, 129, 0.25);
        }

        .fg-pill-caution {
          font-size: 0.75rem;
          padding: 3px 9px;
          border-radius: var(--radius-full);
          background: rgba(245, 158, 11, 0.12);
          color: #fcd34d;
          border: 1px solid rgba(245, 158, 11, 0.25);
        }

        .fg-why-btn {
          align-self: flex-start;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          background: rgba(2, 132, 199, 0.12);
          border: 1px solid rgba(6, 182, 212, 0.35);
          border-radius: var(--radius-full);
          color: #38bdf8;
          padding: 4px 12px;
          font-size: 0.75rem;
          font-weight: 600;
          cursor: pointer;
        }
        .fg-why-btn:hover {
          background: rgba(2, 132, 199, 0.22);
        }

        .fg-why-drawer {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 10px 12px;
          background: rgba(0, 0, 0, 0.28);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          font-size: 0.78rem;
        }

        .fg-why-block {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .fg-why-heading {
          display: flex;
          align-items: center;
          gap: 6px;
          color: var(--text-primary);
        }

        .fg-why-text {
          color: var(--text-secondary);
          line-height: 1.45;
        }

        .fg-list {
          margin: 0;
          padding-left: 18px;
          color: var(--text-secondary);
          display: flex;
          flex-direction: column;
          gap: 3px;
        }

        .fg-source-link {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          color: #38bdf8;
          text-decoration: none;
        }

        .fg-muted {
          color: var(--text-muted);
          font-style: italic;
        }
      `}</style>
    </div>
  );
}
