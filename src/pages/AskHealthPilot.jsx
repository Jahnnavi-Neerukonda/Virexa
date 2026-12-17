import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { executeAskVirexaWorkflow, buildPatientContext } from '../ai';
import { dataService } from '../services/dataService';
import ChatBubble from '../components/ui/ChatBubble';
import AIProcessingLoader from '../components/ui/AIProcessingLoader';
import ReportComparisonCard from '../components/ui/ReportComparisonCard';
import { 
  Sparkles, 
  Send, 
  ShieldAlert, 
  Database, 
  UserCheck, 
  AlertCircle,
  Compass,
  UploadCloud,
  FolderPlus,
  FileText,
  Bell,
  CheckCircle2,
  Mic,
  MicOff
} from 'lucide-react';
import {
  SUPPORTED_SPEECH_LANGUAGES,
  isSpeechRecognitionSupported,
  startSpeechRecognition
} from '../utils/speech';

export default function AskHealthPilot() {
  const { currentUser, userProfile, isDemoMode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [messages, setMessages] = useState([
    {
      id: '1',
      sender: 'ai',
      text: `Hello ${currentUser?.displayName || userProfile?.displayName || 'there'}! I am **Virexa HealthPilot**, your medical document and prescription assistant.\n\nI can help explain medical terminology, lab report values and reference ranges, and documented prescription details from your **${isDemoMode ? 'Demo Patient Profile' : 'Firestore Patient Records'}**.\n\nNote: I do not make clinical decisions or provide individualized diet, activity, or treatment recommendations.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      historyUsed: [],
      doctorAdviceUsed: false,
      generalKnowledgeUsed: false,
      doctorName: ''
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [patientContext, setPatientContext] = useState(null);
  const [selectedRecordKey, setSelectedRecordKey] = useState('ALL');
  const [lastPlan, setLastPlan] = useState(null);
  const [activeComparison, setActiveComparison] = useState(null);
  const [pendingReminder, setPendingReminder] = useState(null);
  const [reminderSavedMsg, setReminderSavedMsg] = useState(null);
  const [actionRouteHint, setActionRouteHint] = useState(null);
  const [hasRecords, setHasRecords] = useState(false);
  const sessionIdRef = useRef(`session_${Date.now()}`);
  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const [speechLang, setSpeechLang] = useState('en-US');
  const [isListening, setIsListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState('');
  const canUseVoiceInput = isSpeechRecognitionSupported();

  useEffect(() => {
    async function loadContext() {
      if (currentUser?.uid) {
        const isDemo = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');
        const ctx = await buildPatientContext(currentUser.uid, sessionIdRef.current, isDemo);
        setPatientContext(ctx);
        const recordCount = (ctx?.reports?.length || 0) + (ctx?.medicines?.length || 0) + (ctx?.diseases?.length || 0);
        setHasRecords(recordCount > 0);

        const navRecordId = location.state?.selectedRecordId;
        const navRecordTitle = location.state?.selectedRecordTitle;
        if (navRecordId || navRecordTitle) {
          const idx = (ctx?.reports || []).findIndex(
            r => (navRecordId && r.id === navRecordId) || (navRecordTitle && r.title === navRecordTitle)
          );
          if (idx >= 0) {
            setSelectedRecordKey(String(idx));
          }
        }

        if (location.state?.initialPrompt) {
          setInput(location.state.initialPrompt);
        }
      } else {
        setHasRecords(false);
        if (location.state?.initialPrompt) {
          setInput(location.state.initialPrompt);
        }
      }
    }
    loadContext();
  }, [currentUser, isDemoMode, location.state]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const focusedRecord =
    selectedRecordKey !== 'ALL' && patientContext?.reports?.[Number(selectedRecordKey)]
      ? patientContext.reports[Number(selectedRecordKey)]
      : null;

  const handleSend = async (textToSend = null) => {
    const text = textToSend || input;
    if (!text.trim() || isLoading || !currentUser?.uid) return;

    const userMsg = {
      id: 'msg_' + Date.now(),
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setIsLoading(true);
    setReminderSavedMsg(null);

    try {
      const isDemo = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');

      const {
        plan,
        context,
        reasoning,
        foodGuidance,
        medicationReview,
        comparisonResult,
        comparedRecords,
        reminderProposal,
        actionRoute
      } = await executeAskVirexaWorkflow(
        currentUser.uid, 
        text,
        sessionIdRef.current,
        isDemo,
        focusedRecord
      );

      setLastPlan(plan);
      setPatientContext(context);
      setActiveComparison(comparisonResult ? { comparison: comparisonResult, ...(comparedRecords || {}) } : null);
      setPendingReminder(reminderProposal || null);
      setActionRouteHint(actionRoute || null);

      const citationLabels = (reasoning.citations || []).map(c =>
        `${c.documentTitle}${c.documentDate ? ` (${c.documentDate})` : ''}${c.section ? ` — ${c.section}` : ''}`
      );

      const aiMsg = {
        id: 'ai_' + Date.now(),
        sender: 'ai',
        text: reasoning.answer,
        foodGuidance: foodGuidance || null,
        medicationReview: medicationReview || null,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        historyUsed: citationLabels,
        doctorAdviceUsed: !reasoning.refusedUnsafeRecommendation && (context.doctorAdvice?.length > 0),
        generalKnowledgeUsed: reasoning.generalKnowledgeUsed,
        doctorName: context.doctorAdvice?.[0]?.doctor || ''
      };

      setMessages(prev => [...prev, aiMsg]);
    } catch (err) {
      console.error('[AskHealthPilot] Workflow 2 Error:', err);
      setMessages(prev => [
        ...prev,
        {
          id: 'ai_err_' + Date.now(),
          sender: 'ai',
          text: 'Unable to process your question right now. Please try again or consult a healthcare professional.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          historyUsed: [],
          doctorAdviceUsed: false,
          generalKnowledgeUsed: false,
          doctorName: ''
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleConfirmChatReminder = async (e) => {
    e.preventDefault();
    if (!pendingReminder?.title?.trim() || !pendingReminder?.dueDate) return;
    const isDemo = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');
    const res = await dataService.createReminder(
      {
        userId: currentUser.uid,
        title: pendingReminder.title.trim(),
        type: pendingReminder.type || 'Medication',
        dueDate: pendingReminder.dueDate,
        dueTime: pendingReminder.dueTime || '',
        repeat: pendingReminder.repeat || 'None',
        status: 'pending'
      },
      isDemo
    );

    if (res.success) {
      setReminderSavedMsg('Confirmed reminder saved to Firestore.');
      setPendingReminder(null);
    } else {
      setReminderSavedMsg(res.error || 'Could not save reminder.');
    }
  };

  const handleToggleVoiceInput = () => {
    setSpeechNotice('');
    if (isListening) {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const baseInput = input.trim();
    const rec = startSpeechRecognition({
      lang: speechLang,
      continuous: false,
      onTranscript: (liveText) => {
        setInput(baseInput ? `${baseInput} ${liveText}` : liveText);
      },
      onError: (msg) => {
        setSpeechNotice(msg);
        setIsListening(false);
      },
      onEnd: () => {
        setIsListening(false);
      }
    });
    if (rec) {
      recognitionRef.current = rec;
      setIsListening(true);
    }
  };

  const quickPrompts = [
    "Are there any dietary restrictions in my reports?",
    "Can I eat mango based on my records?",
    "Check my medicines for duplicates or conflicts",
    "Explain my latest lab report in simple language",
    "Compare my two latest medical reports"
  ];

  return (
    <div className="ask-healthpilot-page page-body">
      {/* Header */}
      <div className="page-header-box flex-between">
        <div>
          <h2>HealthPilot Companion</h2>
          <p>Ask simple questions about your reports, medicines, and everyday food choices in plain language.</p>
        </div>

        {/* Context Status Indicator */}
        <div className="rag-status-card">
          <Database size={17} className="text-sage" aria-hidden="true" />
          <div className="rag-text">
            <span className="rag-title">{isDemoMode ? 'Sample Health Info Active' : 'My Saved Health Info Active'}</span>
            <span className="rag-sub">
              {patientContext?.medicines?.length || 0} Medicines • {patientContext?.diseases?.length || 0} Conditions • {patientContext?.reports?.length || 0} Records
            </span>
          </div>
        </div>
      </div>

      {/* ZERO-STATE BANNER FOR USERS WITH NO RECORDS IN REAL FIREBASE MODE */}
      {!hasRecords && !isDemoMode && (
        <div className="zero-records-banner virexa-card flex-between">
          <div className="zero-banner-text">
            <FolderPlus size={20} className="text-coral" aria-hidden="true" />
            <div>
              <strong>Upload a medical report or prescription first to get answers based on your own records.</strong>
              <p>Without uploaded documents, HealthPilot can only explain general medical terms.</p>
            </div>
          </div>
          <button type="button" onClick={() => navigate('/upload')} className="btn btn-primary btn-sm">
            <UploadCloud size={15} /> Upload First Record
          </button>
        </div>
      )}

      {/* Safety Protocol Banner */}
      <div className="safety-protocol-banner">
        <ShieldAlert size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
        <span>
          <strong>Here to help you understand, not to replace your doctor:</strong> Answers come from your saved records and trusted medical references — never diagnoses or medicine changes.
          {isDemoMode ? ' Viewing sample records in Demo Mode.' : ''}
        </span>
      </div>

      {/* Main Chat Layout */}
      <div className="chat-layout-grid">
        {/* Left Column: Interactive Chat Console */}
        <div className="virexa-card chat-card-container">
          {/* Document Grounding Selector */}
          <div className="doc-scope-bar">
            <FileText size={15} className="text-cyan" />
            <label htmlFor="focused-doc-select">Document Focus:</label>
            <select
              id="focused-doc-select"
              value={selectedRecordKey}
              onChange={(e) => setSelectedRecordKey(e.target.value)}
              className="doc-scope-select"
            >
              <option value="ALL">All Uploaded Reports & Prescriptions ({patientContext?.reports?.length || 0})</option>
              {(patientContext?.reports || []).map((rep, idx) => (
                <option key={rep.id || idx} value={String(idx)}>
                  {rep.title} ({rep.category} • {rep.date || 'No date'})
                </option>
              ))}
            </select>
          </div>

          <div className="messages-scroll-area" role="log" aria-live="polite" aria-label="HealthPilot conversation">
            {messages.map((msg) => (
              <ChatBubble key={msg.id} message={msg} />
            ))}
            
            {isLoading && (
              <AIProcessingLoader 
                message="Virexa is reviewing your uploaded records..." 
                subMessage="Running planner routing & checking source documents..." 
              />
            )}

            {activeComparison && (
              <ReportComparisonCard
                comparison={activeComparison.comparison}
                recordA={activeComparison.recordA}
                recordB={activeComparison.recordB}
                onClose={() => setActiveComparison(null)}
              />
            )}

            {pendingReminder && (
              <form onSubmit={handleConfirmChatReminder} className="hp-reminder-confirm-card">
                <div className="hp-reminder-confirm-title">
                  <Bell size={16} className="text-sage" aria-hidden="true" />
                  <span>Confirm Reminder Details Before Saving</span>
                </div>
                <input
                  type="text"
                  placeholder="Reminder title (e.g., Take Cetirizine 10mg)"
                  value={pendingReminder.title}
                  onChange={(e) => setPendingReminder(prev => ({ ...prev, title: e.target.value }))}
                  className="doc-scope-select"
                  required
                />
                <div className="hp-reminder-grid">
                  <select
                    value={pendingReminder.type}
                    onChange={(e) => setPendingReminder(prev => ({ ...prev, type: e.target.value }))}
                    className="doc-scope-select"
                  >
                    <option value="Medication">Medication</option>
                    <option value="Appointment">Appointment</option>
                    <option value="Lab Test">Lab Test</option>
                    <option value="Vitals Check">Vitals Check</option>
                  </select>
                  <input
                    type="date"
                    value={pendingReminder.dueDate}
                    onChange={(e) => setPendingReminder(prev => ({ ...prev, dueDate: e.target.value }))}
                    className="doc-scope-select"
                    required
                  />
                  <input
                    type="time"
                    value={pendingReminder.dueTime}
                    onChange={(e) => setPendingReminder(prev => ({ ...prev, dueTime: e.target.value }))}
                    className="doc-scope-select"
                  />
                </div>
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <button type="button" onClick={() => setPendingReminder(null)} className="btn btn-secondary btn-sm">Cancel</button>
                  <button type="submit" className="btn btn-primary btn-sm">Confirm & Save Reminder</button>
                </div>
              </form>
            )}

            {reminderSavedMsg && (
              <div className="hp-reminder-saved-banner">
                <CheckCircle2 size={15} />
                <span>{reminderSavedMsg}</span>
              </div>
            )}

            {actionRouteHint && (
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <button type="button" onClick={() => navigate(actionRouteHint)} className="btn btn-secondary btn-sm">
                  Go to {actionRouteHint === '/upload' ? 'My Records' : 'My Profile'}
                </button>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Active Workflow Summary Banner */}
          {lastPlan && (
            <div className="planner-decision-banner">
              <Compass size={14} aria-hidden="true" />
              <span>
                <strong>How Virexa answered:</strong> {lastPlan.reasoning || lastPlan.workflow}
              </span>
            </div>
          )}

          {/* Prompt Suggestion Chips */}
          <div className="quick-prompts-bar">
            {quickPrompts.map((prompt, idx) => (
              <button 
                key={idx} 
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={isLoading}
                className="chip-prompt"
              >
                <Sparkles size={13} className="text-coral" aria-hidden="true" />
                <span>{prompt}</span>
              </button>
            ))}
          </div>

          {speechNotice && (
            <div className="hp-speech-notice" role="status">
              {speechNotice}
            </div>
          )}

          {/* Input Box */}
          <div className="chat-input-area">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              aria-label="Ask HealthPilot a question"
              placeholder="Ask about a lab report, medicine conflict, or whether a food fits your recorded conditions..."
              rows={2}
              className="chat-textarea"
            />
            {canUseVoiceInput && (
              <>
                <select
                  aria-label="Voice input language"
                  value={speechLang}
                  onChange={(e) => setSpeechLang(e.target.value)}
                  className="doc-scope-select"
                  style={{ minHeight: 44, maxWidth: 120 }}
                >
                  {SUPPORTED_SPEECH_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  disabled={isLoading}
                  className={`btn ${isListening ? 'btn-danger' : 'btn-secondary'}`}
                  style={{ minWidth: 44, minHeight: 44 }}
                  title={isListening ? 'Stop Voice Input' : 'Speak Your Question'}
                  aria-label={isListening ? 'Stop voice input' : 'Speak your question'}
                >
                  {isListening ? <MicOff size={16} /> : <Mic size={16} />}
                </button>
              </>
            )}
            <button 
              onClick={() => handleSend()} 
              disabled={!input.trim() || isLoading}
              className="btn btn-primary send-btn"
              style={{ minWidth: 44, minHeight: 44 }}
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          </div>
        </div>

        {/* Right Column: Patient History Context Inspector */}
        <div className="history-context-sidebar">
          <div className="virexa-card context-inspector-card">
            <div className="context-card-title">
              <UserCheck size={18} className="text-cyan" />
              <h3>Documented Records Context</h3>
            </div>

            <div className="context-section">
              <span className="section-label">Uploaded Reports & Prescriptions</span>
              <div className="context-pills-list">
                {patientContext?.reports?.length > 0 ? (
                  patientContext.reports.slice(0, 4).map((r, i) => (
                    <div key={r.id || i} className="context-item-box">
                      <span className="item-title">{r.title}</span>
                      <span className="item-sub">{r.category} • {r.date || 'Date unspecified'}</span>
                    </div>
                  ))
                ) : (
                  <div className="context-empty-pill">No documents uploaded</div>
                )}
              </div>
            </div>

            <div className="context-section mt-3">
              <span className="section-label">Documented Medications</span>
              <div className="context-pills-list">
                {patientContext?.medicines?.length > 0 ? (
                  patientContext.medicines.map((m, i) => (
                    <div key={m.id || i} className="context-item-box treatment-box">
                      <span className="item-title">{m.title}{m.strength ? ` (${m.strength})` : ''}</span>
                      <span className="item-sub">
                        {m.dosage || 'Dosage not documented'} • {m.frequency || 'Frequency not documented'}
                      </span>
                      {m.startDate && <span className="item-sub">Rx Date: {m.startDate}</span>}
                    </div>
                  ))
                ) : (
                  <div className="context-empty-pill">No medications documented</div>
                )}
              </div>
            </div>

            <div className="context-section mt-3">
              <span className="section-label">Known Allergies</span>
              <div className="context-pills-list">
                {patientContext?.allergies?.length > 0 ? (
                  patientContext.allergies.map((a, i) => (
                    <div key={i} className="context-item-box">
                      <span className="item-title">{a}</span>
                      <span className="item-sub">Allergy Warning</span>
                    </div>
                  ))
                ) : (
                  <div className="context-empty-pill">No allergies logged</div>
                )}
              </div>
            </div>

            <div className="disclaimer-mini-box mt-4">
              <AlertCircle size={14} className="text-amber" />
              <span>Consult a doctor or pharmacist for individualized diet, lifestyle, or medication decisions.</span>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .ask-healthpilot-page {
          display: flex;
          flex-direction: column;
          gap: 18px;
        }

        .flex-between {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .zero-records-banner {
          padding: 14px 18px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          flex-wrap: wrap;
        }

        .zero-banner-text {
          display: flex;
          align-items: center;
          gap: 12px;
          font-size: 0.9rem;
          color: var(--text-primary);
        }

        .zero-banner-text p {
          font-size: 0.82rem;
          color: var(--text-secondary);
        }

        .rag-status-card {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          background: var(--mint);
          border: 1px solid #C0D9CB;
          border-radius: var(--radius-md);
        }

        .rag-text {
          display: flex;
          flex-direction: column;
        }

        .rag-title {
          font-size: 0.84rem;
          font-weight: 700;
          color: #2B422F;
        }

        .rag-sub {
          font-size: 0.76rem;
          color: #35543A;
        }

        .safety-protocol-banner {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 16px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
          color: var(--text-secondary);
          font-size: 0.86rem;
          line-height: 1.45;
        }

        .safety-protocol-banner strong {
          color: var(--text-primary);
        }

        .doc-scope-bar {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 12px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--text-secondary);
        }

        .doc-scope-select {
          flex: 1;
          background: var(--white);
          border: 1.5px solid var(--border-light);
          border-radius: var(--radius-sm);
          color: var(--text-primary);
          padding: 8px 10px;
          font-size: 0.88rem;
          min-height: 40px;
          outline: none;
        }

        .doc-scope-select:focus {
          border-color: var(--primary);
        }

        .planner-decision-banner {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 12px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          font-size: 0.82rem;
          color: var(--text-secondary);
        }

        .hp-reminder-confirm-card {
          padding: 16px;
          background: var(--cream);
          border: 1.5px solid var(--peach);
          border-radius: var(--radius-md);
          display: flex;
          flex-direction: column;
          gap: 10px;
        }

        .hp-reminder-confirm-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.9rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .hp-reminder-grid {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 8px;
        }

        .hp-reminder-saved-banner {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.85rem;
          color: #2E4B33;
          padding: 10px 14px;
          background: var(--mint);
          border: 1px solid #C0D9CB;
          border-radius: var(--radius-sm);
          font-weight: 600;
        }

        .hp-speech-notice {
          padding: 6px 14px;
          font-size: 0.84rem;
          color: #634609;
          background: var(--warm-yellow);
          border-radius: var(--radius-sm);
        }

        .chat-layout-grid {
          display: grid;
          grid-template-columns: 1fr 320px;
          gap: 20px;
          height: calc(100vh - 250px);
          min-height: 540px;
        }

        .chat-card-container {
          display: flex;
          flex-direction: column;
          padding: 18px;
          gap: 14px;
          overflow: hidden;
        }

        .messages-scroll-area {
          flex: 1;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 14px;
          padding-right: 6px;
        }

        .quick-prompts-bar {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 4px;
        }

        .chip-prompt {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 14px;
          min-height: 38px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
          color: var(--text-primary);
          font-size: 0.82rem;
          font-weight: 500;
          cursor: pointer;
          white-space: nowrap;
          transition: all var(--transition-fast);
        }
        .chip-prompt:hover {
          border-color: var(--peach);
          background: var(--peach-pale);
          color: var(--primary-hover);
        }

        .chat-input-area {
          display: flex;
          align-items: center;
          gap: 10px;
          background: var(--cream);
          border: 1.5px solid var(--border-light);
          border-radius: var(--radius-md);
          padding: 10px;
        }

        .chat-input-area:focus-within {
          border-color: var(--primary);
          background: var(--white);
          box-shadow: 0 0 0 3px rgba(201, 93, 82, 0.12);
        }

        .chat-textarea {
          flex: 1;
          background: transparent;
          border: none;
          color: var(--text-primary);
          font-family: inherit;
          font-size: 0.94rem;
          line-height: 1.45;
          resize: none;
          outline: none;
        }

        .chat-textarea::placeholder {
          color: var(--text-muted);
        }

        .send-btn {
          height: 44px;
          width: 44px;
          padding: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: var(--radius-md);
        }

        .history-context-sidebar {
          display: flex;
          flex-direction: column;
          overflow-y: auto;
        }

        .context-inspector-card {
          display: flex;
          flex-direction: column;
          gap: 16px;
          height: 100%;
          overflow-y: auto;
          padding: 20px;
        }

        .context-card-title {
          display: flex;
          align-items: center;
          gap: 8px;
          border-bottom: 1px solid var(--border-light);
          padding-bottom: 10px;
        }

        .context-card-title h3 {
          font-size: 0.98rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .context-section {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .section-label {
          font-size: 0.78rem;
          font-weight: 700;
          color: var(--text-secondary);
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .context-pills-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .context-item-box {
          display: flex;
          flex-direction: column;
          padding: 10px 12px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-left: 3px solid var(--primary);
          border-radius: var(--radius-sm);
        }

        .treatment-box {
          border-left-color: var(--sage);
        }

        .context-empty-pill {
          font-size: 0.84rem;
          color: var(--text-muted);
          font-style: italic;
          padding: 4px 6px;
        }

        .item-title {
          font-size: 0.86rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .item-sub {
          font-size: 0.78rem;
          color: var(--text-secondary);
        }

        .disclaimer-mini-box {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 0.8rem;
          color: var(--text-secondary);
          background: var(--cream);
          border: 1px solid var(--border-light);
          padding: 10px 12px;
          border-radius: var(--radius-sm);
          line-height: 1.45;
        }

        @media (max-width: 1024px) {
          .chat-layout-grid {
            grid-template-columns: 1fr;
            height: auto;
          }
          .messages-scroll-area {
            min-height: 360px;
            max-height: 60vh;
          }
          .history-context-sidebar {
            display: none;
          }
        }

        @media (max-width: 640px) {
          .hp-reminder-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
