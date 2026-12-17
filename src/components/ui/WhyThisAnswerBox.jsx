import React, { useState } from 'react';
import {
  HelpCircle,
  ChevronDown,
  ChevronUp,
  FileText,
  Stethoscope,
  BookOpen,
  CheckCircle2,
  XCircle
} from 'lucide-react';

export default function WhyThisAnswerBox({
  historyUsed = [],
  doctorAdviceUsed = false,
  generalKnowledgeUsed = false,
  doctorName = ''
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="why-answer-container">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="why-answer-toggle-btn"
        aria-expanded={isOpen}
      >
        <HelpCircle size={15} aria-hidden="true" />
        <span>Where did this come from?</span>
        {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {isOpen && (
        <div className="why-answer-body virexa-card">
          <div className="transparency-row">
            <div className="row-header">
              <FileText size={15} className="text-cyan" aria-hidden="true" />
              <strong>Your documents checked:</strong>
            </div>
            <div className="history-tags-list">
              {historyUsed && historyUsed.length > 0 ? (
                historyUsed.map((item, idx) => (
                  <span key={idx} className="history-citation-pill">
                    ✓ {item}
                  </span>
                ))
              ) : (
                <span className="muted-text">No specific uploaded document was used</span>
              )}
            </div>
          </div>

          <div className="transparency-row">
            <div className="row-header">
              <Stethoscope size={15} className="text-emerald" aria-hidden="true" />
              <strong>Doctor notes included:</strong>
            </div>
            <div className="status-item">
              {doctorAdviceUsed ? (
                <span className="badge badge-emerald">
                  <CheckCircle2 size={12} /> Yes {doctorName ? `(${doctorName})` : ''}
                </span>
              ) : (
                <span className="badge badge-slate">
                  <XCircle size={12} /> None used
                </span>
              )}
            </div>
          </div>

          <div className="transparency-row">
            <div className="row-header">
              <BookOpen size={15} className="text-amber" aria-hidden="true" />
              <strong>General medical knowledge:</strong>
            </div>
            <div className="status-item">
              {generalKnowledgeUsed ? (
                <span className="badge badge-amber">
                  Used for plain-language explanations
                </span>
              ) : (
                <span className="badge badge-teal">
                  Only your saved records &amp; safety rules used
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      <style>{`
        .why-answer-container {
          margin-top: 8px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
        }

        .why-answer-toggle-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          min-height: 36px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          padding: 5px 12px;
          color: var(--primary-hover);
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
        }
        .why-answer-toggle-btn:hover {
          background: var(--peach-pale);
          border-color: var(--peach);
        }

        .why-answer-body {
          margin-top: 8px;
          width: 100%;
          max-width: 520px;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          font-size: 0.85rem;
          box-shadow: none;
        }

        .transparency-row {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .row-header {
          display: flex;
          align-items: center;
          gap: 7px;
          color: var(--text-primary);
        }

        .history-tags-list {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-left: 22px;
        }

        .history-citation-pill {
          font-size: 0.8rem;
          background: var(--white);
          border: 1px solid var(--border-light);
          color: var(--text-primary);
          padding: 3px 9px;
          border-radius: 6px;
        }

        .muted-text {
          font-size: 0.82rem;
          color: var(--text-secondary);
        }
      `}</style>
    </div>
  );
}
