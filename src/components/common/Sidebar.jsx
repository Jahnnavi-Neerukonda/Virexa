import React from 'react';
import { NavLink } from 'react-router-dom';
import { 
  LayoutDashboard, 
  UploadCloud, 
  Clock, 
  Bot, 
  User, 
  LogIn, 
  LogOut, 
  Activity, 
  Heart,
  FileText
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function Sidebar() {
  const { isLoggedIn, logout } = useAuth();

  const navItems = [
    { path: '/', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/upload', label: 'Upload Records', icon: UploadCloud },
    { path: '/timeline', label: 'Timeline', icon: Clock },
    { path: '/ask-healthpilot', label: 'Ask HealthPilot', icon: Bot, badge: 'AI' },
    { path: '/profile', label: 'Profile', icon: User },
    { path: '/login', label: 'Login', icon: LogIn }
  ];

  return (
    <aside className="sidebar-container">
      {/* Brand Header */}
      <div className="brand-box">
        <div className="brand-logo-icon">
          <Activity size={22} className="text-teal" />
        </div>
        <div className="brand-text-wrapper">
          <span className="brand-title font-display">Virexa</span>
          <span className="brand-subtitle">AI Health Ecosystem</span>
        </div>
      </div>

      {/* Navigation List */}
      <nav className="nav-menu">
        <div className="nav-section-label">MAIN NAVIGATION</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => 
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <Icon size={19} className="nav-icon" />
              <span className="nav-label">{item.label}</span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer Banner & Auth Action */}
      <div className="sidebar-footer">
        <div className="ai-status-card">
          <div className="ai-card-title">
            <Heart size={14} className="text-danger" />
            <span>Health Vitals Sync</span>
          </div>
          <p className="ai-card-desc">Firebase Firestore connected</p>
        </div>

        {isLoggedIn && (
          <button onClick={logout} className="logout-btn">
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        )}
      </div>

      <style>{`
        .sidebar-container {
          width: 260px;
          background: rgba(12, 18, 30, 0.95);
          backdrop-filter: blur(20px);
          border-right: 1px solid var(--border-light);
          display: flex;
          flex-direction: column;
          padding: 24px 16px;
          height: 100vh;
          position: sticky;
          top: 0;
          z-index: 50;
        }

        .brand-box {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 8px 12px 24px;
          border-bottom: 1px solid var(--border-light);
          margin-bottom: 20px;
        }

        .brand-logo-icon {
          width: 40px;
          height: 40px;
          border-radius: var(--radius-md);
          background: linear-gradient(135deg, rgba(2, 132, 199, 0.2), rgba(13, 148, 136, 0.3));
          border: 1px solid rgba(13, 148, 136, 0.4);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 0 16px rgba(13, 148, 136, 0.2);
        }

        .brand-title {
          font-size: 1.4rem;
          font-weight: 800;
          letter-spacing: -0.02em;
          background: linear-gradient(135deg, #f8fafc 0%, #38bdf8 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .brand-subtitle {
          font-size: 0.725rem;
          color: var(--text-muted);
          display: block;
        }

        .nav-menu {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1;
        }

        .nav-section-label {
          font-size: 0.675rem;
          font-weight: 700;
          color: var(--text-muted);
          letter-spacing: 0.08em;
          padding: 8px 12px 4px;
        }

        .nav-link {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 11px 14px;
          border-radius: var(--radius-md);
          color: var(--text-secondary);
          text-decoration: none;
          font-weight: 500;
          font-size: 0.925rem;
          transition: all var(--transition-fast);
        }

        .nav-link:hover {
          color: var(--text-primary);
          background: rgba(255, 255, 255, 0.05);
        }

        .nav-link.active {
          color: #ffffff;
          background: linear-gradient(135deg, rgba(2, 132, 199, 0.25), rgba(13, 148, 136, 0.2));
          border: 1px solid rgba(14, 165, 233, 0.3);
          font-weight: 600;
        }

        .nav-icon {
          color: var(--text-muted);
          transition: color var(--transition-fast);
        }

        .nav-link.active .nav-icon {
          color: #38bdf8;
        }

        .nav-badge {
          margin-left: auto;
          background: linear-gradient(135deg, #0284c7, #0d9488);
          color: #ffffff;
          font-size: 0.65rem;
          font-weight: 700;
          padding: 2px 7px;
          border-radius: var(--radius-full);
        }

        .sidebar-footer {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding-top: 16px;
          border-top: 1px solid var(--border-light);
        }

        .ai-status-card {
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid var(--border-light);
          padding: 12px;
          border-radius: var(--radius-md);
        }

        .ai-card-title {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.8rem;
          font-weight: 600;
          color: var(--text-primary);
        }

        .ai-card-desc {
          font-size: 0.725rem;
          color: var(--text-muted);
          margin-top: 4px;
        }

        .logout-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          width: 100%;
          padding: 9px;
          background: rgba(239, 68, 68, 0.1);
          border: 1px solid rgba(239, 68, 68, 0.25);
          color: #f87171;
          border-radius: var(--radius-sm);
          font-size: 0.85rem;
          font-weight: 600;
          cursor: pointer;
          transition: all var(--transition-fast);
        }

        .logout-btn:hover {
          background: rgba(239, 68, 68, 0.2);
          color: #ef4444;
        }

        @media (max-width: 768px) {
          .sidebar-container {
            width: 100%;
            height: auto;
            position: relative;
            padding: 12px 16px;
          }
          .brand-box {
            margin-bottom: 12px;
            padding-bottom: 12px;
          }
          .nav-menu {
            flex-direction: row;
            overflow-x: auto;
            padding-bottom: 8px;
          }
          .nav-link {
            padding: 8px 12px;
            white-space: nowrap;
          }
          .sidebar-footer {
            display: none;
          }
        }
      `}</style>
    </aside>
  );
}
