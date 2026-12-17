import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { dataService } from '../services/dataService';
import { consultationService } from '../services/db/consultationService';
import { timelineService } from '../services/db/timelineService';
import { extractConsultationForReview } from '../ai';
import {
  SUPPORTED_SPEECH_LANGUAGES,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  startSpeechRecognition,
  speakText,
  stopSpeaking
} from '../utils/speech';
import {
  Mic,
  MicOff,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Calendar,
  Stethoscope,
  Loader2,
  Volume2,
  Square
} from 'lucide-react';

export default function Consultations() {
  const { currentUser, isDemoMode } = useAuth();
  const isDemoSession = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');

  const [consentChecked, setConsentChecked] = useState(false);
  const [languageCode, setLanguageCode] = useState('en-US');
  const [transcript, setTranscript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef(null);

  const [extracting, setExtracting] = useState(false);
  const [draft, setDraft] = useState(null);
  const [addFollowUpReminder, setAddFollowUpReminder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveBanner, setSaveBanner] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  const [consultations, setConsultations] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [speakingId, setSpeakingId] = useState(null);

  const speechInputSupported = isSpeechRecognitionSupported();
  const speechOutputSupported = isSpeechSynthesisSupported();

  useEffect(() => {
    async function load() {
      if (!currentUser?.uid) {
        setConsultations([]);
        setLoadingList(false);
        return;
      }
      setLoadingList(true);
      const res = await dataService.getConsultations(currentUser.uid, isDemoSession);
      if (res.success && res.data) {
        setConsultations(res.data);
      }
      setLoadingList(false);
    }
    load();

    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore cleanup stop
      }
      stopSpeaking();
    };
  }, [currentUser, isDemoSession]);

  const handleToggleRecording = () => {
    setVoiceError('');
    if (!consentChecked) {
      setVoiceError('Please confirm consent from everyone in the consultation before starting voice recording.');
      return;
    }

    if (isRecording) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      setIsRecording(false);
      return;
    }

    const priorText = transcript.trim();
    const rec = startSpeechRecognition({
      lang: languageCode,
      continuous: true,
      onTranscript: (liveText) => {
        setTranscript(priorText ? `${priorText} ${liveText}` : liveText);
      },
      onError: (msg) => {
        setVoiceError(msg);
        setIsRecording(false);
      },
      onEnd: () => {
        setIsRecording(false);
      }
    });

    if (rec) {
      recognitionRef.current = rec;
      setIsRecording(true);
    }
  };

  const handleExtractConsultation = async () => {
    setErrorBanner('');
    setSaveBanner('');
    setExtracting(true);
    try {
      const result = await extractConsultationForReview({
        transcript,
        languageCode,
        consentConfirmed: consentChecked
      });
      setDraft(result);
      setAddFollowUpReminder(Boolean(result.followUpDate));
    } catch (err) {
      setErrorBanner(err?.message || 'Could not process consultation notes.');
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirmSave = async (e) => {
    e.preventDefault();
    if (!draft || !currentUser?.uid) return;
    if (isDemoSession) {
      setErrorBanner('Demo Mode is read-only. Sign in with Google to save consultation records to Firestore.');
      return;
    }

    setSaving(true);
    setErrorBanner('');
    try {
      const payload = {
        userId: currentUser.uid,
        doctorName: draft.doctorName || 'Doctor Consultation',
        specialty: draft.specialty || '',
        facility: draft.facility || '',
        consultationDate: draft.consultationDate || new Date().toISOString().split('T')[0],
        reasonForVisit: draft.reasonForVisit || 'Doctor Visit',
        diagnosis: draft.diagnoses || [],
        clinicalNotes: draft.translatedSummary || draft.instructions.join(' '),
        originalTranscript: draft.originalTranscript,
        languageCode: draft.languageCode,
        instructions: draft.instructions || [],
        prescriptions: draft.extractedMedicines || [],
        followUpDate: draft.followUpDate || null,
        status: 'completed'
      };

      const saved = await consultationService.createConsultation(payload);
      if (!saved.success) {
        throw new Error(saved.error || 'Failed to save consultation.');
      }

      await timelineService.addTimelineEvent({
        userId: currentUser.uid,
        title: `Consultation: ${payload.doctorName}`,
        category: 'Consultation',
        eventDate: payload.consultationDate,
        doctor: payload.doctorName,
        facility: payload.facility,
        summary: payload.clinicalNotes || payload.reasonForVisit,
        details: `Confirmed by patient (${draft.extractedMedicines?.length || 0} meds mentioned).`,
        attachedRecordId: saved.id
      });

      if (addFollowUpReminder && draft.followUpDate) {
        await dataService.createReminder(
          {
            userId: currentUser.uid,
            title: `Follow-up: ${payload.doctorName}`,
            type: 'Appointment',
            dueDate: draft.followUpDate,
            dueTime: '',
            repeat: 'None',
            status: 'pending',
            notes: `Confirmed from consultation (${payload.consultationDate}).`
          },
          false
        );
      }

      setConsultations(prev => [{ id: saved.id, ...payload }, ...prev]);
      setDraft(null);
      setTranscript('');
      setSaveBanner('Consultation confirmed and saved to your medical history.');
    } catch (err) {
      setErrorBanner(err?.message || 'Unable to save consultation.');
    } finally {
      setSaving(false);
    }
  };

  const handleSpeakConsultation = (item) => {
    const id = item.id || item.date || item.consultationDate;
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    speakText(
      `Consultation with ${item.doctorName || 'Doctor'} on ${item.consultationDate || item.date}. ${item.clinicalNotes || item.diagnosis || ''}`,
      { onEnd: () => setSpeakingId(null) }
    );
  };

  return (
    <div className="page-body consultations-page">
      <div className="page-header-box">
        <h2>Consultation Notes</h2>
        <p>Keep important doctor instructions organized. Record with consent or type visit notes, review every extracted detail, and confirm before saving.</p>
      </div>

      <div className="upload-grid">
        {/* Left: Consent-Gated Voice / Typed Capture + Review */}
        <div className="virexa-card consult-panel-card">
          <div className="consult-section-header">
            <div className="consult-icon-badge consult-badge-peach">
              <Stethoscope size={20} className="text-coral" aria-hidden="true" />
            </div>
            <h3>1. Capture Visit Notes (Voice or Typed)</h3>
          </div>

          <label className="consult-consent-box">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="consult-checkbox"
            />
            <span>
              <strong>Consent Required:</strong> Everyone in this consultation agrees to recording or writing down these notes. (Use synthetic or de-identified text for free-tier testing.)
            </span>
          </label>

          <div className="consult-voice-controls">
            <label htmlFor="consult-lang" className="consult-field-label">
              Spoken / Note Language:
            </label>
            <select
              id="consult-lang"
              value={languageCode}
              onChange={(e) => setLanguageCode(e.target.value)}
              className="consult-input"
            >
              {SUPPORTED_SPEECH_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>

            {speechInputSupported ? (
              <button
                type="button"
                onClick={handleToggleRecording}
                disabled={!consentChecked}
                className={`btn ${isRecording ? 'btn-danger' : 'btn-secondary'}`}
              >
                {isRecording ? <MicOff size={17} /> : <Mic size={17} />}
                <span>{isRecording ? 'Stop Recording' : 'Start Voice Recording'}</span>
              </button>
            ) : (
              <span className="consult-muted-note">
                Browser speech input unavailable — please type your consultation notes below.
              </span>
            )}
          </div>

          {isRecording && (
            <div className="consult-recording-indicator" role="status">
              <span className="consult-rec-dot" aria-hidden="true" />
              <span>Listening for doctor visit notes...</span>
            </div>
          )}

          {voiceError && (
            <div className="error-banner" role="alert">
              <AlertTriangle size={16} className="text-danger" />
              <span>{voiceError}</span>
            </div>
          )}

          <div>
            <label htmlFor="consult-transcript" className="consult-block-label">
              Original Consultation Transcript / Visit Notes (preserved verbatim):
            </label>
            <textarea
              id="consult-transcript"
              rows={5}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Example: Dr. Patel advised taking Cetirizine 10mg once at night for 14 days and returning for follow-up on 2027-01-15..."
              className="consult-textarea"
            />
          </div>

          {errorBanner && (
            <div className="error-banner" role="alert">
              <AlertTriangle size={16} className="text-danger" />
              <span>{errorBanner}</span>
            </div>
          )}

          {saveBanner && (
            <div className="success-banner" role="status">
              <CheckCircle2 size={16} className="text-sage" />
              <span>{saveBanner}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleExtractConsultation}
            disabled={!consentChecked || !transcript.trim() || extracting}
            className="btn btn-primary"
            style={{ alignSelf: 'flex-start' }}
          >
            {extracting ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
            <span>{extracting ? 'Organizing Details...' : 'Review Consultation Details'}</span>
          </button>

          {/* Editable Confirmation Panel before saving */}
          {draft && (
            <form onSubmit={handleConfirmSave} className="consult-draft-form">
              <div className="consult-draft-title">
                <ShieldCheck size={18} className="text-sage" aria-hidden="true" />
                <strong>2. Verify & Confirm Before Saving</strong>
              </div>

              {draft.uncertaintyNotes?.length > 0 && (
                <div className="consult-uncertainty-box">
                  {draft.uncertaintyNotes.join(' ')}
                </div>
              )}

              <div className="consult-two-col">
                <input
                  type="text"
                  aria-label="Doctor Name"
                  placeholder="Doctor Name"
                  value={draft.doctorName}
                  onChange={(e) => setDraft({ ...draft, doctorName: e.target.value })}
                  className="consult-input"
                />
                <input
                  type="date"
                  aria-label="Consultation Date"
                  value={draft.consultationDate}
                  onChange={(e) => setDraft({ ...draft, consultationDate: e.target.value })}
                  className="consult-input"
                />
              </div>

              <textarea
                rows={3}
                aria-label="Plain English Summary"
                placeholder="Plain-language consultation summary"
                value={draft.translatedSummary}
                onChange={(e) => setDraft({ ...draft, translatedSummary: e.target.value })}
                className="consult-textarea"
              />

              <div className="consult-followup-row">
                <label htmlFor="consult-followup-date" className="consult-field-label">
                  Follow-up Date (optional):
                </label>
                <input
                  id="consult-followup-date"
                  type="date"
                  value={draft.followUpDate}
                  onChange={(e) => setDraft({ ...draft, followUpDate: e.target.value })}
                  className="consult-input"
                />
                {draft.followUpDate && (
                  <label className="consult-reminder-check">
                    <input
                      type="checkbox"
                      checked={addFollowUpReminder}
                      onChange={(e) => setAddFollowUpReminder(e.target.checked)}
                    />
                    <span>Create follow-up reminder</span>
                  </label>
                )}
              </div>

              {draft.extractedMedicines?.length > 0 && (
                <div className="consult-meds-preview">
                  <strong>Medicines Mentioned (verify carefully):</strong>
                  <ul>
                    {draft.extractedMedicines.map((m, idx) => (
                      <li key={idx}>
                        {m.medicineName} — {m.strength}, {m.dosage}, {m.frequency} ({m.duration})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="consult-form-actions">
                <button type="submit" disabled={saving} className="btn btn-primary">
                  {saving ? 'Saving...' : 'Confirm & Save Consultation'}
                </button>
                <button type="button" onClick={() => setDraft(null)} className="btn btn-secondary">
                  Discard Draft
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Right: Saved Consultations */}
        <div className="virexa-card consult-panel-card">
          <div className="consult-section-header">
            <div className="consult-icon-badge consult-badge-mint">
              <FileText size={19} className="text-sage" aria-hidden="true" />
            </div>
            <h3>Saved Consultations ({consultations.length})</h3>
          </div>

          {loadingList ? (
            <div className="widget-empty-state">
              <Loader2 size={24} className="animate-spin text-coral" />
              <span>Loading consultations...</span>
            </div>
          ) : consultations.length === 0 ? (
            <div className="widget-empty-state">
              <span>No consultation notes saved yet. Capture or type notes on the left to begin.</span>
            </div>
          ) : (
            <div className="consult-saved-list">
              {consultations.map((c, idx) => {
                const cid = c.id || idx;
                return (
                  <div key={cid} className="consult-saved-card">
                    <div className="consult-saved-top">
                      <strong>{c.doctorName || 'Doctor Visit'}</strong>
                      <div className="consult-saved-meta">
                        <span className="consult-date-chip">
                          <Calendar size={13} aria-hidden="true" /> {c.consultationDate || c.date || 'Date unspecified'}
                        </span>
                        {speechOutputSupported && (
                          <button
                            type="button"
                            onClick={() => handleSpeakConsultation(c)}
                            className="listen-btn"
                            aria-label={speakingId === cid ? 'Stop reading consultation summary' : 'Listen to consultation summary'}
                          >
                            {speakingId === cid ? <Square size={12} /> : <Volume2 size={14} />}
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="consult-saved-notes">
                      {c.clinicalNotes || c.diagnosis || c.reasonForVisit}
                    </p>
                    {c.originalTranscript && (
                      <details className="consult-transcript-details">
                        <summary>Original Transcript ({c.languageCode || 'recorded'})</summary>
                        <p>{c.originalTranscript}</p>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <style>{`
        .consultations-page {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .consult-panel-card {
          padding: 24px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .consult-section-header {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .consult-section-header h3 {
          font-size: 1.05rem;
          color: var(--text-primary);
        }

        .consult-icon-badge {
          width: 40px;
          height: 40px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .consult-badge-peach {
          background: var(--peach-pale);
        }

        .consult-badge-mint {
          background: var(--mint);
        }

        .consult-consent-box {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          padding: 14px;
          border-radius: var(--radius-md);
          background: var(--mint);
          border: 1px solid #C0D9CB;
          cursor: pointer;
          font-size: 0.9rem;
          color: #2B422F;
          line-height: 1.5;
        }

        .consult-checkbox {
          width: 20px;
          height: 20px;
          margin-top: 2px;
          accent-color: var(--primary);
          flex-shrink: 0;
        }

        .consult-voice-controls {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
          align-items: center;
        }

        .consult-field-label {
          font-size: 0.88rem;
          font-weight: 600;
          color: var(--text-secondary);
        }

        .consult-block-label {
          display: block;
          font-size: 0.88rem;
          font-weight: 600;
          margin-bottom: 6px;
          color: var(--text-secondary);
        }

        .consult-muted-note {
          font-size: 0.85rem;
          color: var(--text-secondary);
        }

        .consult-recording-indicator {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 14px;
          border-radius: var(--radius-md);
          background: #FDECEA;
          border: 1px solid #F3BBB5;
          color: #94342B;
          font-size: 0.88rem;
          font-weight: 600;
          align-self: flex-start;
        }

        .consult-rec-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #C95D52;
        }

        .consult-input,
        .consult-textarea {
          background: var(--cream);
          border: 1.5px solid var(--border-light);
          border-radius: var(--radius-md);
          color: var(--text-primary);
          padding: 10px 14px;
          font-family: inherit;
          font-size: 0.94rem;
          min-height: 44px;
        }

        .consult-textarea {
          width: 100%;
          resize: vertical;
          line-height: 1.5;
        }

        .consult-input:focus,
        .consult-textarea:focus {
          outline: none;
          border-color: var(--primary);
          background: var(--white);
          box-shadow: 0 0 0 3px rgba(201, 93, 82, 0.14);
        }

        .consult-draft-form {
          margin-top: 6px;
          padding: 18px;
          border-radius: var(--radius-md);
          background: var(--cream);
          border: 1.5px solid var(--peach);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .consult-draft-title {
          display: flex;
          align-items: center;
          gap: 8px;
          color: var(--text-primary);
          font-size: 0.96rem;
        }

        .consult-uncertainty-box {
          padding: 10px 12px;
          border-radius: var(--radius-sm);
          background: var(--warm-yellow);
          border: 1px solid #DFC484;
          color: #5C4209;
          font-size: 0.85rem;
          line-height: 1.45;
        }

        .consult-two-col {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .consult-followup-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .consult-reminder-check {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-size: 0.88rem;
          color: var(--text-primary);
          cursor: pointer;
        }

        .consult-meds-preview {
          font-size: 0.88rem;
          color: var(--text-primary);
          background: var(--white);
          padding: 12px 14px;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border-light);
        }

        .consult-meds-preview ul {
          margin: 6px 0 0 18px;
          color: var(--text-secondary);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .consult-form-actions {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }

        .consult-saved-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .consult-saved-card {
          padding: 16px;
          border-radius: var(--radius-md);
          background: var(--cream);
          border: 1px solid var(--border-light);
        }

        .consult-saved-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .consult-saved-top strong {
          color: var(--text-primary);
          font-size: 0.96rem;
        }

        .consult-saved-meta {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .consult-date-chip {
          font-size: 0.8rem;
          color: var(--text-secondary);
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }

        .consult-saved-notes {
          font-size: 0.9rem;
          margin-top: 8px;
          color: var(--text-secondary);
          line-height: 1.5;
        }

        .consult-transcript-details {
          margin-top: 10px;
          font-size: 0.84rem;
          color: var(--text-secondary);
        }

        .consult-transcript-details summary {
          cursor: pointer;
          font-weight: 600;
          color: var(--primary-hover);
        }

        .consult-transcript-details p {
          margin-top: 6px;
          background: var(--white);
          padding: 10px 12px;
          border-radius: var(--radius-sm);
          border: 1px solid var(--border-light);
        }

        @media (max-width: 640px) {
          .consult-two-col {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
