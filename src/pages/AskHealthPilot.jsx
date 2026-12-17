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
  CheckCircle2
} from 'lucide-react';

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
      } else {
        setHasRecords(false);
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

  const quickPrompts = [
    "Are there any dietary restrictions in my reports?",
    "Can I eat mango based on my records?",
    "Explain my latest lab report in simple language",
    "What medicines are in my prescription records?",
    "Compare my two latest medical reports"
  ];

  return (
    <div className="ask-healthpilot-page page-body">
      {/* Header */}
      <div className="page-header-box flex-between">
        <div>
          <h2>Ask HealthPilot — Report & Prescription Assistant</h2>
          <p>Grounded Q&A over your uploaded medical reports, terminology, and documented prescriptions.</p>
        </div>

        {/* Context Status Indicator */}
        <div className="rag-status-card">
          <Database size={16} className="text-teal" />
          <div className="rag-text">
            <span className="rag-title">{isDemoMode ? 'Demo Context Active' : 'Firestore Context Active'}</span>
            <span className="rag-sub">
              {patientContext?.medicines?.length || 0} Meds | {patientContext?.diseases?.length || 0} Conditions | {patientContext?.reports?.length || 0} Reports
            </span>
          </div>
        </div>
      </div>

      {/* ZERO-STATE BANNER FOR USERS WITH NO RECORDS IN REAL FIREBASE MODE */}
      {!hasRecords && !isDemoMode && (
        <div className="zero-records-banner virexa-card flex-between">
          <div className="zero-banner-text">
            <FolderPlus size={20} className="text-cyan" />
            <div>
              <strong>Upload a medical report or prescription first for document-grounded explanations.</strong>
              <p>Without uploaded documents, HealthPilot can only explain general medical terms.</p>
            </div>
          </div>
          <button onClick={() => navigate('/upload')} className="btn btn-primary btn-sm">
            <UploadCloud size={14} /> Upload First Record
          </button>
        </div>
      )}

      {/* Safety Protocol Banner */}
      <div className="safety-protocol-banner">
        <ShieldAlert size={18} className="text-amber" />
        <span>
          <strong>Clinical Safety Boundaries:</strong> Document-Grounded Q&amp;A &amp; Condition-Aware Food Guidance (No Meal Plans or Diet Prescriptions) • Never Diagnoses or Alters Medications.
          {isDemoMode ? ' • Demo Mode: browsing local sample records (sign in with Google for live Gemini AI).' : ''}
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

          <div className="messages-scroll-area">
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
              <form onSubmit={handleConfirmChatReminder} className="virexa-card" style={{ padding: '14px', border: '1px solid rgba(6,182,212,0.35)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', fontWeight: 700 }}>
                  <Bell size={16} className="text-teal" />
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
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: '#34d399', padding: '8px 12px', background: 'rgba(16,185,129,0.1)', borderRadius: '6px' }}>
                <CheckCircle2 size={14} />
                <span>{reminderSavedMsg}</span>
              </div>
            )}

            {actionRouteHint && (
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <button onClick={() => navigate(actionRouteHint)} className="btn btn-secondary btn-sm">
                  Go to {actionRouteHint === '/upload' ? 'Upload Records' : 'Profile Settings'}
                </button>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Active Planner Decision Banner */}
          {lastPlan && (
            <div className="planner-decision-banner">
              <Compass size={14} className="text-cyan" />
              <span>
                <strong>Planner Decision:</strong> Executed workflow <code>{lastPlan.workflow}</code> (Confidence: {(lastPlan.confidence * 100).toFixed(0)}%) — <em>{lastPlan.reasoning}</em>
              </span>
            </div>
          )}

          {/* Prompt Suggestion Chips */}
          <div className="quick-prompts-bar">
            {quickPrompts.map((prompt, idx) => (
              <button 
                key={idx} 
                onClick={() => handleSend(prompt)}
                disabled={isLoading}
                className="chip-prompt"
              >
                <Sparkles size={12} className="text-cyan" />
                <span>{prompt}</span>
              </button>
            ))}
          </div>

          {/* Input Box */}
          <div className="chat-input-area">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              placeholder="Ask about a lab report, prescription, or whether a food fits your recorded conditions..."
              rows={2}
              className="chat-textarea"
            />
            <button 
              onClick={() => handleSend()} 
              disabled={!input.trim() || isLoading}
              className="btn btn-primary send-btn"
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
          gap: 20px;
        }

        .flex-between {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .zero-records-banner {
          padding: 12px 18px;
          background: rgba(2, 132, 199, 0.1);
          border: 1px solid rgba(6, 182, 212, 0.3);
        }

        .zero-banner-text {
          display: flex;
          align-items: center;
          gap: 12px;
          font-size: 0.85rem;
        }

        .zero-banner-text p {
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        .rag-status-card {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 14px;
          background: rgba(13, 148, 136, 0.12);
          border: 1px solid rgba(13, 148, 136, 0.3);
          border-radius: var(--radius-sm);
        }

        .rag-text {
          display: flex;
          flex-direction: column;
        }

        .rag-title {
          font-size: 0.8rem;
          font-weight: 700;
          color: #2dd4bf;
        }

        .rag-sub {
          font-size: 0.7rem;
          color: var(--text-muted);
        }

        .safety-protocol-banner {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 16px;
          background: rgba(245, 158, 11, 0.12);
          border: 1px solid rgba(245, 158, 11, 0.3);
          border-radius: var(--radius-sm);
          color: #fbbf24;
          font-size: 0.825rem;
        }

        .doc-scope-bar {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 12px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          font-size: 0.78rem;
          color: var(--text-secondary);
        }

        .doc-scope-select {
          flex: 1;
          background: rgba(0, 0, 0, 0.35);
          border: 1px solid var(--border-light);
          border-radius: 4px;
          color: var(--text-primary);
          padding: 5px 8px;
          font-size: 0.78rem;
          outline: none;
        }

        .planner-decision-banner {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 12px;
          background: rgba(2, 132, 199, 0.1);
          border: 1px solid rgba(6, 182, 212, 0.3);
          border-radius: var(--radius-sm);
          font-size: 0.775rem;
          color: #38bdf8;
        }

        .chat-layout-grid {
          display: grid;
          grid-template-columns: 1fr 320px;
          gap: 20px;
          height: calc(100vh - 240px);
          min-height: 520px;
        }

        .chat-card-container {
          display: flex;
          flex-direction: column;
          padding: 16px;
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
          padding: 6px 12px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-full);
          color: var(--text-muted);
          font-size: 0.775rem;
          cursor: pointer;
          white-space: nowrap;
          transition: all var(--transition-fast);
        }
        .chip-prompt:hover {
          border-color: #38bdf8;
          color: var(--text-primary);
          background: rgba(2, 132, 199, 0.1);
        }

        .chat-input-area {
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
          padding: 8px;
        }

        .chat-textarea {
          flex: 1;
          background: transparent;
          border: none;
          color: var(--text-primary);
          font-size: 0.875rem;
          resize: none;
          outline: none;
        }

        .send-btn {
          height: 42px;
          width: 42px;
          padding: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: var(--radius-sm);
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
        }

        .context-card-title {
          display: flex;
          align-items: center;
          gap: 8px;
          border-bottom: 1px solid var(--border-light);
          padding-bottom: 10px;
        }

        .context-card-title h3 {
          font-size: 0.95rem;
          font-weight: 700;
        }

        .context-section {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .section-label {
          font-size: 0.75rem;
          font-weight: 700;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .context-pills-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .context-item-box {
          display: flex;
          flex-direction: column;
          padding: 8px 10px;
          background: rgba(255, 255, 255, 0.03);
          border-left: 3px solid #38bdf8;
          border-radius: 4px;
        }

        .treatment-box {
          border-left-color: #2dd4bf;
        }

        .context-empty-pill {
          font-size: 0.775rem;
          color: var(--text-muted);
          font-style: italic;
          padding: 4px 8px;
        }

        .item-title {
          font-size: 0.825rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .item-sub {
          font-size: 0.725rem;
          color: var(--text-muted);
        }

        .disclaimer-mini-box {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 0.725rem;
          color: var(--text-muted);
          background: rgba(255, 255, 255, 0.02);
          padding: 8px 10px;
          border-radius: var(--radius-sm);
        }

        @media (max-width: 1024px) {
          .chat-layout-grid {
            grid-template-columns: 1fr;
          }
          .history-context-sidebar {
            display: none;
          }
        }
      `}</style>
    </div>
  );
}
