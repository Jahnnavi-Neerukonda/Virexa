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
  Activity, 
  Heart, 
  Droplet, 
  UserCheck,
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

      {/* Top Banner & Quick Action Buttons */}
      <div className="dashboard-header-card virexa-card flex-between">
        <div className="user-welcome-box">
          <div className="welcome-avatar-icon">
            <UserCheck size={24} className="text-cyan" />
          </div>
          <div>
            <h2>Welcome, {currentUser?.displayName || userProfile?.displayName || 'Jahnavi'}</h2>
            <p>
              {hasRecords 
                ? `Your AI health pilot is actively monitoring medical parameters for ${currentUser?.displayName || 'Jahnavi'}.`
                : "Your health journey starts here. Upload your first record to activate AI monitoring."}
            </p>
          </div>
        </div>

        {/* Quick Action CTAs */}
        <div className="cta-button-group">
          <button 
            onClick={() => navigate('/upload')} 
            className="btn btn-primary cta-btn"
          >
            <UploadCloud size={16} />
            <span>Upload Document</span>
          </button>

          <button 
            onClick={() => navigate('/ask-healthpilot')} 
            className="btn btn-secondary cta-btn-ai"
          >
            <Sparkles size={16} className="text-cyan animate-pulse" />
            <span>Ask HealthPilot</span>
          </button>
        </div>
      </div>

      {/* Vitals Summary Row */}
      <div className="stats-grid">
        <StatCard
          title="Heart Rate"
          value={latestVitalsSummary.heartRate ? latestVitalsSummary.heartRate.value : "--"}
          unit="bpm"
          trend={latestVitalsSummary.heartRate ? latestVitalsSummary.heartRate.trend : "Not in records"}
          status="good"
          icon={Heart}
        />
        <StatCard
          title="Blood Pressure"
          value={latestVitalsSummary.bloodPressure ? latestVitalsSummary.bloodPressure.value : "--/--"}
          unit="mmHg"
          trend={latestVitalsSummary.bloodPressure ? latestVitalsSummary.bloodPressure.trend : "Not in records"}
          status="good"
          icon={Activity}
        />
        <StatCard
          title="Fasting Glucose"
          value={latestVitalsSummary.glucose ? latestVitalsSummary.glucose.value : "--"}
          unit="mg/dL"
          trend={latestVitalsSummary.glucose ? latestVitalsSummary.glucose.trend : "Not in records"}
          status="good"
          icon={Droplet}
        />
        <StatCard
          title="Uploaded Records"
          value={String(latestVitalsSummary.recordsCount)}
          unit="docs"
          trend={latestVitalsSummary.recordsCount > 0 ? "Indexed" : "Ready to Upload"}
          status="good"
          icon={Sparkles}
        />
      </div>

      {/* Main Widgets Layout Grid */}
      <div className="dashboard-widgets-grid">
        {/* WIDGET 1: Documented Medications */}
        <div className="virexa-card widget-card">
          <div className="widget-header">
            <div className="widget-title">
              <Pill size={18} className="text-amber" />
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
                      <span className="med-dosage" style={{ color: '#fbbf24' }}>
                        Missing/Unclear: {med.missingFields.join(', ')} (Confirm with pharmacist/doctor)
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
              <CalendarClock size={18} className="text-violet" />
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
              <Stethoscope size={18} className="text-cyan" />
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
                <p className="notes-text">"{recentConsultation.clinicalNotes || recentConsultation.summary || 'Consultation encounter recorded.'}"</p>
              </div>
            )}
          </div>
        </div>

        {/* WIDGET 4: Today's Reminders */}
        <div className="virexa-card widget-card">
          <div className="widget-header">
            <div className="widget-title">
              <Bell size={18} className="text-teal" />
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
                  {showAddReminder ? 'Cancel' : '+ Add'}
                </button>
              )}
            </div>
          </div>

          <div className="widget-body">
            {reminderError && (
              <div style={{ fontSize: '0.78rem', color: '#fca5a5', background: 'rgba(239, 68, 68, 0.1)', padding: '8px 10px', borderRadius: '6px' }}>
                {reminderError}
              </div>
            )}

            {showAddReminder && !isDemoSession && (
              <form onSubmit={handleCreateReminder} style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: 'rgba(0,0,0,0.25)', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <input
                  type="text"
                  placeholder="Confirmed medication or follow-up title *"
                  value={newReminder.title}
                  onChange={(e) => setNewReminder(prev => ({ ...prev, title: e.target.value }))}
                  style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid var(--border-light)', borderRadius: '6px', padding: '6px 10px', color: 'var(--text-primary)', fontSize: '0.8rem' }}
                  required
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
                  <select
                    value={newReminder.type}
                    onChange={(e) => setNewReminder(prev => ({ ...prev, type: e.target.value }))}
                    style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid var(--border-light)', borderRadius: '6px', padding: '6px', color: 'var(--text-primary)', fontSize: '0.75rem' }}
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
                    style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid var(--border-light)', borderRadius: '6px', padding: '6px', color: 'var(--text-primary)', fontSize: '0.75rem' }}
                    required
                  />
                  <input
                    type="time"
                    value={newReminder.dueTime}
                    onChange={(e) => setNewReminder(prev => ({ ...prev, dueTime: e.target.value }))}
                    style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid var(--border-light)', borderRadius: '6px', padding: '6px', color: 'var(--text-primary)', fontSize: '0.75rem' }}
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
                <div 
                  key={rem.id || idx} 
                  className={`reminder-item ${rem.status === 'completed' ? 'completed' : ''}`}
                  onClick={() => toggleReminderStatus(rem)}
                >
                  {rem.status === 'completed' ? (
                    <CheckCircle2 size={18} className="text-emerald" />
                  ) : (
                    <Circle size={18} className="text-muted" />
                  )}
                  <div className="reminder-text-group">
                    <span className="rem-title">{rem.title}</span>
                    <span className="rem-time">
                      {[rem.dueDate, rem.dueTime || rem.time, rem.type].filter(Boolean).join(' • ') || 'Confirmed reminder'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* WIDGET 7: Medical Timeline Stream Preview */}
      <div className="virexa-card timeline-preview-card">
        <div className="widget-header flex-between">
          <div className="widget-title">
            <History size={18} className="text-cyan" />
            <h3>Medical Timeline Stream</h3>
          </div>
          <button 
            onClick={() => navigate('/timeline')} 
            className="btn-link-action"
          >
            <span>View Complete Timeline</span>
            <ArrowRight size={14} />
          </button>
        </div>

        {recentTimeline.length === 0 ? (
          <div className="widget-empty-state py-4">
            <History size={32} className="text-muted mb-1" />
            <p>No medical events recorded yet. Upload a report to build your timeline.</p>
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
          background: rgba(2, 132, 199, 0.12);
          border: 1px solid rgba(6, 182, 212, 0.4);
          color: #38bdf8;
          font-size: 0.875rem;
          font-weight: 600;
        }

        .dashboard-header-card {
          padding: 24px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
        }

        .user-welcome-box {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .welcome-avatar-icon {
          width: 52px;
          height: 52px;
          border-radius: 50%;
          background: rgba(2, 132, 199, 0.15);
          border: 1px solid rgba(6, 182, 212, 0.4);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .cta-button-group {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .cta-btn {
          padding: 10px 18px;
        }

        .cta-btn-ai {
          padding: 10px 18px;
          background: rgba(2, 132, 199, 0.15);
          border-color: rgba(6, 182, 212, 0.4);
          color: #38bdf8;
        }
        .cta-btn-ai:hover {
          background: rgba(2, 132, 199, 0.25);
        }

        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 16px;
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
          padding: 20px;
        }

        .widget-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 12px;
          border-bottom: 1px solid var(--border-light);
        }

        .widget-title {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .widget-title h3 {
          font-size: 0.95rem;
          font-weight: 700;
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
          color: var(--text-muted);
          font-size: 0.825rem;
        }

        .medicine-item-box {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 12px;
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: var(--radius-sm);
        }

        .med-info {
          display: flex;
          flex-direction: column;
        }

        .med-name {
          font-size: 0.875rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .med-dosage {
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        .refill-tag {
          font-size: 0.725rem;
          color: #fbbf24;
          background: rgba(245, 158, 11, 0.1);
          padding: 3px 8px;
          border-radius: 4px;
        }

        .followup-box {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 12px;
          background: rgba(255, 255, 255, 0.02);
          border-radius: var(--radius-sm);
        }

        .date-highlight-badge {
          width: 54px;
          height: 54px;
          border-radius: var(--radius-sm);
          background: rgba(139, 92, 246, 0.2);
          border: 1px solid rgba(139, 92, 246, 0.4);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }

        .month-name {
          font-size: 0.675rem;
          font-weight: 700;
          color: #c4b5fd;
        }

        .day-number {
          font-size: 1.2rem;
          font-weight: 800;
          color: #ffffff;
          line-height: 1;
        }

        .followup-details h4 {
          font-size: 0.9rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .doc-line {
          font-size: 0.8rem;
          color: #38bdf8;
        }

        .facility-line {
          font-size: 0.75rem;
          color: var(--text-muted);
        }

        .consultation-preview-box {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .doc-header h4 {
          font-size: 0.9rem;
          font-weight: 700;
        }

        .specialty-sub {
          font-size: 0.75rem;
          color: var(--text-muted);
        }

        .diagnosis-pill {
          display: inline-block;
          font-size: 0.775rem;
          color: #2dd4bf;
          background: rgba(13, 148, 136, 0.15);
          padding: 4px 8px;
          border-radius: 4px;
          align-self: flex-start;
        }

        .notes-text {
          font-size: 0.825rem;
          color: var(--text-muted);
          font-style: italic;
        }

        .reminder-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 10px 12px;
          background: rgba(255, 255, 255, 0.02);
          border-radius: var(--radius-sm);
          cursor: pointer;
          transition: all var(--transition-fast);
        }
        .reminder-item:hover {
          background: rgba(255, 255, 255, 0.05);
        }

        .reminder-item.completed {
          opacity: 0.6;
        }
        .reminder-item.completed .rem-title {
          text-decoration: line-through;
        }

        .reminder-text-group {
          display: flex;
          flex-direction: column;
        }

        .rem-title {
          font-size: 0.85rem;
          font-weight: 600;
        }

        .rem-time {
          font-size: 0.725rem;
          color: var(--text-muted);
        }

        .timeline-preview-card {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .btn-link-action {
          display: flex;
          align-items: center;
          gap: 6px;
          background: transparent;
          border: none;
          color: #38bdf8;
          font-size: 0.825rem;
          font-weight: 600;
          cursor: pointer;
        }
        .btn-link-action:hover {
          color: #7dd3fc;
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
          padding: 12px;
          background: rgba(0, 0, 0, 0.25);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
        }

        .event-date-small {
          font-size: 0.725rem;
          color: var(--text-muted);
        }

        .event-title-small {
          font-size: 0.85rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .event-cat-tag {
          font-size: 0.7rem;
          color: #2dd4bf;
        }

        @media (max-width: 1024px) {
          .stats-grid {
            grid-template-columns: repeat(2, 1fr);
          }
          .dashboard-widgets-grid {
            grid-template-columns: 1fr;
          }
          .preview-events-grid {
            grid-template-columns: repeat(2, 1fr);
          }
          .dashboard-header-card {
            flex-direction: column;
            align-items: flex-start;
          }
        }

        @media (max-width: 640px) {
          .stats-grid {
            grid-template-columns: 1fr;
          }
          .preview-events-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
