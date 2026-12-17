import React, { useState } from 'react';
import { 
  Sparkles, 
  X, 
  AlertTriangle, 
  Database,
  FileCheck,
  Pill,
  BookOpen,
  FileSearch
} from 'lucide-react';

export default function ExtractionReviewModal({ 
  extractedData, 
  fileStorageInfo, 
  onConfirmSave, 
  onCancel, 
  isSaving 
}) {
  const safeData = extractedData || {};

  // Editable local state initialized from Gemini extracted JSON
  const [formData, setFormData] = useState({
    documentTitle: safeData.documentTitle || '',
    category: safeData.category || 'Lab Report',
    documentDate: safeData.documentDate || new Date().toISOString().split('T')[0],
    physicianName: safeData.physicianName || '',
    facilityName: safeData.facilityName || '',
    summary: safeData.summary || '',
    plainLanguageSummary: safeData.plainLanguageSummary || '',
    extractedVitals: safeData.extractedVitals || [],
    terminologyExplanations: safeData.terminologyExplanations || [],
    dietaryInstructions: safeData.dietaryInstructions || [],
    extractedMedications: safeData.extractedMedications || [],
    prescriptionIssues: safeData.prescriptionIssues || {
      unclearHandwriting: [],
      missingDetails: [],
      conflictingDetails: []
    },
    unreadableOrUncertain: safeData.unreadableOrUncertain || [],
    pageSections: safeData.pageSections || [],
    flaggedAnomalies: safeData.flaggedAnomalies || [],
    tags: safeData.tags || ['OCR Extracted']
  });

  if (!extractedData) return null;

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleVitalChange = (index, field, value) => {
    const updated = [...formData.extractedVitals];
    updated[index] = { ...updated[index], [field]: value };
    setFormData(prev => ({ ...prev, extractedVitals: updated }));
  };

  const handleMedChange = (index, field, value) => {
    const updated = [...formData.extractedMedications];
    updated[index] = { ...updated[index], [field]: value };
    setFormData(prev => ({ ...prev, extractedMedications: updated }));
  };

  const handleConfirm = () => {
    onConfirmSave({
      ...formData,
      fileUrl: fileStorageInfo?.downloadURL || '#',
      storagePath: fileStorageInfo?.storagePath || '',
      fileName: fileStorageInfo?.fileName || 'Medical Document',
      fileSize: fileStorageInfo?.fileSize ? `${(fileStorageInfo.fileSize / (1024 * 1024)).toFixed(2)} MB` : '',
      fileType: fileStorageInfo?.fileType || 'Document'
    });
  };

  const hasPrescriptionIssues =
    (formData.prescriptionIssues?.unclearHandwriting?.length || 0) > 0 ||
    (formData.prescriptionIssues?.missingDetails?.length || 0) > 0 ||
    (formData.prescriptionIssues?.conflictingDetails?.length || 0) > 0;

  return (
    <div className="modal-backdrop">
      <div className="modal-container virexa-card virexa-card-glow">
        {/* Modal Header */}
        <div className="modal-header">
          <div className="modal-title-group">
            <div className="ai-icon-circle">
              <Sparkles size={20} className="text-cyan animate-pulse" />
            </div>
            <div>
              <h3>Gemini Medical Data Review</h3>
              <span className="modal-subtitle">Verify extracted details, missing fields, and terminology before saving</span>
            </div>
          </div>
          <button onClick={onCancel} className="close-btn" title="Cancel & Close">
            <X size={18} />
          </button>
        </div>

        {/* Notice Banner */}
        <div className="uncommitted-notice">
          <AlertTriangle size={18} className="text-amber" />
          <span>
            <strong>Confirmation Required:</strong> Review the extracted fields below. Any missing or unclear values are marked rather than guessed and have <em>NOT</em> been saved yet.
          </span>
        </div>

        {/* Unreadable / Uncertain Warning Box */}
        {formData.unreadableOrUncertain && formData.unreadableOrUncertain.length > 0 && (
          <div className="uncertainty-alert-box">
            <strong>Unreadable or Uncertain Information Detected:</strong>
            <ul>
              {formData.unreadableOrUncertain.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Modal Body / Editable Form */}
        <div className="modal-body">
          <div className="form-grid-2">
            <div className="form-group span-2">
              <label>Document Title *</label>
              <input 
                type="text" 
                value={formData.documentTitle} 
                onChange={(e) => handleChange('documentTitle', e.target.value)}
                className="input-field" 
              />
            </div>

            <div className="form-group">
              <label>Category</label>
              <select 
                value={formData.category} 
                onChange={(e) => handleChange('category', e.target.value)}
                className="input-field select-field"
              >
                <option value="Lab Report">Lab Report</option>
                <option value="Prescription">Prescription</option>
                <option value="Imaging">Imaging / Scan</option>
                <option value="Discharge Summary">Discharge Summary</option>
                <option value="Vaccination">Vaccination Record</option>
                <option value="Doctor Note">Doctor Note</option>
              </select>
            </div>

            <div className="form-group">
              <label>Document Date</label>
              <input 
                type="date" 
                value={/^\d{4}-\d{2}-\d{2}$/.test(formData.documentDate) ? formData.documentDate : ''} 
                onChange={(e) => handleChange('documentDate', e.target.value)}
                className="input-field" 
              />
            </div>

            <div className="form-group">
              <label>Attending Physician</label>
              <input 
                type="text" 
                value={formData.physicianName} 
                onChange={(e) => handleChange('physicianName', e.target.value)}
                className="input-field" 
                placeholder="Not documented"
              />
            </div>

            <div className="form-group">
              <label>Facility / Clinic</label>
              <input 
                type="text" 
                value={formData.facilityName} 
                onChange={(e) => handleChange('facilityName', e.target.value)}
                className="input-field" 
                placeholder="Not documented"
              />
            </div>

            <div className="form-group span-2">
              <label>Document Summary (Factual)</label>
              <textarea 
                value={formData.summary} 
                onChange={(e) => handleChange('summary', e.target.value)}
                rows={2} 
                className="input-field textarea-field" 
              />
            </div>

            <div className="form-group span-2">
              <label>Plain-Language Explanation</label>
              <textarea 
                value={formData.plainLanguageSummary} 
                onChange={(e) => handleChange('plainLanguageSummary', e.target.value)}
                rows={2} 
                placeholder="Simple-language explanation of what this document contains"
                className="input-field textarea-field" 
              />
            </div>
          </div>

          {/* Extracted Vitals Table */}
          {formData.extractedVitals && formData.extractedVitals.length > 0 && (
            <div className="vitals-table-section">
              <div className="table-header-title">
                <FileCheck size={16} className="text-teal" />
                <h4>Extracted Vitals & Test Values ({formData.extractedVitals.length})</h4>
              </div>
              <div className="table-wrapper">
                <table className="vitals-table">
                  <thead>
                    <tr>
                      <th>Test Name</th>
                      <th>Value</th>
                      <th>Unit</th>
                      <th>Reference Range</th>
                      <th>Status</th>
                      <th>Source Section</th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.extractedVitals.map((vital, idx) => (
                      <tr key={idx}>
                        <td>
                          <input 
                            type="text" 
                            value={vital.testName || ''} 
                            onChange={(e) => handleVitalChange(idx, 'testName', e.target.value)}
                            className="table-input"
                          />
                        </td>
                        <td>
                          <input 
                            type="text" 
                            value={vital.value || ''} 
                            onChange={(e) => handleVitalChange(idx, 'value', e.target.value)}
                            className="table-input bold-val"
                          />
                        </td>
                        <td>
                          <input 
                            type="text" 
                            value={vital.unit || ''} 
                            onChange={(e) => handleVitalChange(idx, 'unit', e.target.value)}
                            className="table-input"
                          />
                        </td>
                        <td>
                          <input 
                            type="text" 
                            value={vital.referenceRange || ''} 
                            onChange={(e) => handleVitalChange(idx, 'referenceRange', e.target.value)}
                            className="table-input muted-val"
                          />
                        </td>
                        <td>
                          <span className={`badge ${vital.status === 'Normal' ? 'badge-emerald' : 'badge-amber'}`}>
                            {vital.status || 'Not Documented'}
                          </span>
                        </td>
                        <td>
                          <span className="muted-val">{vital.sourceSection || '—'}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Extracted Prescription Medications */}
          {(formData.extractedMedications?.length > 0 || formData.category === 'Prescription') && (
            <div className="vitals-table-section">
              <div className="table-header-title">
                <Pill size={16} className="text-amber" />
                <h4>Extracted Prescription Details ({formData.extractedMedications?.length || 0})</h4>
              </div>
              <div className="rx-safety-note">
                Only explicitly written prescription details are shown below. General medicine purpose is reference information only. Confirm unclear details with a pharmacist or doctor.
              </div>

              {hasPrescriptionIssues && (
                <div className="uncertainty-alert-box">
                  <strong>Prescription Clarifications Needed:</strong>
                  <ul>
                    {(formData.prescriptionIssues.unclearHandwriting || []).map((msg, i) => (
                      <li key={`hw-${i}`}>Unclear Handwriting: {msg}</li>
                    ))}
                    {(formData.prescriptionIssues.missingDetails || []).map((msg, i) => (
                      <li key={`ms-${i}`}>Missing Detail: {msg}</li>
                    ))}
                    {(formData.prescriptionIssues.conflictingDetails || []).map((msg, i) => (
                      <li key={`cf-${i}`}>Conflicting Detail: {msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              {formData.extractedMedications?.length > 0 ? (
                <div className="med-review-list">
                  {formData.extractedMedications.map((med, idx) => (
                    <div key={idx} className="med-review-card">
                      <div className="med-review-grid">
                        <div className="form-group">
                          <label>Medicine Name (Prescription)</label>
                          <input
                            type="text"
                            value={med.medicineName || ''}
                            onChange={(e) => handleMedChange(idx, 'medicineName', e.target.value)}
                            className="input-field"
                          />
                        </div>
                        <div className="form-group">
                          <label>Strength</label>
                          <input
                            type="text"
                            value={med.strength || ''}
                            onChange={(e) => handleMedChange(idx, 'strength', e.target.value)}
                            placeholder="Not documented"
                            className="input-field"
                          />
                        </div>
                        <div className="form-group">
                          <label>Dosage Instructions</label>
                          <input
                            type="text"
                            value={med.dosageInstructions || ''}
                            onChange={(e) => handleMedChange(idx, 'dosageInstructions', e.target.value)}
                            placeholder="Not documented"
                            className="input-field"
                          />
                        </div>
                        <div className="form-group">
                          <label>Frequency</label>
                          <input
                            type="text"
                            value={med.frequency || ''}
                            onChange={(e) => handleMedChange(idx, 'frequency', e.target.value)}
                            placeholder="Not documented"
                            className="input-field"
                          />
                        </div>
                        <div className="form-group">
                          <label>Duration</label>
                          <input
                            type="text"
                            value={med.duration || ''}
                            onChange={(e) => handleMedChange(idx, 'duration', e.target.value)}
                            placeholder="Not documented"
                            className="input-field"
                          />
                        </div>
                        <div className="form-group">
                          <label>Source Section</label>
                          <input
                            type="text"
                            value={med.sourceSection || ''}
                            onChange={(e) => handleMedChange(idx, 'sourceSection', e.target.value)}
                            className="input-field"
                          />
                        </div>
                      </div>
                      {med.generalPurpose && (
                        <div className="general-purpose-box">
                          <span className="badge badge-blue">General Reference Purpose</span>
                          <p>{med.generalPurpose}</p>
                        </div>
                      )}
                      {med.uncertaintyNote && (
                        <div className="med-uncertainty-inline">
                          <AlertTriangle size={13} /> <span>{med.uncertaintyNote}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted-val">No structured medication entries could be clearly read from this prescription. Please verify directly with your pharmacist or doctor.</p>
              )}
            </div>
          )}

          {/* Documented Clinician Dietary Instructions */}
          {formData.dietaryInstructions && formData.dietaryInstructions.length > 0 && (
            <div className="vitals-table-section">
              <div className="table-header-title">
                <BookOpen size={16} className="text-emerald" />
                <h4>Clinician Dietary Instructions ({formData.dietaryInstructions.length})</h4>
              </div>
              <div className="terms-list">
                {formData.dietaryInstructions.map((d, idx) => (
                  <div key={idx} className="term-item-row">
                    <strong>{d.condition || 'Dietary Guidance'}</strong>
                    {d.sourceSection && <span className="term-sec-tag">{d.sourceSection}</span>}
                    <p>{d.instruction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Medical Terminology in Simple Language */}
          {formData.terminologyExplanations && formData.terminologyExplanations.length > 0 && (
            <div className="vitals-table-section">
              <div className="table-header-title">
                <BookOpen size={16} className="text-cyan" />
                <h4>Medical Terminology Explained Simply ({formData.terminologyExplanations.length})</h4>
              </div>
              <div className="terms-list">
                {formData.terminologyExplanations.map((item, idx) => (
                  <div key={idx} className="term-item-row">
                    <strong>{item.term}</strong>
                    {item.sourceSection && <span className="term-sec-tag">{item.sourceSection}</span>}
                    <p>{item.plainExplanation}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Document Page / Section Breakdown */}
          {formData.pageSections && formData.pageSections.length > 0 && (
            <div className="vitals-table-section">
              <div className="table-header-title">
                <FileSearch size={16} className="text-teal" />
                <h4>Document Sections Identified ({formData.pageSections.length})</h4>
              </div>
              <div className="terms-list">
                {formData.pageSections.map((sec, idx) => (
                  <div key={idx} className="term-item-row">
                    <strong>{sec.pageOrSection}</strong>
                    <p>{sec.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div className="modal-footer">
          <button onClick={onCancel} disabled={isSaving} className="btn btn-secondary">
            <span>Discard & Cancel</span>
          </button>

          <button onClick={handleConfirm} disabled={isSaving} className="btn btn-primary btn-confirm-save">
            <Database size={16} />
            <span>{isSaving ? 'Writing to Firestore...' : 'Confirm & Save to Firestore'}</span>
          </button>
        </div>
      </div>

      <style>{`
        .modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(69, 61, 56, 0.45);
          backdrop-filter: blur(4px);
          z-index: 100;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
        }

        .modal-container {
          max-width: 860px;
          width: 100%;
          max-height: 92vh;
          display: flex;
          flex-direction: column;
          padding: 24px;
          gap: 14px;
          overflow: hidden;
          background: var(--white);
        }

        .modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .modal-title-group {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .ai-icon-circle {
          width: 42px;
          height: 42px;
          border-radius: 10px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .modal-subtitle {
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

        .uncommitted-notice {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          background: #FBF1D9;
          border: 1px solid #E2C582;
          border-radius: var(--radius-sm);
          color: #634609;
          font-size: 0.88rem;
        }

        .uncertainty-alert-box {
          padding: 10px 14px;
          background: #FDECEB;
          border: 1px solid #E5A49D;
          border-radius: var(--radius-sm);
          color: #8E2820;
          font-size: 0.86rem;
        }
        .uncertainty-alert-box ul {
          margin: 6px 0 0 18px;
        }

        .modal-body {
          flex: 1;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 18px;
          padding-right: 4px;
        }

        .form-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 14px;
        }

        .span-2 {
          grid-column: span 2;
        }

        .form-group {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .form-group label {
          font-size: 0.84rem;
          color: var(--text-secondary);
          font-weight: 600;
        }

        .input-field {
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: 8px;
          padding: 9px 12px;
          color: var(--text-primary);
          font-size: 0.92rem;
          width: 100%;
          min-height: 40px;
        }
        .input-field:focus {
          border-color: var(--primary);
        }

        .vitals-table-section {
          display: flex;
          flex-direction: column;
          gap: 10px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          padding: 14px;
          border-radius: var(--radius-sm);
        }

        .table-header-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.92rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .rx-safety-note {
          font-size: 0.84rem;
          color: #634609;
          background: #FBF1D9;
          border: 1px solid #E2C582;
          padding: 8px 10px;
          border-radius: 6px;
        }

        .med-review-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .med-review-card {
          padding: 12px;
          border: 1px solid var(--border-light);
          border-radius: 8px;
          background: var(--white);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .med-review-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 10px;
        }

        .general-purpose-box {
          padding: 8px 10px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          border-radius: 6px;
          font-size: 0.85rem;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .med-uncertainty-inline {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.84rem;
          color: #634609;
        }

        .terms-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .term-item-row {
          padding: 8px 10px;
          background: var(--white);
          border: 1px solid var(--border-light);
          border-radius: 6px;
          font-size: 0.86rem;
        }
        .term-item-row p {
          margin-top: 3px;
          color: var(--text-secondary);
        }
        .term-sec-tag {
          margin-left: 8px;
          font-size: 0.78rem;
          color: var(--primary-hover);
        }

        .table-wrapper {
          overflow-x: auto;
        }

        .vitals-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.86rem;
        }

        .vitals-table th {
          text-align: left;
          padding: 8px 10px;
          color: var(--text-secondary);
          border-bottom: 1px solid var(--border-light);
        }

        .vitals-table td {
          padding: 6px 8px;
          border-bottom: 1px solid var(--border-light);
        }

        .table-input {
          width: 100%;
          background: var(--white);
          border: 1px solid var(--border-light);
          color: var(--text-primary);
          padding: 5px 7px;
          border-radius: 4px;
          font-size: 0.85rem;
        }

        .bold-val {
          font-weight: 700;
          color: var(--primary-hover);
        }

        .muted-val {
          color: var(--text-secondary);
          font-size: 0.85rem;
        }

        .modal-footer {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 12px;
          padding-top: 14px;
          border-top: 1px solid var(--border-light);
        }

        .btn-confirm-save {
          padding: 10px 20px;
        }

        @media (max-width: 768px) {
          .med-review-grid, .form-grid-2 {
            grid-template-columns: 1fr;
          }
          .span-2 {
            grid-column: span 1;
          }
        }
      `}</style>
    </div>
  );
}
