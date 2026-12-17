import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  FileText,
  Clock,
  MessageCircleHeart,
  User,
  LogIn,
  LogOut,
  ShieldCheck,
  Mic
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function Sidebar() {
  const { isLoggedIn, isDemoMode, currentUser, logout } = useAuth();

  const navItems = [
    { path: '/', label: 'Home', icon: Home },
    { path: '/upload', label: 'My Records', icon: FileText },
    { path: '/timeline', label: 'History', icon: Clock },
    { path: '/consultations', label: 'Visit Notes', icon: Mic },
    { path: '/ask-healthpilot', label: 'HealthPilot', icon: MessageCircleHeart, badge: 'Helper' },
    { path: '/profile', label: 'My Profile', icon: User }
  ];

  if (!isLoggedIn) {
    navItems.push({ path: '/login', label: 'Sign In', icon: LogIn });
  }

  return (
    <aside className="sidebar-container" aria-label="Main navigation">
      {/* Warm Brand Header */}
      <div className="brand-box">
        <div className="brand-logo-mark" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <rect width="24" height="24" rx="7" fill="#F8E9E2" />
            <path d="M12 6.5V17.5M6.5 12H17.5" stroke="#C95D52" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="17.5" cy="6.5" r="2.2" fill="#829B82" />
          </svg>
        </div>
        <div className="brand-text-wrapper">
          <span className="brand-title">Virexa</span>
          <span className="brand-subtitle">Healthcare made easier to understand</span>
        </div>
      </div>

      {/* Navigation List */}
      <nav className="nav-menu">
        <div className="nav-section-label">CARE MENU</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={19} className="nav-icon" aria-hidden="true" />
              <span className="nav-label">{item.label}</span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Compact User & Privacy Footer */}
      <div className="sidebar-footer">
        <div className="ai-status-card">
          <div className="ai-card-title">
            <ShieldCheck size={15} className="text-emerald" aria-hidden="true" />
            <span>{isDemoMode ? 'Demo Workspace' : currentUser ? 'Private Account' : 'Guest View'}</span>
          </div>
          <p className="ai-card-desc">
            {isDemoMode
              ? 'Exploring sample data for Jahnavi'
              : currentUser?.displayName || 'Your records stay private to your account.'}
          </p>
        </div>

        {isLoggedIn && (
          <button type="button" onClick={logout} className="logout-btn">
            <LogOut size={16} aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        )}
      </div>

      <style>{`
        .sidebar-container {
          width: 268px;
          background: var(--cream);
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
          padding: 4px 10px 20px;
          border-bottom: 1px solid var(--border-light);
          margin-bottom: 18px;
        }

        .brand-logo-mark {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .brand-title {
          font-size: 1.35rem;
          font-weight: 700;
          color: var(--text-primary);
          display: block;
          line-height: 1.15;
        }

        .brand-subtitle {
          font-size: 0.75rem;
          color: var(--text-secondary);
          display: block;
          line-height: 1.3;
          margin-top: 2px;
        }

        .nav-menu {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1;
        }

        .nav-section-label {
          font-size: 0.72rem;
          font-weight: 700;
          color: var(--text-secondary);
          letter-spacing: 0.06em;
          padding: 6px 12px 4px;
        }

        .nav-link {
          display: flex;
          align-items: center;
          gap: 12px;
          min-height: 44px;
          padding: 10px 14px;
          border-radius: var(--radius-sm);
          color: var(--text-primary);
          text-decoration: none;
          font-weight: 500;
          font-size: 0.96rem;
          border: 1px solid transparent;
          transition: background-color var(--transition-fast), border-color var(--transition-fast), color var(--transition-fast);
        }

        .nav-link:hover {
          background: var(--peach-pale);
        }

        .nav-link.active {
          color: var(--white);
          background: var(--primary);
          border-color: var(--primary-hover);
          font-weight: 600;
        }

        .nav-icon {
          color: var(--text-secondary);
          flex-shrink: 0;
        }

        .nav-link.active .nav-icon {
          color: var(--white);
        }

        .nav-badge {
          margin-left: auto;
          background: var(--mint);
          color: #35543A;
          font-size: 0.72rem;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 6px;
        }

        .nav-link.active .nav-badge {
          background: rgba(255, 255, 255, 0.22);
          color: var(--white);
        }

        .sidebar-footer {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding-top: 16px;
          border-top: 1px solid var(--border-light);
        }

        .ai-status-card {
          background: var(--white);
          border: 1px solid var(--border-light);
          padding: 12px;
          border-radius: var(--radius-sm);
        }

        .ai-card-title {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.85rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .ai-card-desc {
          font-size: 0.78rem;
          color: var(--text-secondary);
          margin-top: 3px;
          line-height: 1.4;
        }

        .logout-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          width: 100%;
          min-height: 44px;
          padding: 10px;
          background: var(--white);
          border: 1px solid var(--border-light);
          color: var(--primary-hover);
          border-radius: var(--radius-sm);
          font-size: 0.9rem;
          font-weight: 600;
          cursor: pointer;
          transition: background-color var(--transition-fast), border-color var(--transition-fast);
        }

        .logout-btn:hover {
          background: #FDECEB;
          border-color: #E5A49D;
        }

        @media (max-width: 768px) {
          .sidebar-container {
            width: 100%;
            height: auto;
            position: relative;
            padding: 12px 14px;
            border-right: none;
            border-bottom: 1px solid var(--border-light);
          }
          .brand-box {
            margin-bottom: 10px;
            padding-bottom: 10px;
          }
          .nav-section-label,
          .sidebar-footer {
            display: none;
          }
          .nav-menu {
            flex-direction: row;
            overflow-x: auto;
            gap: 8px;
            padding-bottom: 4px;
          }
          .nav-link {
            padding: 8px 14px;
            white-space: nowrap;
            font-size: 0.9rem;
          }
        }
      `}</style>
    </aside>
  );
}
