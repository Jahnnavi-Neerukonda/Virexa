import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  Download,
  Sparkles,
  Calendar,
  User,
  Building,
  Tag,
  Eye,
  ChevronDown,
  ChevronUp,
  Pill,
  BookOpen,
  AlertTriangle,
  MessageSquare,
  FileSearch,
  Trash2,
  Loader2
} from 'lucide-react';
import { classifyRecordStorageSource, openOwnedMedicalDocument } from '../../services/storageService';

export default function RecordCard({ record, onDeleteRecord }) {
  const [expanded, setExpanded] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileNotice, setFileNotice] = useState('');
  const navigate = useNavigate();

  const storageSource = classifyRecordStorageSource(record);
  const hasStoredDocument = storageSource === 'b2' || storageSource === 'legacy_firebase';

  const handleOpenDocument = async (download = false) => {
    setFileNotice('');
    setFileBusy(true);
    try {
      await openOwnedMedicalDocument(record, { download });
    } catch (err) {
      setFileNotice(err?.message || 'Unable to open document.');
    } finally {
      setFileBusy(false);
    }
  };

  const vitals = record.extractedVitals || [];
  const medications = record.extractedMedications || [];
  const terms = record.terminologyExplanations || [];
  const dietaryInstructions = record.dietaryInstructions || [];
  const sections = record.pageSections || [];
  const uncertainties = record.unreadableOrUncertain || [];
  const rxIssues = record.prescriptionIssues || {};
  const hasRxIssues =
    (rxIssues.unclearHandwriting?.length || 0) > 0 ||
    (rxIssues.missingDetails?.length || 0) > 0 ||
    (rxIssues.conflictingDetails?.length || 0) > 0;

  return (
    <div className="record-card virexa-card">
      <div className="record-top">
        <div className="record-icon-box">
          {record.category === 'Prescription' ? (
            <Pill size={22} className="text-amber" />
          ) : (
            <FileText size={22} className="text-teal" />
          )}
        </div>

        <div className="record-title-box">
          <div className="record-header-row">
            <h3 className="record-title">{record.title}</h3>
            <span className={`badge ${record.category === 'Prescription' ? 'badge-amber' : 'badge-teal'}`}>
              {record.category}
            </span>
          </div>

          <div className="record-meta-row">
            <span className="meta-item">
              <Calendar size={13} />
              {record.date || 'Date not documented'}
            </span>
            {record.doctor && (
              <span className="meta-item">
                <User size={13} />
                {record.doctor}
              </span>
            )}
            {record.facility && (
              <span className="meta-item">
                <Building size={13} />
                {record.facility}
              </span>
            )}
          </div>
        </div>

        <div className="record-actions">
          <button
            onClick={() => navigate('/ask-healthpilot', { state: { selectedRecordId: record.id, selectedRecordTitle: record.title } })}
            className="btn btn-secondary btn-icon"
            title="Ask HealthPilot about this document"
          >
            <MessageSquare size={16} />
          </button>
          <button 
            onClick={() => setExpanded(!expanded)} 
            className="btn btn-secondary btn-icon"
            title="Expand Details & Extracted Findings"
          >
            {expanded ? <ChevronUp size={16} /> : <Eye size={16} />}
          </button>
          {hasStoredDocument && (
            <button
              onClick={() => handleOpenDocument(true)}
              disabled={fileBusy}
              className="btn btn-primary btn-icon"
              aria-label={storageSource === 'b2' ? `Download private document ${record.title}` : `Check legacy document ${record.title}`}
              title={storageSource === 'b2' ? 'Download Private B2 Document' : 'Legacy Firebase Storage Document'}
            >
              {fileBusy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            </button>
          )}
          {onDeleteRecord && storageSource !== 'demo' && (
            <button
              onClick={() => onDeleteRecord(record)}
              className="btn btn-secondary btn-icon"
              aria-label={`Delete record ${record.title}`}
              title="Delete Record & Private File"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {fileNotice && (
        <div className="rx-dated-warning" style={{ marginTop: 8 }}>
          {fileNotice}
        </div>
      )}

      {/* Tags Row */}
      <div className="record-tags-row">
        {record.tags && record.tags.map((tag, idx) => (
          <span key={idx} className="tag-chip">
            <Tag size={10} />
            {tag}
          </span>
        ))}
        <span className="file-size-info">
          {vitals.length > 0 ? `${vitals.length} lab items • ` : ''}
          {medications.length > 0 ? `${medications.length} meds • ` : ''}
          {record.fileSize || ''} {record.fileType ? `• ${record.fileType}` : ''}
        </span>
      </div>

      {/* Expanded Grounded Extraction Details */}
      {expanded && (
        <div className="record-expanded-section">
          <div className="ai-summary-banner">
            <div className="ai-summary-header">
              <Sparkles size={16} className="text-cyan" />
              <span>Document Summary</span>
            </div>
            <p className="ai-summary-text">{record.plainLanguageSummary || record.aiSummary}</p>
            {record.plainLanguageSummary && record.aiSummary && record.plainLanguageSummary !== record.aiSummary && (
              <p className="clinical-sub-text">Clinical note: {record.aiSummary}</p>
            )}
          </div>

          {/* Extracted Test Values Table */}
          {vitals.length > 0 && (
            <div className="extracted-sub-block">
              <div className="sub-block-title">
                <FileText size={14} className="text-teal" />
                <span>Extracted Test Values & Reference Ranges</span>
              </div>
              <div className="mini-table-wrap">
                <table className="mini-vitals-table">
                  <thead>
                    <tr>
                      <th>Test</th>
                      <th>Value</th>
                      <th>Unit</th>
                      <th>Reference Range</th>
                      <th>Status</th>
                      <th>Section</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vitals.map((v, idx) => (
                      <tr key={idx}>
                        <td>{v.testName || v.name}</td>
                        <td className="val-strong">{v.value || 'Not documented'}</td>
                        <td>{v.unit || '—'}</td>
                        <td>{v.referenceRange || 'Not documented'}</td>
                        <td>
                          <span className={`badge ${v.status === 'Normal' || v.status === 'Optimal' ? 'badge-emerald' : 'badge-amber'}`}>
                            {v.status || 'Not Documented'}
                          </span>
                        </td>
                        <td>{v.sourceSection || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Extracted Prescription Medications */}
          {medications.length > 0 && (
            <div className="extracted-sub-block">
              <div className="sub-block-title">
                <Pill size={14} className="text-amber" />
                <span>Prescription Details (Extracted vs. General Purpose)</span>
              </div>
              <div className="rx-dated-warning">
                Prescription date: {record.date || 'Not documented'}. An older prescription is not proof of current active therapy; confirm unclear details with a pharmacist or doctor.
              </div>
              <div className="med-cards-stack">
                {medications.map((m, idx) => (
                  <div key={idx} className="med-detail-box">
                    <div className="med-detail-top">
                      <strong>{m.medicineName}</strong>
                      {m.strength && <span className="badge badge-amber">{m.strength}</span>}
                      {m.sourceSection && <span className="sec-pill">{m.sourceSection}</span>}
                    </div>
                    <div className="med-detail-meta">
                      <span><strong>From Prescription:</strong> Dosage: {m.dosageInstructions || 'Not documented'} • Frequency: {m.frequency || 'Not documented'} • Duration: {m.duration || 'Not documented'}</span>
                    </div>
                    {m.generalPurpose && (
                      <div className="med-general-ref">
                        <span className="badge badge-blue">General Reference</span>
                        <span>{m.generalPurpose}</span>
                      </div>
                    )}
                    {m.uncertaintyNote && (
                      <div className="med-warn-line">
                        <AlertTriangle size={12} /> {m.uncertaintyNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Prescription Warnings */}
          {hasRxIssues && (
            <div className="flagged-box">
              <span className="flagged-title">Unclear, Missing, or Conflicting Prescription Details:</span>
              <ul>
                {(rxIssues.unclearHandwriting || []).map((item, idx) => <li key={`hw-${idx}`}>Unclear Handwriting: {item}</li>)}
                {(rxIssues.missingDetails || []).map((item, idx) => <li key={`ms-${idx}`}>Missing: {item}</li>)}
                {(rxIssues.conflictingDetails || []).map((item, idx) => <li key={`cf-${idx}`}>Conflict: {item}</li>)}
              </ul>
            </div>
          )}

          {/* Clinician Dietary Instructions */}
          {dietaryInstructions.length > 0 && (
            <div className="extracted-sub-block">
              <div className="sub-block-title">
                <BookOpen size={14} className="text-emerald" />
                <span>Documented Dietary Instructions</span>
              </div>
              <div className="terms-stack">
                {dietaryInstructions.map((d, idx) => (
                  <div key={idx} className="term-line">
                    <strong>{d.condition || 'Clinician Note'}:</strong> {d.instruction} {d.sourceSection ? <span className="sec-pill">[{d.sourceSection}]</span> : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Terminology Explanations */}
          {terms.length > 0 && (
            <div className="extracted-sub-block">
              <div className="sub-block-title">
                <BookOpen size={14} className="text-cyan" />
                <span>Medical Terms in Simple Language</span>
              </div>
              <div className="terms-stack">
                {terms.map((t, idx) => (
                  <div key={idx} className="term-line">
                    <strong>{t.term}:</strong> {t.plainExplanation} {t.sourceSection ? <span className="sec-pill">[{t.sourceSection}]</span> : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unreadable / Uncertain */}
          {uncertainties.length > 0 && (
            <div className="flagged-box">
              <span className="flagged-title">Unreadable or Uncertain Information:</span>
              <ul>
                {uncertainties.map((u, idx) => <li key={idx}>{u}</li>)}
              </ul>
            </div>
          )}

          {/* Page / Section References */}
          {sections.length > 0 && (
            <div className="extracted-sub-block">
              <div className="sub-block-title">
                <FileSearch size={14} className="text-teal" />
                <span>Source Pages & Sections</span>
              </div>
              <div className="terms-stack">
                {sections.map((s, idx) => (
                  <div key={idx} className="term-line">
                    <strong>{s.pageOrSection}:</strong> {s.summary}
                  </div>
                ))}
              </div>
            </div>
          )}

          {record.flaggedItems && record.flaggedItems.length > 0 && (
            <div className="flagged-box">
              <span className="flagged-title">Flagged Items for Doctor Follow-up:</span>
              <ul>
                {record.flaggedItems.map((flag, idx) => (
                  <li key={idx}>{flag}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <style>{`
        .record-card {
          display: flex;
          flex-direction: column;
          gap: 14px;
          padding: 20px;
        }

        .record-top {
          display: flex;
          align-items: flex-start;
          gap: 14px;
        }

        .record-icon-box {
          width: 44px;
          height: 44px;
          border-radius: 12px;
          background: var(--mint);
          border: 1px solid #B7D3C2;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .record-title-box {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .record-header-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .record-title {
          font-size: 1.05rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .record-meta-row {
          display: flex;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
          font-size: 0.84rem;
          color: var(--text-secondary);
        }

        .meta-item {
          display: flex;
          align-items: center;
          gap: 5px;
        }

        .record-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .btn-icon {
          min-width: 42px;
          min-height: 42px;
          padding: 8px 12px;
          border-radius: var(--radius-sm);
        }

        .record-tags-row {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          padding-top: 10px;
          border-top: 1px solid var(--border-light);
        }

        .tag-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: 6px;
          font-size: 0.78rem;
          color: var(--text-secondary);
        }

        .file-size-info {
          margin-left: auto;
          font-size: 0.78rem;
          color: var(--text-secondary);
        }

        .record-expanded-section {
          display: flex;
          flex-direction: column;
          gap: 12px;
          margin-top: 6px;
          padding-top: 12px;
          border-top: 1px dashed var(--border-light);
        }

        .ai-summary-banner {
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          padding: 12px 16px;
        }

        .ai-summary-header {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.88rem;
          font-weight: 700;
          color: var(--primary-hover);
          margin-bottom: 6px;
        }

        .ai-summary-text {
          font-size: 0.92rem;
          color: var(--text-primary);
          line-height: 1.55;
        }

        .clinical-sub-text {
          font-size: 0.84rem;
          color: var(--text-secondary);
          margin-top: 6px;
        }

        .extracted-sub-block {
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .sub-block-title {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.88rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .mini-table-wrap {
          overflow-x: auto;
        }

        .mini-vitals-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.84rem;
        }
        .mini-vitals-table th {
          text-align: left;
          padding: 7px 6px;
          color: var(--text-secondary);
          border-bottom: 1px solid var(--border-light);
        }
        .mini-vitals-table td {
          padding: 7px 6px;
          border-bottom: 1px solid var(--border-light);
        }
        .val-strong {
          font-weight: 700;
          color: var(--primary-hover);
        }

        .rx-dated-warning {
          font-size: 0.84rem;
          color: #634609;
          background: #FBF1D9;
          border: 1px solid #E2C582;
          padding: 8px 10px;
          border-radius: 6px;
        }

        .med-cards-stack {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .med-detail-box {
          padding: 10px 12px;
          background: var(--white);
          border: 1px solid var(--border-light);
          border-radius: 8px;
          display: flex;
          flex-direction: column;
          gap: 5px;
          font-size: 0.85rem;
        }
        .med-detail-top {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .med-detail-meta {
          color: var(--text-secondary);
        }
        .med-general-ref {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          color: var(--text-primary);
          font-size: 0.83rem;
        }
        .med-warn-line {
          display: flex;
          align-items: center;
          gap: 5px;
          color: #634609;
          font-size: 0.82rem;
        }
        .sec-pill {
          font-size: 0.78rem;
          color: var(--primary-hover);
        }

        .terms-stack {
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 0.85rem;
          color: var(--text-secondary);
        }
        .term-line strong {
          color: var(--text-primary);
        }

        .flagged-box {
          background: #FBF1D9;
          border: 1px solid #E2C582;
          border-radius: var(--radius-sm);
          padding: 10px 14px;
          font-size: 0.85rem;
          color: #634609;
        }
        .flagged-box ul {
          margin: 4px 0 0 18px;
        }

        .flagged-title {
          font-weight: 700;
          display: block;
          margin-bottom: 2px;
        }
      `}</style>
    </div>
  );
}
