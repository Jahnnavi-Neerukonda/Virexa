import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { dataService } from '../services/dataService';
import StatCard from '../components/common/StatCard';
import WelcomeOnboardingCard from '../components/ui/WelcomeOnboardingCard';
import { 
  Pill, 
  CalendarClock, 
  Stethoscope, 
  Bell, 
  UploadCloud, 
  Sparkles, 
  History, 
  ArrowRight, 
  CheckCircle2, 
  Circle, 
  Utensils,
  FileText,
  FolderOpen
} from 'lucide-react';

export default function Dashboard() {
  const { currentUser, userProfile, isDemoMode, authNotification } = useAuth();
  const navigate = useNavigate();

  const [hasRecords, setHasRecords] = useState(false);
  const [loading, setLoading] = useState(true);

  // Widget States
  const [medicines, setMedicines] = useState([]);
  const [upcomingFollowUp, setUpcomingFollowUp] = useState(null);
  const [recentConsultation, setRecentConsultation] = useState(null);
  const [todaysReminders, setTodaysReminders] = useState([]);
  const [reminderError, setReminderError] = useState(null);
  const [showAddReminder, setShowAddReminder] = useState(false);
  const [newReminder, setNewReminder] = useState({
    title: '',
    type: 'Medication',
    dueDate: '',
    dueTime: '',
    repeat: 'None'
  });
  const [savingReminder, setSavingReminder] = useState(false);
  const [recentTimeline, setRecentTimeline] = useState([]);
  const [latestVitalsSummary, setLatestVitalsSummary] = useState({
    heartRate: null,
    bloodPressure: null,
    glucose: null,
    recordsCount: 0
  });

  const isDemoSession = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning!';
    if (hour < 17) return 'Good afternoon!';
    return 'Good evening!';
  };

  const quickFeatureCards = [
    {
      title: 'My Medical Records',
      description: 'Your reports and prescriptions, organized.',
      icon: FileText,
      tone: 'peach',
      onClick: () => navigate('/upload')
    },
    {
      title: 'HealthPilot',
      description: 'Ask questions about your health information.',
      icon: Sparkles,
      tone: 'mint',
      onClick: () => navigate('/ask-healthpilot')
    },
    {
      title: 'Food Guidance',
      description: 'Get help with everyday food choices.',
      icon: Utensils,
      tone: 'yellow',
      onClick: () => navigate('/ask-healthpilot', { state: { initialPrompt: 'Can I eat mango based on my records?' } })
    },
    {
      title: 'Medication Review',
      description: 'Review your medicines in one place.',
      icon: Pill,
      tone: 'lavender',
      onClick: () => navigate('/ask-healthpilot', { state: { initialPrompt: 'Check my medicines for duplicates or conflicts' } })
    },
    {
      title: 'Consultation Notes',
      description: 'Keep important doctor instructions organized.',
      icon: Stethoscope,
      tone: 'cream',
      onClick: () => navigate('/consultations')
    },
    {
      title: 'Reminders',
      description: 'Stay on top of medicines and appointments.',
      icon: Bell,
      tone: 'peach',
      onClick: () => {
        document.getElementById('reminders-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  ];

  const formatMonthDay = (dateStr) => {
    if (!dateStr) return { month: 'TBD', day: '--' };
    const parsed = new Date(dateStr + (dateStr.length === 10 ? 'T00:00:00' : ''));
    if (isNaN(parsed.getTime())) return { month: 'DATE', day: '--' };
    return {
      month: parsed.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
      day: String(parsed.getDate())
    };
  };

  // Load real Firestore or Demo data via dataService
  useEffect(() => {
    async function loadDashboardData() {
      if (!currentUser?.uid) {
        setHasRecords(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      setReminderError(null);
      try {
        const isDemo = isDemoSession;

        const [medRes, consultRes, remRes, timeRes, recRes] = await Promise.all([
          dataService.getActiveTreatments(currentUser.uid, isDemo),
          dataService.getConsultations(currentUser.uid, isDemo),
          dataService.getReminders(currentUser.uid, isDemo),
          dataService.getTimelineEvents(currentUser.uid, isDemo),
          dataService.getMedicalRecords(currentUser.uid, isDemo)
        ]);

        const recordsList = recRes.success && recRes.data ? recRes.data : [];
        const hasAnyData = (timeRes.success && timeRes.data.length > 0) || 
                           (medRes.success && medRes.data.length > 0) ||
                           (consultRes.success && consultRes.data.length > 0) ||
                           recordsList.length > 0;

        setHasRecords(hasAnyData);

        if (isDemo) {
          setLatestVitalsSummary({
            heartRate: { value: '72', trend: 'Demo Baseline' },
            bloodPressure: { value: '118/76', trend: 'Demo Baseline' },
            glucose: { value: '94', trend: 'Demo Baseline' },
            recordsCount: recordsList.length
          });
        } else {
          const allVitals = recordsList.flatMap(r => r.extractedVitals || []);
          const findVital = (regex) => allVitals.find(v => regex.test((v.testName || v.name || '').toLowerCase()));
          const hr = findVital(/heart\s*rate|pulse/);
          const bp = findVital(/blood\s*pressure|bp/);
          const glu = findVital(/glucose/);
          setLatestVitalsSummary({
            heartRate: hr ? { value: hr.value, trend: hr.status || 'Extracted' } : null,
            bloodPressure: bp ? { value: bp.value, trend: bp.status || 'Extracted' } : null,
            glucose: glu ? { value: glu.value, trend: glu.status || 'Extracted' } : null,
            recordsCount: recordsList.length
          });
        }

        if (medRes.success && medRes.data) setMedicines(medRes.data);
        if (consultRes.success && consultRes.data && consultRes.data.length > 0) {
          setRecentConsultation(consultRes.data[0]);
          const scheduledConsult = consultRes.data.find(
            c => c.status === 'scheduled' || Boolean(c.followUpDate)
          );
          if (scheduledConsult) {
            setUpcomingFollowUp({
              title: scheduledConsult.reasonForVisit || scheduledConsult.title || 'Scheduled Follow-up',
              doctorName: scheduledConsult.doctorName || '',
              specialty: scheduledConsult.specialty || '',
              facility: scheduledConsult.facility || '',
              date: scheduledConsult.followUpDate || scheduledConsult.consultationDate || scheduledConsult.date || ''
            });
          } else {
            setUpcomingFollowUp(null);
          }
        } else {
          setRecentConsultation(null);
          setUpcomingFollowUp(null);
        }

        if (remRes.success && remRes.data) {
          setTodaysReminders(remRes.data);
          // Also check if there is a pending Appointment reminder when no scheduled consultation exists
          const apptReminder = remRes.data.find(r => r.type === 'Appointment' && r.status !== 'completed');
          if (apptReminder && !(consultRes.success && consultRes.data?.some(c => c.status === 'scheduled' || Boolean(c.followUpDate)))) {
            setUpcomingFollowUp({
              title: apptReminder.title,
              doctorName: apptReminder.notes || '',
              specialty: 'Appointment Reminder',
              facility: apptReminder.dueTime ? `Time: ${apptReminder.dueTime}` : '',
              date: apptReminder.dueDate || ''
            });
          }
        } else if (!remRes.success) {
          setReminderError(remRes.error || 'Could not load reminders from Firestore.');
        }

        if (timeRes.success && timeRes.data) setRecentTimeline(timeRes.data);
      } catch (err) {
        console.warn('[Dashboard] Data loading notice:', err);
        setReminderError('Unable to synchronize dashboard data.');
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
  }, [currentUser, isDemoMode, isDemoSession]);

  const toggleReminderStatus = async (rem) => {
    if (!rem?.id) return;
    setReminderError(null);
    const previousStatus = rem.status;
    const nextStatus = previousStatus === 'completed' ? 'pending' : 'completed';

    setTodaysReminders(prev =>
      prev.map(item => (item.id === rem.id ? { ...item, status: nextStatus } : item))
    );

    const res = await dataService.updateReminderStatus(rem.id, nextStatus, isDemoSession);
    if (!res.success) {
      // Revert optimistic update on persistence failure
      setTodaysReminders(prev =>
        prev.map(item => (item.id === rem.id ? { ...item, status: previousStatus } : item))
      );
      setReminderError(res.error || 'Failed to save reminder status to Firestore.');
    }
  };

  const handleCreateReminder = async (e) => {
    e.preventDefault();
    setReminderError(null);
    if (!newReminder.title.trim() || !newReminder.dueDate) {
      setReminderError('Please enter both a reminder title and an explicit date.');
      return;
    }

    if (isDemoSession) {
      setReminderError('Demo Mode does not save new reminders to Firestore. Sign in with Google to save reminders.');
      return;
    }

    setSavingReminder(true);
    const payload = {
      userId: currentUser.uid,
      title: newReminder.title.trim(),
      type: newReminder.type,
      dueDate: newReminder.dueDate,
      dueTime: newReminder.dueTime || '',
      repeat: newReminder.repeat,
      status: 'pending'
    };

    const res = await dataService.createReminder(payload, false);
    setSavingReminder(false);

    if (res.success) {
      setTodaysReminders(prev => [...prev, { id: res.id, ...payload }]);
      setNewReminder({ title: '', type: 'Medication', dueDate: '', dueTime: '', repeat: 'None' });
      setShowAddReminder(false);
    } else {
      setReminderError(res.error || 'Failed to save reminder to Firestore.');
    }
  };

  return (
    <div className="dashboard-page page-body">
      {authNotification && (
        <div className="demo-mode-alert virexa-card">
          <Sparkles size={16} className="text-cyan animate-pulse" />
          <span>{authNotification}</span>
        </div>
      )}

      {/* 1. FIRST-TIME USER ONBOARDING CARD (Rendered if no records exist) */}
      {!hasRecords && !loading && (
        <WelcomeOnboardingCard userName={currentUser?.displayName || userProfile?.displayName || 'Patient'} />
      )}

      {/* Welcoming Hero Greeting */}
      <div className="dashboard-hero-card virexa-card">
        <div className="hero-text-col">
          <span className="hero-greeting">
            {getGreeting()} 👋 {currentUser?.displayName || userProfile?.displayName ? `Welcome back, ${currentUser?.displayName || userProfile?.displayName}` : ''}
          </span>
          <h2>How can we help you today?</h2>
          <p>Your health information, all in one place.</p>
        </div>

        <div className="cta-button-group">
          <button 
            type="button"
            onClick={() => navigate('/upload')} 
            className="btn btn-primary"
          >
            <UploadCloud size={17} />
            <span>Upload Record</span>
          </button>

          <button 
            type="button"
            onClick={() => navigate('/ask-healthpilot')} 
            className="btn btn-secondary"
          >
            <Sparkles size={17} className="text-coral" aria-hidden="true" />
            <span>Ask HealthPilot</span>
          </button>
        </div>
      </div>

      {/* 6 Friendly Feature Action Cards */}
      <section aria-label="Main Virexa features" className="feature-cards-grid">
        {quickFeatureCards.map((card) => {
          const IconComponent = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              className={`virexa-card feature-hub-card feature-tone-${card.tone}`}
            >
              <div className={`feature-icon-wrap tone-bg-${card.tone}`}>
                <IconComponent size={22} aria-hidden="true" />
              </div>
              <div className="feature-card-copy">
                <h3>{card.title}</h3>
                <p>{card.description}</p>
              </div>
              <span className="feature-card-arrow" aria-hidden="true">
                <ArrowRight size={17} />
              </span>
            </button>
          );
        })}
      </section>

      {/* Main Widgets Layout Grid */}
      <div className="dashboard-widgets-grid">
        {/* WIDGET 1: Documented Medications */}
        <div className="virexa-card widget-card">
          <div className="widget-header">
            <div className="widget-title">
              <Pill size={19} className="text-coral" aria-hidden="true" />
              <h3>Documented Medications</h3>
            </div>
            {hasRecords && medicines.length > 0 && (
              <span className="badge badge-amber">{medicines.length} Logged</span>
            )}
          </div>

          <div className="widget-body">
            {medicines.length === 0 ? (
              <div className="widget-empty-state">
                <FolderOpen size={24} className="text-muted" />
                <span>No prescriptions or medications logged yet.</span>
              </div>
            ) : (
              medicines.map((med, idx) => (
                <div key={med.id || idx} className="medicine-item-box">
                  <div className="med-info">
                    <span className="med-name">{med.title}{med.strength ? ` (${med.strength})` : ''}</span>
                    <span className="med-dosage">
                      {med.dosage || 'Dosage not documented'} • {med.frequency || 'Frequency not documented'}
                      {med.duration ? ` • ${med.duration}` : ''}
                    </span>
                    {med.generalPurpose && (
                      <span className="med-dosage">General Purpose: {med.generalPurpose}</span>
                    )}
                    {med.missingFields && med.missingFields.length > 0 && (
                      <span className="med-missing-note">
                        Needs review: {med.missingFields.join(', ')} (Confirm with pharmacist or doctor)
                      </span>
                    )}
                  </div>
                  {(med.refillDate || med.prescriptionDate || med.startDate) && (
                    <span className="refill-tag">
                      {med.refillDate ? `Refill: ${med.refillDate}` : `Rx: ${med.prescriptionDate || med.startDate}`}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* WIDGET 2: Upcoming Follow-up */}
        <div className="virexa-card widget-card">
          <div className="widget-header">
            <div className="widget-title">
              <CalendarClock size={19} className="text-sage" aria-hidden="true" />
              <h3>Upcoming Follow-up</h3>
            </div>
            {upcomingFollowUp && <span className="badge badge-violet">Scheduled</span>}
          </div>

          <div className="widget-body">
            {!upcomingFollowUp ? (
              <div className="widget-empty-state">
                <CalendarClock size={24} className="text-muted" />
                <span>No upcoming doctor follow-ups scheduled.</span>
              </div>
            ) : (
              <div className="followup-box">
                <div className="date-highlight-badge">
                  <span className="month-name">{formatMonthDay(upcomingFollowUp.date).month}</span>
                  <span className="day-number">{formatMonthDay(upcomingFollowUp.date).day}</span>
                </div>
                <div className="followup-details">
                  <h4>{upcomingFollowUp.title}</h4>
                  {(upcomingFollowUp.doctorName || upcomingFollowUp.specialty) && (
                    <p className="doc-line">
                      {[upcomingFollowUp.doctorName, upcomingFollowUp.specialty].filter(Boolean).join(' • ')}
                    </p>
                  )}
                  {upcomingFollowUp.facility && (
                    <p className="facility-line">{upcomingFollowUp.facility}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* WIDGET 3: Recent Consultation */}
        <div className="virexa-card widget-card">
          <div className="widget-header">
            <div className="widget-title">
              <Stethoscope size={19} className="text-coral" aria-hidden="true" />
              <h3>Recent Consultation</h3>
            </div>
            {recentConsultation && <span className="badge badge-cyan">{recentConsultation.consultationDate || recentConsultation.date}</span>}
          </div>

          <div className="widget-body">
            {!recentConsultation ? (
              <div className="widget-empty-state">
                <Stethoscope size={24} className="text-muted" />
                <span>No consultations recorded yet.</span>
              </div>
            ) : (
              <div className="consultation-preview-box">
                <div className="doc-header">
                  <h4>{recentConsultation.doctorName || 'Attending Physician'}</h4>
                  {recentConsultation.specialty && <span className="specialty-sub">{recentConsultation.specialty}</span>}
                </div>
                {recentConsultation.diagnosis && (
                  <span className="diagnosis-pill">
                    Diagnosis: {Array.isArray(recentConsultation.diagnosis) ? recentConsultation.diagnosis.join(', ') : recentConsultation.diagnosis}
                  </span>
                )}
                <p className="notes-text">&ldquo;{recentConsultation.clinicalNotes || recentConsultation.summary || 'Consultation encounter recorded.'}&rdquo;</p>
              </div>
            )}
          </div>
        </div>

        {/* WIDGET 4: Reminders */}
        <div id="reminders-section" className="virexa-card widget-card">
          <div className="widget-header">
            <div className="widget-title">
              <Bell size={19} className="text-coral" aria-hidden="true" />
              <h3>Reminders</h3>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {todaysReminders.length > 0 && (
                <span className="badge badge-teal">
                  {todaysReminders.filter(r => r.status === 'completed').length}/{todaysReminders.length} Done
                </span>
              )}
              {!isDemoSession && (
                <button
                  onClick={() => setShowAddReminder(!showAddReminder)}
                  className="btn-link-action"
                  type="button"
                >
                  {showAddReminder ? 'Cancel' : '+ Add Reminder'}
                </button>
              )}
            </div>
          </div>

          <div className="widget-body">
            {reminderError && (
              <div className="dash-reminder-error" role="alert">
                {reminderError}
              </div>
            )}

            {showAddReminder && !isDemoSession && (
              <form onSubmit={handleCreateReminder} className="dash-add-reminder-form">
                <input
                  type="text"
                  placeholder="Confirmed medication or follow-up title *"
                  value={newReminder.title}
                  onChange={(e) => setNewReminder(prev => ({ ...prev, title: e.target.value }))}
                  className="dash-form-input"
                  required
                />
                <div className="dash-form-grid">
                  <select
                    value={newReminder.type}
                    onChange={(e) => setNewReminder(prev => ({ ...prev, type: e.target.value }))}
                    className="dash-form-input"
                  >
                    <option value="Medication">Medication</option>
                    <option value="Appointment">Appointment</option>
                    <option value="Lab Test">Lab Test</option>
                    <option value="Vitals Check">Vitals Check</option>
                  </select>
                  <input
                    type="date"
                    value={newReminder.dueDate}
                    onChange={(e) => setNewReminder(prev => ({ ...prev, dueDate: e.target.value }))}
                    className="dash-form-input"
                    required
                  />
                  <input
                    type="time"
                    value={newReminder.dueTime}
                    onChange={(e) => setNewReminder(prev => ({ ...prev, dueTime: e.target.value }))}
                    className="dash-form-input"
                  />
                </div>
                <button type="submit" disabled={savingReminder} className="btn btn-primary btn-sm">
                  {savingReminder ? 'Saving...' : 'Confirm & Save Reminder'}
                </button>
              </form>
            )}

            {todaysReminders.length === 0 ? (
              <div className="widget-empty-state">
                <Bell size={24} className="text-muted" />
                <span>No reminders set yet.</span>
              </div>
            ) : (
              todaysReminders.map((rem, idx) => (
                <button
                  key={rem.id || idx}
                  type="button"
                  className={`reminder-item ${rem.status === 'completed' ? 'completed' : ''}`}
                  onClick={() => toggleReminderStatus(rem)}
                >
                  {rem.status === 'completed' ? (
                    <CheckCircle2 size={20} className="text-sage" aria-hidden="true" />
                  ) : (
                    <Circle size={20} className="text-muted" aria-hidden="true" />
                  )}
                  <div className="reminder-text-group">
                    <span className="rem-title">{rem.title}</span>
                    <span className="rem-time">
                      {[rem.dueDate, rem.dueTime || rem.time, rem.type].filter(Boolean).join(' • ') || 'Confirmed reminder'}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* WIDGET 7: Recent Health History */}
      <div className="virexa-card timeline-preview-card">
        <div className="widget-header flex-between">
          <div className="widget-title">
            <History size={19} className="text-sage" aria-hidden="true" />
            <h3>Recent Health History</h3>
          </div>
          <button 
            type="button"
            onClick={() => navigate('/timeline')} 
            className="btn-link-action"
          >
            <span>View Full History</span>
            <ArrowRight size={15} />
          </button>
        </div>

        {recentTimeline.length === 0 ? (
          <div className="widget-empty-state py-4">
            <History size={32} className="text-muted mb-1" />
            <p>No medical events recorded yet. Upload a report to build your health history.</p>
          </div>
        ) : (
          <div className="preview-events-grid">
            {recentTimeline.map((item, idx) => (
              <div key={item.id || idx} className="preview-event-box">
                <div className="event-date-small">{item.eventDate || item.date}</div>
                <h4 className="event-title-small">{item.title}</h4>
                <span className="event-cat-tag">{item.category}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <style>{`
        .dashboard-page {
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        .demo-mode-alert {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 18px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          color: var(--primary-hover);
          font-size: 0.9rem;
          font-weight: 600;
        }

        .dashboard-hero-card {
          padding: 28px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
          background: var(--cream);
          border-color: var(--border-light);
        }

        .hero-text-col {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .hero-greeting {
          font-size: 1.05rem;
          font-weight: 700;
          color: var(--primary-hover);
        }

        .hero-text-col h2 {
          font-size: 1.65rem;
          font-weight: 700;
          color: var(--text-primary);
          letter-spacing: -0.02em;
        }

        .hero-text-col p {
          font-size: 0.98rem;
          color: var(--text-secondary);
        }

        .cta-button-group {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .feature-cards-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
        }

        .feature-hub-card {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 18px 20px;
          text-align: left;
          cursor: pointer;
          width: 100%;
          border: 1px solid var(--border-light);
          transition: transform var(--transition-fast), box-shadow var(--transition-fast), border-color var(--transition-fast);
        }

        .feature-hub-card:hover {
          transform: translateY(-2px);
          box-shadow: var(--shadow-md);
          border-color: var(--peach);
        }

        .feature-icon-wrap {
          width: 48px;
          height: 48px;
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .tone-bg-peach {
          background: var(--peach-pale);
          color: var(--primary);
        }

        .tone-bg-mint {
          background: var(--mint);
          color: var(--muted-green);
        }

        .tone-bg-yellow {
          background: var(--warm-yellow);
          color: #634609;
        }

        .tone-bg-lavender {
          background: var(--lavender);
          color: #544169;
        }

        .tone-bg-cream {
          background: var(--cream);
          color: var(--primary-hover);
          border: 1px solid var(--border-light);
        }

        .feature-card-copy {
          flex: 1;
          min-width: 0;
        }

        .feature-card-copy h3 {
          font-size: 1rem;
          font-weight: 700;
          color: var(--text-primary);
          margin-bottom: 3px;
        }

        .feature-card-copy p {
          font-size: 0.86rem;
          color: var(--text-secondary);
          line-height: 1.4;
        }

        .feature-card-arrow {
          color: var(--text-muted);
          display: flex;
          align-items: center;
          flex-shrink: 0;
        }

        .feature-hub-card:hover .feature-card-arrow {
          color: var(--primary);
        }

        .dashboard-widgets-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 20px;
        }

        .widget-card {
          display: flex;
          flex-direction: column;
          gap: 16px;
          padding: 22px;
        }

        .widget-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 12px;
          border-bottom: 1px solid var(--border-light);
          gap: 10px;
        }

        .widget-title {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .widget-title h3 {
          font-size: 1.02rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .widget-body {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .widget-empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 24px 12px;
          text-align: center;
          color: var(--text-secondary);
          font-size: 0.9rem;
        }

        .medicine-item-box {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 12px 14px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
        }

        .med-info {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .med-name {
          font-size: 0.92rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .med-dosage {
          font-size: 0.82rem;
          color: var(--text-secondary);
        }

        .med-missing-note {
          font-size: 0.8rem;
          color: #634609;
          background: var(--warm-yellow);
          padding: 3px 8px;
          border-radius: var(--radius-sm);
          margin-top: 4px;
          align-self: flex-start;
        }

        .refill-tag {
          font-size: 0.78rem;
          font-weight: 600;
          color: var(--primary-hover);
          background: var(--peach-pale);
          padding: 4px 10px;
          border-radius: var(--radius-sm);
          white-space: nowrap;
        }

        .followup-box {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 14px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
        }

        .date-highlight-badge {
          width: 56px;
          height: 56px;
          border-radius: var(--radius-md);
          background: var(--lavender);
          border: 1px solid #D3C5E2;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .month-name {
          font-size: 0.7rem;
          font-weight: 700;
          color: #544169;
        }

        .day-number {
          font-size: 1.25rem;
          font-weight: 800;
          color: var(--text-primary);
          line-height: 1;
        }

        .followup-details h4 {
          font-size: 0.96rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .doc-line {
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--primary-hover);
        }

        .facility-line {
          font-size: 0.82rem;
          color: var(--text-secondary);
        }

        .consultation-preview-box {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .doc-header h4 {
          font-size: 0.96rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .specialty-sub {
          font-size: 0.82rem;
          color: var(--text-secondary);
        }

        .diagnosis-pill {
          display: inline-block;
          font-size: 0.82rem;
          font-weight: 600;
          color: #2E4B33;
          background: var(--mint);
          padding: 4px 10px;
          border-radius: var(--radius-sm);
          align-self: flex-start;
        }

        .notes-text {
          font-size: 0.88rem;
          color: var(--text-secondary);
          font-style: italic;
          line-height: 1.5;
        }

        .dash-reminder-error {
          font-size: 0.84rem;
          color: #94342B;
          background: #FDECEA;
          border: 1px solid #F3BBB5;
          padding: 8px 12px;
          border-radius: var(--radius-sm);
        }

        .dash-add-reminder-form {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 14px;
          background: var(--cream);
          border-radius: var(--radius-md);
          border: 1px solid var(--border-light);
        }

        .dash-form-grid {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 8px;
        }

        .dash-form-input {
          background: var(--white);
          border: 1.5px solid var(--border-light);
          border-radius: var(--radius-sm);
          padding: 8px 10px;
          color: var(--text-primary);
          font-size: 0.86rem;
          min-height: 40px;
        }

        .dash-form-input:focus {
          outline: none;
          border-color: var(--primary);
        }

        .reminder-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 14px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
          cursor: pointer;
          width: 100%;
          text-align: left;
          min-height: 48px;
          transition: all var(--transition-fast);
        }
        .reminder-item:hover {
          background: var(--peach-pale);
          border-color: var(--peach);
        }

        .reminder-item.completed {
          opacity: 0.7;
          background: var(--mint);
        }
        .reminder-item.completed .rem-title {
          text-decoration: line-through;
        }

        .reminder-text-group {
          display: flex;
          flex-direction: column;
        }

        .rem-title {
          font-size: 0.9rem;
          font-weight: 600;
          color: var(--text-primary);
        }

        .rem-time {
          font-size: 0.8rem;
          color: var(--text-secondary);
        }

        .timeline-preview-card {
          padding: 22px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .btn-link-action {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: transparent;
          border: none;
          color: var(--primary-hover);
          font-size: 0.88rem;
          font-weight: 600;
          cursor: pointer;
          min-height: 36px;
        }
        .btn-link-action:hover {
          color: var(--primary);
          text-decoration: underline;
        }

        .preview-events-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 14px;
        }

        .preview-event-box {
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 14px;
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-md);
        }

        .event-date-small {
          font-size: 0.78rem;
          color: var(--text-secondary);
        }

        .event-title-small {
          font-size: 0.92rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .event-cat-tag {
          font-size: 0.76rem;
          font-weight: 600;
          color: var(--muted-green);
        }

        @media (max-width: 1024px) {
          .feature-cards-grid {
            grid-template-columns: repeat(2, 1fr);
          }
          .dashboard-widgets-grid {
            grid-template-columns: 1fr;
          }
          .preview-events-grid {
            grid-template-columns: repeat(2, 1fr);
          }
          .dashboard-hero-card {
            flex-direction: column;
            align-items: flex-start;
          }
        }

        @media (max-width: 640px) {
          .feature-cards-grid {
            grid-template-columns: 1fr;
          }
          .preview-events-grid {
            grid-template-columns: 1fr;
          }
          .dash-form-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
