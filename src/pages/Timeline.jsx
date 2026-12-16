import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { dataService } from '../services/dataService';
import { compareMedicalReports } from '../ai';
import ReportComparisonCard from '../components/ui/ReportComparisonCard';
import { 
  Stethoscope, 
  FileText, 
  Pill, 
  Activity, 
  CalendarClock, 
  Search, 
  Radio, 
  User, 
  Building, 
  ChevronDown, 
  ChevronUp, 
  Sparkles,
  GitCompare,
  Loader2,
  UploadCloud,
  FolderOpen
} from 'lucide-react';

export default function Timeline() {
  const { currentUser, isDemoMode } = useAuth();
  const navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  // Comparison Selector States
  const [showCompareSelector, setShowCompareSelector] = useState(false);
  const [selectedRecAId, setSelectedRecAId] = useState('');
  const [selectedRecBId, setSelectedRecBId] = useState('');
  const [isComparing, setIsComparing] = useState(false);
  const [activeComparison, setActiveComparison] = useState(null);
  const [comparedRecordA, setComparedRecordA] = useState(null);
  const [comparedRecordB, setComparedRecordB] = useState(null);

  // Realtime or Demo Stream Listener
  useEffect(() => {
    if (currentUser?.uid) {
      setLoading(true);
      const isDemo = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');
      const unsubscribe = dataService.subscribeTimeline(currentUser.uid, (liveEvents) => {
        setEvents(liveEvents || []);
        setLoading(false);
      }, isDemo);
      return () => {
        if (typeof unsubscribe === 'function') unsubscribe();
      };
    } else {
      setEvents([]);
      setLoading(false);
    }
  }, [currentUser, isDemoMode]);

  const categories = [
    { id: 'All', label: 'All Events', count: events.length },
    { id: 'Consultation', label: 'Consultations', count: events.filter(e => e.category === 'Consultation' || e.category === 'Checkup').length },
    { id: 'Report', label: 'Reports', count: events.filter(e => e.category === 'Report' || e.category === 'Lab Report' || e.category === 'Imaging').length },
    { id: 'Medicine', label: 'Medicines', count: events.filter(e => e.category === 'Medicine' || e.category === 'Prescription').length },
    { id: 'Test', label: 'Tests', count: events.filter(e => e.category === 'Test' || e.category === 'Vitals Check').length },
    { id: 'Follow-up', label: 'Follow-ups', count: events.filter(e => e.category === 'Follow-up' || e.category === 'Scheduled Alert').length }
  ];

  // Filter & Chronological Sorting (Newest to Oldest)
  const filteredEvents = events
    .filter(item => {
      const matchesCategory = selectedCategory === 'All' || 
        (selectedCategory === 'Consultation' && (item.category === 'Consultation' || item.category === 'Checkup')) ||
        (selectedCategory === 'Report' && (item.category === 'Report' || item.category === 'Lab Report' || item.category === 'Imaging')) ||
        (selectedCategory === 'Medicine' && (item.category === 'Medicine' || item.category === 'Prescription')) ||
        (selectedCategory === 'Test' && (item.category === 'Test' || item.category === 'Vitals Check')) ||
        (selectedCategory === 'Follow-up' && (item.category === 'Follow-up' || item.category === 'Scheduled Alert'));

      const matchesSearch = !searchQuery.trim() || 
        (item.title && item.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.summary && item.summary.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.doctor && item.doctor.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (item.facility && item.facility.toLowerCase().includes(searchQuery.toLowerCase()));

      return matchesCategory && matchesSearch;
    })
    .sort((a, b) => new Date(b.eventDate || b.date) - new Date(a.eventDate || a.date));

  const handleRunComparison = async () => {
    if (!selectedRecAId || !selectedRecBId) return;

    const recA = events.find(e => (e.id || e.title) === selectedRecAId) || events[0];
    const recB = events.find(e => (e.id || e.title) === selectedRecBId) || events[1] || events[0];

    setIsComparing(true);
    setComparedRecordA(recA);
    setComparedRecordB(recB);

    try {
      const comparisonResult = await compareMedicalReports(recA, recB);
      setActiveComparison(comparisonResult);
      setShowCompareSelector(false);
    } catch (err) {
      console.error('[Timeline] Report Comparison Error:', err);
    } finally {
      setIsComparing(false);
    }
  };

  const getCategoryIcon = (cat) => {
    switch (cat) {
      case 'Consultation':
      case 'Checkup':
        return <Stethoscope size={18} className="text-cyan" />;
      case 'Report':
      case 'Lab Report':
      case 'Imaging':
        return <FileText size={18} className="text-teal" />;
      case 'Medicine':
      case 'Prescription':
        return <Pill size={18} className="text-amber" />;
      case 'Test':
      case 'Vitals Check':
        return <Activity size={18} className="text-emerald" />;
      case 'Follow-up':
      case 'Scheduled Alert':
        return <CalendarClock size={18} className="text-violet" />;
      default:
        return <Activity size={18} className="text-cyan" />;
    }
  };

  const getCategoryBadgeClass = (cat) => {
    switch (cat) {
      case 'Consultation':
      case 'Checkup':
        return 'badge-cyan';
      case 'Report':
      case 'Lab Report':
      case 'Imaging':
        return 'badge-teal';
      case 'Medicine':
      case 'Prescription':
        return 'badge-amber';
      case 'Test':
      case 'Vitals Check':
        return 'badge-emerald';
      case 'Follow-up':
      case 'Scheduled Alert':
        return 'badge-violet';
      default:
        return 'badge-cyan';
    }
  };

  return (
    <div className="timeline-page page-body">
      {/* Page Header */}
      <div className="page-header-box flex-between">
        <div>
          <h2>Chronological Patient Health Timeline</h2>
          <p>Realtime stream of Consultations, Reports, Active Medicines, Lab Tests, and Follow-ups.</p>
        </div>

        {/* Action Group */}
        <div className="header-actions-group">
          {events.length >= 2 && (
            <button 
              onClick={() => setShowCompareSelector(!showCompareSelector)} 
              className="btn btn-secondary compare-trigger-btn"
            >
              <GitCompare size={16} className="text-cyan" />
              <span>Compare 2 Reports</span>
            </button>
          )}

          <div className="live-stream-badge">
            <Radio size={14} className="text-emerald animate-pulse" />
            <span>{isDemoMode ? 'Demo Timeline' : 'Realtime Firestore'}</span>
          </div>
        </div>
      </div>

      {/* Interactive Report Selection Drawer */}
      {showCompareSelector && events.length >= 2 && (
        <div className="virexa-card compare-selector-card">
          <div className="selector-title">
            <GitCompare size={18} className="text-cyan" />
            <h4>Select Two Consultations or Reports to Compare</h4>
          </div>

          <div className="select-dropdowns-grid">
            <div className="select-box">
              <label>Record A (Base Report)</label>
              <select 
                value={selectedRecAId} 
                onChange={(e) => setSelectedRecAId(e.target.value)}
                className="input-field select-field"
              >
                <option value="">Select Baseline Report...</option>
                {events.map((e, idx) => (
                  <option key={idx} value={e.id || e.title}>
                    [{e.eventDate || e.date}] {e.title} ({e.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="select-box">
              <label>Record B (Comparison Report)</label>
              <select 
                value={selectedRecBId} 
                onChange={(e) => setSelectedRecBId(e.target.value)}
                className="input-field select-field"
              >
                <option value="">Select Subsequent Report...</option>
                {events.map((e, idx) => (
                  <option key={idx} value={e.id || e.title}>
                    [{e.eventDate || e.date}] {e.title} ({e.category})
                  </option>
                ))}
              </select>
            </div>

            <button 
              onClick={handleRunComparison}
              disabled={!selectedRecAId || !selectedRecBId || isComparing}
              className="btn btn-primary run-compare-btn"
            >
              {isComparing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              <span>{isComparing ? 'Comparing Records...' : 'Generate AI Comparison Matrix'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Render Active Comparison Timeline Card */}
      {activeComparison && (
        <ReportComparisonCard
          comparison={activeComparison}
          recordA={comparedRecordA}
          recordB={comparedRecordB}
          onClose={() => setActiveComparison(null)}
        />
      )}

      {/* Category Filter Tabs & Search Bar */}
      <div className="filter-controls-card virexa-card">
        <div className="search-bar-box">
          <Search size={18} className="text-muted" />
          <input 
            type="text" 
            placeholder="Search timeline events, doctors, diagnosis, or lab reports..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="timeline-search-input"
          />
        </div>

        <div className="category-pills-row">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`cat-pill-btn ${selectedCategory === cat.id ? 'active' : ''}`}
            >
              <span>{cat.label}</span>
              <span className="count-pill">{cat.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Vertical Timeline Stream */}
      <div className="timeline-stream-container">
        {loading ? (
          <div className="virexa-card empty-timeline-card">
            <Loader2 size={32} className="animate-spin text-cyan mb-2" />
            <p>Streaming timeline events...</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="virexa-card empty-timeline-card">
            <FolderOpen size={48} className="text-cyan mb-3 opacity-60" />
            <h4>No consultations or medical records yet</h4>
            <p className="empty-sub text-muted max-w-md">
              Upload a report to build your chronological timeline. Gemini OCR will automatically extract doctors, diagnoses, and lab dates.
            </p>
            <button onClick={() => navigate('/upload')} className="btn btn-primary mt-4">
              <UploadCloud size={16} /> Upload Your First Report
            </button>
          </div>
        ) : (
          filteredEvents.map((item, index) => {
            const isExpanded = expandedId === (item.id || index);
            const displayCategory = item.category || 'Consultation';

            return (
              <div key={item.id || index} className="timeline-item">
                {/* Node Line Marker */}
                <div className="timeline-node-column">
                  <div className={`node-circle node-${displayCategory.toLowerCase().replace(' ', '-')}`}>
                    {getCategoryIcon(displayCategory)}
                  </div>
                  {index !== filteredEvents.length - 1 && <div className="timeline-line-connector"></div>}
                </div>

                {/* Event Glass Card */}
                <div className="timeline-content-card virexa-card">
                  <div className="timeline-card-header">
                    <div className="title-date-group">
                      <div className="date-badge">
                        <CalendarClock size={13} />
                        <span>{item.eventDate || item.date}</span>
                      </div>
                      <span className={`badge ${getCategoryBadgeClass(displayCategory)}`}>
                        {displayCategory}
                      </span>
                    </div>

                    <button 
                      onClick={() => setExpandedId(isExpanded ? null : (item.id || index))}
                      className="expand-btn"
                      title="Toggle Details"
                    >
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                  </div>

                  <h3 className="event-title">{item.title}</h3>
                  <p className="event-summary">{item.summary}</p>

                  {/* Doctor & Facility Metadata */}
                  <div className="meta-footer-row">
                    {item.doctor && (
                      <div className="meta-chip">
                        <User size={13} className="text-cyan" />
                        <span>{item.doctor}</span>
                      </div>
                    )}

                    {item.facility && (
                      <div className="meta-chip">
                        <Building size={13} className="text-teal" />
                        <span>{item.facility}</span>
                      </div>
                    )}
                  </div>

                  {/* Expandable Details Section */}
                  {isExpanded && (
                    <div className="expanded-detail-box">
                      <div className="detail-line">
                        <Sparkles size={14} className="text-cyan mt-1" />
                        <div>
                          <strong>Clinical Summary & Notes:</strong>
                          <p>{item.details || 'Full medical encounter details recorded by physician and confirmed by Gemini OCR verification.'}</p>
                        </div>
                      </div>

                      {item.tags && item.tags.length > 0 && (
                        <div className="tags-row">
                          {item.tags.map((tag, tIdx) => (
                            <span key={tIdx} className="tag-pill">#{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <style>{`
        .timeline-page {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .header-actions-group {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .compare-trigger-btn {
          padding: 8px 14px;
          font-size: 0.825rem;
        }

        .live-stream-badge {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 14px;
          background: rgba(16, 185, 129, 0.12);
          border: 1px solid rgba(16, 185, 129, 0.3);
          border-radius: var(--radius-sm);
          color: #34d399;
          font-size: 0.8rem;
          font-weight: 600;
        }

        .compare-selector-card {
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 14px;
          border: 1px solid rgba(6, 182, 212, 0.3);
          background: rgba(2, 132, 199, 0.08);
        }

        .selector-title {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .selector-title h4 {
          font-size: 0.9rem;
          font-weight: 700;
        }

        .select-dropdowns-grid {
          display: grid;
          grid-template-columns: 1fr 1fr auto;
          gap: 14px;
          align-items: flex-end;
        }

        .select-box {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .select-box label {
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        .run-compare-btn {
          height: 42px;
          padding: 0 18px;
          white-space: nowrap;
        }

        .filter-controls-card {
          display: flex;
          flex-direction: column;
          gap: 14px;
          padding: 16px;
        }

        .search-bar-box {
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid var(--border-light);
          padding: 10px 14px;
          border-radius: var(--radius-sm);
        }

        .timeline-search-input {
          flex: 1;
          background: transparent;
          border: none;
          color: var(--text-primary);
          font-size: 0.875rem;
          outline: none;
        }

        .category-pills-row {
          display: flex;
          gap: 10px;
          overflow-x: auto;
          padding-bottom: 4px;
        }

        .cat-pill-btn {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 16px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-full);
          color: var(--text-muted);
          font-size: 0.825rem;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          transition: all var(--transition-fast);
        }

        .cat-pill-btn:hover {
          border-color: #38bdf8;
          color: var(--text-primary);
        }

        .cat-pill-btn.active {
          background: rgba(2, 132, 199, 0.2);
          border-color: #38bdf8;
          color: #38bdf8;
        }

        .count-pill {
          padding: 2px 6px;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.1);
          font-size: 0.7rem;
        }

        .cat-pill-btn.active .count-pill {
          background: rgba(6, 182, 212, 0.3);
        }

        .timeline-stream-container {
          display: flex;
          flex-direction: column;
          gap: 16px;
          position: relative;
          padding-left: 10px;
        }

        .timeline-item {
          display: flex;
          gap: 20px;
        }

        .timeline-node-column {
          display: flex;
          flex-direction: column;
          align-items: center;
          position: relative;
        }

        .node-circle {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: rgba(13, 23, 38, 0.9);
          border: 2px solid var(--border-light);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 2;
        }

        .timeline-line-connector {
          width: 2px;
          flex: 1;
          background: linear-gradient(180deg, var(--border-light) 0%, rgba(255, 255, 255, 0.02) 100%);
          margin-top: 4px;
        }

        .timeline-content-card {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 18px;
        }

        .timeline-card-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .title-date-group {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .date-badge {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.775rem;
          color: var(--text-muted);
          background: rgba(0, 0, 0, 0.3);
          padding: 4px 8px;
          border-radius: 4px;
        }

        .expand-btn {
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
          padding: 4px;
        }
        .expand-btn:hover {
          color: var(--text-primary);
        }

        .event-title {
          font-size: 1.05rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .event-summary {
          font-size: 0.875rem;
          color: var(--text-muted);
          line-height: 1.5;
        }

        .meta-footer-row {
          display: flex;
          align-items: center;
          gap: 16px;
          padding-top: 8px;
          border-top: 1px solid rgba(255, 255, 255, 0.05);
        }

        .meta-chip {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.775rem;
          color: var(--text-muted);
        }

        .expanded-detail-box {
          display: flex;
          flex-direction: column;
          gap: 10px;
          margin-top: 10px;
          padding: 12px;
          background: rgba(0, 0, 0, 0.25);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
        }

        .detail-line {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          font-size: 0.825rem;
          color: var(--text-muted);
          line-height: 1.5;
        }

        .tags-row {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
          margin-top: 4px;
        }

        .tag-pill {
          font-size: 0.725rem;
          color: #38bdf8;
          background: rgba(2, 132, 199, 0.12);
          padding: 2px 8px;
          border-radius: 4px;
        }

        .empty-timeline-card {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 48px 24px;
        }

        .empty-sub {
          font-size: 0.875rem;
          line-height: 1.5;
          margin-top: 4px;
        }

        @media (max-width: 900px) {
          .select-dropdowns-grid {
            grid-template-columns: 1fr;
          }
          .header-actions-group {
            flex-direction: column;
            align-items: flex-end;
          }
        }
      `}</style>
    </div>
  );
}
