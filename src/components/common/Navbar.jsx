import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { getGeminiModelDisplayName } from '../../ai';
import { Sparkles, Bell, ShieldCheck, LogIn } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export default function Navbar() {
  const { currentUser, isDemoMode } = useAuth();
  const location = useLocation();

  const getPageTitle = (pathname) => {
    switch (pathname) {
      case '/': return 'Health Overview';
      case '/dashboard': return 'Health Dashboard';
      case '/upload': return 'Upload Medical Records';
      case '/timeline': return 'Medical History Timeline';
      case '/ask-healthpilot': return 'Ask HealthPilot AI';
      case '/profile': return 'Patient Profile & Settings';
      case '/login': return 'Authentication Portal';
      default: return 'Healthcare Portal';
    }
  };

  return (
    <header className="navbar-container">
      <div className="navbar-left">
        <h1 className="page-title">{getPageTitle(location.pathname)}</h1>
        <div className="security-badge">
          <ShieldCheck size={14} className="text-teal" />
          <span>HIPAA Secure & Encrypted</span>
        </div>
      </div>

      <div className="navbar-right">
        {/* Gemini AI Status Quick Pill */}
        <Link to="/ask-healthpilot" className="ai-pill">
          <Sparkles size={16} className="text-cyan animate-pulse" />
          <span>{getGeminiModelDisplayName()} Active</span>
        </Link>

        {/* Notifications */}
        <button className="icon-btn" title="Notifications">
          <Bell size={18} />
          <span className="notification-dot"></span>
        </button>

        {/* User Account Info */}
        <div className="user-profile-widget">
          {currentUser ? (
            <div className="user-info-box">
              <img 
                src={currentUser.photoURL || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200'} 
                alt={currentUser.displayName || 'Jahnavi'} 
                className="user-avatar"
              />
              <div className="user-details-text">
                <span className="user-name">{currentUser.displayName || 'Jahnavi'}</span>
                <span className="user-status">{isDemoMode ? 'Demo Mode (Jahnavi)' : 'Firebase Auth Active'}</span>
              </div>
            </div>
          ) : (
            <Link to="/login" className="btn btn-secondary text-xs">
              <LogIn size={14} />
              <span>Sign In</span>
            </Link>
          )}
        </div>
      </div>

      <style>{`
        .navbar-container {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 16px 32px;
          background: rgba(9, 13, 22, 0.7);
          backdrop-filter: blur(12px);
          border-bottom: 1px solid var(--border-light);
          position: sticky;
          top: 0;
          z-index: 40;
        }

        .navbar-left {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .page-title {
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--text-primary);
        }

        .security-badge {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          background: rgba(13, 148, 136, 0.1);
          border: 1px solid rgba(13, 148, 136, 0.2);
          border-radius: var(--radius-full);
          font-size: 0.75rem;
          color: var(--text-secondary);
        }

        .navbar-right {
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .ai-pill {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 14px;
          background: linear-gradient(135deg, rgba(2, 132, 199, 0.15), rgba(6, 182, 212, 0.15));
          border: 1px solid rgba(6, 182, 212, 0.3);
          border-radius: var(--radius-full);
          color: #38bdf8;
          font-size: 0.825rem;
          font-weight: 600;
          text-decoration: none;
          transition: all var(--transition-fast);
        }
        .ai-pill:hover {
          border-color: rgba(6, 182, 212, 0.6);
          box-shadow: 0 0 16px rgba(6, 182, 212, 0.25);
        }

        .icon-btn {
          position: relative;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid var(--border-light);
          color: var(--text-secondary);
          width: 38px;
          height: 38px;
          border-radius: var(--radius-sm);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }
        .icon-btn:hover {
          color: var(--text-primary);
          background: rgba(255, 255, 255, 0.1);
        }

        .notification-dot {
          position: absolute;
          top: 8px;
          right: 8px;
          width: 8px;
          height: 8px;
          background: var(--teal);
          border-radius: 50%;
        }

        .user-profile-widget {
          display: flex;
          align-items: center;
        }

        .user-info-box {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 4px 10px 4px 4px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-full);
        }

        .user-avatar {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          object-fit: cover;
          border: 1.5px solid var(--teal);
        }

        .user-details-text {
          display: flex;
          flex-direction: column;
          line-height: 1.2;
        }

        .user-name {
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--text-primary);
        }

        .user-status {
          font-size: 0.7rem;
          color: var(--text-muted);
        }

        @media (max-width: 768px) {
          .security-badge, .user-details-text {
            display: none;
          }
          .navbar-container {
            padding: 12px 16px;
          }
        }
      `}</style>
    </header>
  );
}
