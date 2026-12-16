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
        onClick={() => setIsOpen(!isOpen)}
        className="why-answer-toggle-btn"
      >
        <HelpCircle size={14} className="text-cyan" />
        <span>Why this answer?</span>
        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {isOpen && (
        <div className="why-answer-body virexa-card">
          <div className="transparency-row">
            <div className="row-header">
              <FileText size={15} className="text-cyan" />
              <strong>Source documents & records referenced:</strong>
            </div>
            <div className="history-tags-list">
              {historyUsed && historyUsed.length > 0 ? (
                historyUsed.map((item, idx) => (
                  <span key={idx} className="history-citation-pill">
                    ✓ {item}
                  </span>
                ))
              ) : (
                <span className="muted-text">No specific uploaded record referenced</span>
              )}
            </div>
          </div>

          <div className="transparency-row">
            <div className="row-header">
              <Stethoscope size={15} className="text-teal" />
              <strong>Doctor notes referenced:</strong>
            </div>
            <div className="status-item">
              {doctorAdviceUsed ? (
                <span className="badge badge-emerald flex-inline">
                  <CheckCircle2 size={12} /> Yes {doctorName ? `(${doctorName})` : ''}
                </span>
              ) : (
                <span className="badge badge-slate flex-inline">
                  <XCircle size={12} /> No doctor notes referenced
                </span>
              )}
            </div>
          </div>

          <div className="transparency-row">
            <div className="row-header">
              <BookOpen size={15} className="text-amber" />
              <strong>General medical reference knowledge used:</strong>
            </div>
            <div className="status-item">
              {generalKnowledgeUsed ? (
                <span className="badge badge-amber flex-inline">
                  Yes (General educational definitions only)
                </span>
              ) : (
                <span className="badge badge-teal flex-inline">
                  No (Documented records / safety boundary only)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      <style>{`
        .why-answer-container {
          margin-top: 10px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
        }

        .why-answer-toggle-btn {
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(2, 132, 199, 0.1);
          border: 1px solid rgba(6, 182, 212, 0.3);
          border-radius: var(--radius-full);
          padding: 4px 10px;
          color: #38bdf8;
          font-size: 0.75rem;
          font-weight: 600;
          cursor: pointer;
          transition: all var(--transition-fast);
        }
        .why-answer-toggle-btn:hover {
          background: rgba(2, 132, 199, 0.2);
        }

        .why-answer-body {
          margin-top: 8px;
          width: 100%;
          max-width: 480px;
          padding: 12px 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          background: rgba(13, 23, 38, 0.9);
          border: 1px solid var(--border-light);
          font-size: 0.8rem;
        }

        .transparency-row {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .row-header {
          display: flex;
          align-items: center;
          gap: 6px;
          color: var(--text-primary);
        }

        .history-tags-list {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-left: 21px;
        }

        .history-citation-pill {
          font-size: 0.725rem;
          color: #38bdf8;
          background: rgba(2, 132, 199, 0.12);
          padding: 2px 8px;
          border-radius: 4px;
        }

        .status-item {
          margin-left: 21px;
        }

        .flex-inline {
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }

        .badge-slate {
          background: rgba(255, 255, 255, 0.1);
          color: var(--text-muted);
        }

        .muted-text {
          color: var(--text-muted);
          font-size: 0.75rem;
        }
      `}</style>
    </div>
  );
}
