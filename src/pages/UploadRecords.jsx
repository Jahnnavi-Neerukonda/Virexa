import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { executeUploadWorkflowStage1, executeUploadWorkflowStage2 } from '../ai';
import { dataService } from '../services/dataService';
import { validateUploadFile } from '../utils/validators';
import RecordCard from '../components/ui/RecordCard';
import ExtractionReviewModal from '../components/ui/ExtractionReviewModal';
import { 
  UploadCloud, 
  Sparkles, 
  CheckCircle, 
  AlertTriangle,
  Loader2, 
  Database,
  BrainCircuit,
  FolderOpen
} from 'lucide-react';

export default function UploadRecords() {
  const { currentUser, isDemoMode } = useAuth();
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  
  // Pipeline Processing States
  const [stage, setStage] = useState('idle'); // 'idle' | 'uploading' | 'extracting' | 'review' | 'saving'
  const [progress, setProgress] = useState(0);

  // Review Modal & Status State
  const [extractedJSON, setExtractedJSON] = useState(null);
  const [storageResult, setStorageResult] = useState(null);
  const [memorySummary, setMemorySummary] = useState(null);
  const [successBanner, setSuccessBanner] = useState(false);
  const [errorBanner, setErrorBanner] = useState(null);

  // User Record Library State
  const [userRecords, setUserRecords] = useState([]);
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [recordFilter, setRecordFilter] = useState('All'); // 'All' | 'Reports' | 'Prescriptions'

  useEffect(() => {
    async function loadUserRecords() {
      if (currentUser?.uid) {
        setLoadingRecords(true);
        const isDemo = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');
        const res = await dataService.getMedicalRecords(currentUser.uid, isDemo);
        if (res.success && res.data) {
          setUserRecords(res.data);
        }
        setLoadingRecords(false);
      } else {
        setUserRecords([]);
        setLoadingRecords(false);
      }
    }
    loadUserRecords();
  }, [currentUser, isDemoMode]);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processDocumentUpload(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      processDocumentUpload(e.target.files[0]);
    }
  };

  /**
   * WORKFLOW 1 - Stage 1: Validate, Upload to Storage & AI Intake Extraction
   */
  const processDocumentUpload = async (selectedFile) => {
    if (!currentUser?.uid) return;
    setErrorBanner(null);

    const validation = validateUploadFile(selectedFile);
    if (!validation.valid) {
      setErrorBanner(validation.error);
      return;
    }

    setFile(selectedFile);
    setStage('uploading');
    setProgress(20);

    try {
      const { storageMeta, extractedData } = await executeUploadWorkflowStage1(
        selectedFile,
        currentUser.uid,
        (p) => {
          const pct = Math.round(p * 0.5);
          setProgress(pct);
          if (pct >= 45) setStage('extracting');
        }
      );

      setStorageResult(storageMeta);
      setExtractedJSON(extractedData);
      setProgress(100);
      setStage('review');
    } catch (err) {
      console.error('[UploadRecords] Workflow 1 Stage 1 Error:', err);
      setErrorBanner(err?.message || 'Unable to extract document details. No fallback or fake data was created.');
      setFile(null);
      setProgress(0);
      setStage('idle');
    }
  };

  /**
   * WORKFLOW 1 - Stage 2: User Confirms -> Memory Classification -> Firestore Save -> Timeline Update
   */
  const handleConfirmSaveToFirestore = async (finalConfirmedData) => {
    if (!currentUser?.uid) return;
    setErrorBanner(null);
    setStage('saving');

    try {
      const { recordId, memorySummary: memResult } = await executeUploadWorkflowStage2(currentUser.uid, {
        ...finalConfirmedData,
        storageMeta: storageResult
      });

      setMemorySummary(memResult);

      const newRecordPayload = {
        id: recordId || 'rec_' + Date.now(),
        title: finalConfirmedData.documentTitle,
        category: finalConfirmedData.category,
        date: finalConfirmedData.documentDate,
        doctor: finalConfirmedData.physicianName || '',
        facility: finalConfirmedData.facilityName || '',
        fileSize: finalConfirmedData.fileSize,
        fileType: finalConfirmedData.fileType,
        downloadUrl: storageResult?.downloadURL || finalConfirmedData.fileUrl || '#',
        storagePath: storageResult?.storagePath || finalConfirmedData.storagePath || '',
        tags: finalConfirmedData.tags || [finalConfirmedData.category, 'Confirmed'],
        aiSummary: finalConfirmedData.summary,
        plainLanguageSummary: finalConfirmedData.plainLanguageSummary || '',
        extractedVitals: finalConfirmedData.extractedVitals || [],
        terminologyExplanations: finalConfirmedData.terminologyExplanations || [],
        dietaryInstructions: finalConfirmedData.dietaryInstructions || [],
        extractedMedications: finalConfirmedData.extractedMedications || [],
        prescriptionIssues: finalConfirmedData.prescriptionIssues || {},
        unreadableOrUncertain: finalConfirmedData.unreadableOrUncertain || [],
        pageSections: finalConfirmedData.pageSections || [],
        flaggedItems: finalConfirmedData.flaggedAnomalies || []
      };

      setUserRecords(prev => [newRecordPayload, ...prev]);

      setExtractedJSON(null);
      setStorageResult(null);
      setFile(null);
      setStage('idle');
      setSuccessBanner(true);
      setTimeout(() => setSuccessBanner(false), 5500);
    } catch (saveError) {
      console.error('[UploadRecords] Workflow 1 Stage 2 Error:', saveError);
      setErrorBanner(saveError?.message || 'Failed to save confirmed record.');
      setStage('review');
    }
  };

  const handleCancelReview = () => {
    setExtractedJSON(null);
    setStorageResult(null);
    setFile(null);
    setStage('idle');
  };

  const filteredRecords = userRecords.filter(rec => {
    if (recordFilter === 'Prescriptions') {
      return rec.category === 'Prescription' || (rec.extractedMedications && rec.extractedMedications.length > 0);
    }
    if (recordFilter === 'Reports') {
      return rec.category !== 'Prescription';
    }
    return true;
  });

  return (
    <div className="upload-page page-body">
      <div className="page-header-box">
        <h2>Medical Document & Prescription Ingestion</h2>
        <p>Upload Medical Reports or Prescriptions: Storage Upload → AI Extraction → User Confirmation → Firestore & Timeline Update.</p>
      </div>

      <div className="upload-grid">
        {/* Left Column: Dropzone & Pipeline Status */}
        <div className="virexa-card upload-card-box">
          <h3>Upload Report or Prescription</h3>

          {isDemoMode && (
            <div className="error-banner" style={{ background: 'rgba(2, 132, 199, 0.12)', borderColor: 'rgba(56, 189, 248, 0.35)', color: '#7dd3fc' }}>
              <AlertTriangle size={18} className="text-cyan" />
              <span>
                <strong>Demo Mode Active:</strong> You can browse and filter the sample medical records on the right. Live file upload and Gemini extraction require signing in with Google.
              </span>
            </div>
          )}

          {errorBanner && (
            <div className="error-banner">
              <AlertTriangle size={18} className="text-amber" />
              <span>{errorBanner}</span>
            </div>
          )}

          {successBanner && (
            <div className="success-banner">
              <CheckCircle size={18} className="text-emerald" />
              <div>
                <span>Document verified and saved to your records & timeline. </span>
                {memorySummary && !memorySummary.classificationUnavailable && (
                  <span className="memory-badge-text">
                    <BrainCircuit size={13} inline="true" /> Memory Agent classified: {memorySummary.permanentMemories?.length || 0} Permanent, {memorySummary.activeTreatments?.length || 0} Medication items.
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Drag & Drop File Zone */}
          <div 
            className={`dropzone ${dragActive ? 'drag-active' : ''} ${stage !== 'idle' ? 'processing' : ''}`}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
          >
            <input 
              type="file" 
              id="file-input" 
              onChange={handleFileChange}
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt" 
              className="file-input-hidden"
              disabled={stage !== 'idle'}
            />

            {stage !== 'idle' ? (
              <div className="pipeline-running-box">
                <Loader2 size={36} className="animate-spin text-cyan" />
                <div className="pipeline-status-text">
                  <span className="status-title">
                    {stage === 'uploading' && 'Storage Uploading...'}
                    {stage === 'extracting' && 'Extracting Report & Prescription Data...'}
                    {stage === 'review' && 'Awaiting User Confirmation...'}
                    {stage === 'saving' && 'Saving Verified Record to Firestore...'}
                  </span>
                  <span className="status-sub">{file?.name} ({progress}%)</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progress}%` }}></div>
                </div>
              </div>
            ) : (
              <label htmlFor="file-input" className="dropzone-label">
                <div className="upload-icon-circle">
                  <UploadCloud size={32} className="text-cyan" />
                </div>
                <span className="dropzone-title">Drag & drop your medical report or prescription</span>
                <span className="dropzone-subtitle">Supports PDF, PNG, JPG, WEBP, TXT (Max 15MB)</span>
                <span className="btn btn-primary text-xs mt-2">
                  <Sparkles size={14} /> Run Upload Workflow
                </span>
              </label>
            )}
          </div>

          {/* Workflow Steps Indicator */}
          <div className="pipeline-steps-grid">
            <div className={`pipe-step ${stage === 'uploading' ? 'active' : ''}`}>
              <div className="pipe-icon">1</div>
              <span>Storage Upload</span>
            </div>
            <div className={`pipe-step ${stage === 'extracting' ? 'active' : ''}`}>
              <div className="pipe-icon">2</div>
              <span>AI Intake Extraction</span>
            </div>
            <div className={`pipe-step ${stage === 'review' ? 'active' : ''}`}>
              <div className="pipe-icon">3</div>
              <span>User Confirmation</span>
            </div>
            <div className={`pipe-step ${stage === 'saving' ? 'active' : ''}`}>
              <div className="pipe-icon">4</div>
              <span>Memory & Timeline</span>
            </div>
          </div>
        </div>

        {/* Right Column: User Document Library */}
        <div className="right-library-column">
          <div className="virexa-card records-history-card">
            <div className="library-header-row">
              <div className="library-header">
                <Database size={18} className="text-teal" />
                <h3>Saved Medical Records ({filteredRecords.length})</h3>
              </div>
              <div className="filter-pills-mini">
                {['All', 'Reports', 'Prescriptions'].map(tab => (
                  <button
                    key={tab}
                    onClick={() => setRecordFilter(tab)}
                    className={`mini-tab-btn ${recordFilter === tab ? 'active' : ''}`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
            <div className="history-list">
              {loadingRecords ? (
                <div className="widget-empty-state">
                  <Loader2 size={24} className="animate-spin text-cyan" />
                  <span>Loading records...</span>
                </div>
              ) : filteredRecords.length === 0 ? (
                <div className="widget-empty-state">
                  <FolderOpen size={32} className="text-muted" />
                  <span>No matching medical records found. Upload a report or prescription to get started.</span>
                </div>
              ) : (
                filteredRecords.map((record) => (
                  <RecordCard key={record.id} record={record} />
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Review Modal */}
      {stage === 'review' && extractedJSON && (
        <ExtractionReviewModal
          extractedData={extractedJSON}
          fileStorageInfo={storageResult}
          onConfirmSave={handleConfirmSaveToFirestore}
          onCancel={handleCancelReview}
          isSaving={stage === 'saving'}
        />
      )}

      <style>{`
        .upload-page {
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        .upload-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 24px;
        }

        .upload-card-box {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .error-banner {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 16px;
          background: rgba(239, 68, 68, 0.12);
          border: 1px solid rgba(239, 68, 68, 0.35);
          border-radius: var(--radius-sm);
          color: #fca5a5;
          font-size: 0.85rem;
        }

        .success-banner {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 16px;
          background: rgba(16, 185, 129, 0.12);
          border: 1px solid rgba(16, 185, 129, 0.3);
          border-radius: var(--radius-sm);
          color: #34d399;
          font-size: 0.875rem;
        }

        .memory-badge-text {
          display: block;
          font-size: 0.775rem;
          color: #2dd4bf;
          margin-top: 2px;
        }

        .dropzone {
          border: 2px dashed var(--border-light);
          border-radius: var(--radius-md);
          padding: 40px 20px;
          text-align: center;
          background: rgba(255, 255, 255, 0.02);
          transition: all var(--transition-fast);
          cursor: pointer;
        }

        .dropzone:hover, .dropzone.drag-active {
          border-color: #38bdf8;
          background: rgba(2, 132, 199, 0.08);
        }

        .file-input-hidden {
          display: none;
        }

        .dropzone-label {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          cursor: pointer;
        }

        .upload-icon-circle {
          width: 56px;
          height: 56px;
          border-radius: 50%;
          background: rgba(2, 132, 199, 0.15);
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 4px;
        }

        .dropzone-title {
          font-size: 1.05rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .dropzone-subtitle {
          font-size: 0.8rem;
          color: var(--text-muted);
        }

        .pipeline-running-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }

        .pipeline-status-text {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
        }

        .status-title {
          font-size: 0.95rem;
          font-weight: 700;
          color: #38bdf8;
        }

        .status-sub {
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        .progress-track {
          width: 80%;
          height: 6px;
          background: rgba(255, 255, 255, 0.1);
          border-radius: var(--radius-full);
          overflow: hidden;
        }

        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #0284c7, #0d9488);
          transition: width 0.3s ease;
        }

        .pipeline-steps-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
          padding-top: 14px;
          border-top: 1px solid var(--border-light);
        }

        .pipe-step {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 6px;
          font-size: 0.725rem;
          color: var(--text-muted);
        }

        .pipe-step.active {
          color: #38bdf8;
          font-weight: 700;
        }

        .pipe-icon {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid var(--border-light);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
        }

        .pipe-step.active .pipe-icon {
          background: rgba(2, 132, 199, 0.25);
          border-color: #38bdf8;
          color: #38bdf8;
        }

        .right-library-column {
          display: flex;
          flex-direction: column;
        }

        .records-history-card {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .library-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .library-header {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .filter-pills-mini {
          display: flex;
          gap: 6px;
        }

        .mini-tab-btn {
          padding: 4px 10px;
          border-radius: var(--radius-full);
          border: 1px solid var(--border-light);
          background: rgba(255, 255, 255, 0.03);
          color: var(--text-muted);
          font-size: 0.725rem;
          font-weight: 600;
          cursor: pointer;
        }
        .mini-tab-btn.active {
          background: rgba(2, 132, 199, 0.2);
          border-color: #38bdf8;
          color: #38bdf8;
        }

        .history-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
          max-height: 540px;
          overflow-y: auto;
        }

        @media (max-width: 1024px) {
          .upload-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
