import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { ShieldCheck, LogIn, MessageCircleHeart, User } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export default function Navbar() {
  const { currentUser, isDemoMode } = useAuth();
  const location = useLocation();

  const getPageTitle = (pathname) => {
    switch (pathname) {
      case '/':
      case '/dashboard':
        return 'Home';
      case '/upload':
        return 'My Medical Records';
      case '/timeline':
        return 'Health History';
      case '/consultations':
        return 'Consultation Notes';
      case '/ask-healthpilot':
        return 'HealthPilot Assistant';
      case '/profile':
        return 'My Profile & Settings';
      case '/login':
        return 'Sign In to Virexa';
      default:
        return 'Virexa Health';
    }
  };

  return (
    <header className="navbar-container">
      <div className="navbar-left">
        <h1 className="page-title">{getPageTitle(location.pathname)}</h1>
        <span className="security-badge">
          <ShieldCheck size={14} className="text-emerald" aria-hidden="true" />
          <span>Private Records</span>
        </span>
      </div>

      <div className="navbar-right">
        <Link to="/ask-healthpilot" className="helper-pill">
          <MessageCircleHeart size={16} aria-hidden="true" />
          <span>Ask HealthPilot</span>
        </Link>

        <div className="user-profile-widget">
          {currentUser ? (
            <Link to="/profile" className="user-info-box" aria-label="View my profile">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || 'Profile'}
                  className="user-avatar"
                />
              ) : (
                <div className="user-avatar-fallback" aria-hidden="true">
                  <User size={16} />
                </div>
              )}
              <div className="user-details-text">
                <span className="user-name">{currentUser.displayName || 'Patient'}</span>
                <span className="user-status">{isDemoMode ? 'Sample Demo' : 'Signed In'}</span>
              </div>
            </Link>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">
              <LogIn size={15} aria-hidden="true" />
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
          padding: 14px 32px;
          background: rgba(255, 248, 240, 0.94);
          border-bottom: 1px solid var(--border-light);
          position: sticky;
          top: 0;
          z-index: 40;
          gap: 12px;
        }

        .navbar-left {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }

        .page-title {
          font-size: 1.25rem;
          font-weight: 700;
          color: var(--text-primary);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .security-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          background: var(--mint);
          border: 1px solid #B7D3C2;
          border-radius: 8px;
          font-size: 0.78rem;
          font-weight: 600;
          color: #35543A;
        }

        .navbar-right {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-shrink: 0;
        }

        .helper-pill {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          min-height: 40px;
          padding: 7px 14px;
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          border-radius: var(--radius-sm);
          color: var(--primary-hover);
          font-size: 0.875rem;
          font-weight: 600;
          text-decoration: none;
          transition: background-color var(--transition-fast);
        }

        .helper-pill:hover {
          background: var(--peach);
          color: var(--text-primary);
        }

        .user-info-box {
          display: flex;
          align-items: center;
          gap: 10px;
          min-height: 42px;
          padding: 4px 12px 4px 6px;
          background: var(--white);
          border: 1px solid var(--border-light);
          border-radius: var(--radius-sm);
          text-decoration: none;
        }

        .user-info-box:hover {
          border-color: var(--peach);
        }

        .user-avatar {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          object-fit: cover;
        }

        .user-avatar-fallback {
          width: 32px;
          height: 32px;
          border-radius: 8px;
          background: var(--mint);
          color: #35543A;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .user-details-text {
          display: flex;
          flex-direction: column;
          line-height: 1.25;
        }

        .user-name {
          font-size: 0.875rem;
          font-weight: 600;
          color: var(--text-primary);
        }

        .user-status {
          font-size: 0.74rem;
          color: var(--text-secondary);
        }

        @media (max-width: 768px) {
          .security-badge,
          .user-details-text,
          .helper-pill span {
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
