import React from 'react';
import { Heart, Activity, Zap, Scale, TrendingUp, TrendingDown, Minus } from 'lucide-react';

const ICON_MAP = {
  Heart,
  Activity,
  Zap,
  Scale
};

/**
 * StatCard Component with robust null/undefined guards.
 * Accepts either a single `vital` object prop OR individual metric props (title, value, unit, etc.).
 */
export default function StatCard({ 
  vital = null,
  title,
  name,
  value,
  unit,
  trend,
  status,
  icon,
  bg,
  color,
  change
}) {
  // Safe extraction of properties from vital object or direct props
  const statName = vital?.name || vital?.title || name || title || 'Metric';
  const statValue = vital?.value ?? value ?? '--';
  const statUnit = vital?.unit ?? unit ?? '';
  const statTrend = vital?.trend ?? trend ?? 'stable';
  const statStatus = vital?.status ?? status ?? 'normal';
  const statBg = vital?.bg || bg || 'rgba(2, 132, 199, 0.15)';
  const statColor = vital?.color || color || '#38bdf8';
  const statChange = vital?.change || change || '';

  // Determine Icon component with safe fallbacks
  let IconComponent = Activity;
  const rawIcon = vital?.icon || icon;

  if (rawIcon) {
    if (typeof rawIcon === 'function' || typeof rawIcon === 'object') {
      IconComponent = rawIcon;
    } else if (typeof rawIcon === 'string' && ICON_MAP[rawIcon]) {
      IconComponent = ICON_MAP[rawIcon];
    }
  }

  // Helper to render trend icon safely
  const renderTrendIcon = (t) => {
    const lowerTrend = String(t || '').toLowerCase();
    if (lowerTrend === 'up' || lowerTrend.includes('top') || lowerTrend.includes('normal') || lowerTrend.includes('optimal')) {
      return <TrendingUp size={14} className="text-teal" />;
    }
    if (lowerTrend === 'down') {
      return <TrendingDown size={14} className="text-cyan" />;
    }
    return <Minus size={14} className="text-muted" />;
  };

  // Safe fallback placeholder if no valid data is provided at all
  if (!vital && !title && !name && value === undefined) {
    return (
      <div className="stat-card virexa-card placeholder-stat-card">
        <div className="stat-header">
          <span className="stat-name">Metric Unavailable</span>
          <div className="stat-icon-wrapper" style={{ background: 'rgba(255, 255, 255, 0.05)' }}>
            <Activity size={18} className="text-muted" />
          </div>
        </div>
        <div className="stat-body">
          <span className="stat-value">--</span>
        </div>
      </div>
    );
  }

  return (
    <div className="stat-card virexa-card">
      <div className="stat-header">
        <span className="stat-name">{statName}</span>
        <div 
          className="stat-icon-wrapper"
          style={{ background: statBg, color: statColor }}
        >
          <IconComponent size={18} />
        </div>
      </div>

      <div className="stat-body">
        <span className="stat-value">{statValue}</span>
        {statUnit && <span className="stat-unit">{statUnit}</span>}
      </div>

      <div className="stat-footer">
        <div className="stat-status-badge" style={{ color: statColor, borderColor: statBg }}>
          {renderTrendIcon(statTrend)}
          <span>{typeof statTrend === 'string' ? statTrend : statStatus}</span>
        </div>
        {statChange && <span className="stat-change">{statChange}</span>}
      </div>

      <style>{`
        .stat-card {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .placeholder-stat-card {
          opacity: 0.6;
        }

        .stat-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .stat-name {
          font-size: 0.85rem;
          font-weight: 600;
          color: var(--text-secondary);
        }

        .stat-icon-wrapper {
          width: 36px;
          height: 36px;
          border-radius: var(--radius-sm);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .stat-body {
          display: flex;
          align-items: baseline;
          gap: 6px;
        }

        .stat-value {
          font-size: 1.8rem;
          font-weight: 800;
          color: var(--text-primary);
          letter-spacing: -0.03em;
        }

        .stat-unit {
          font-size: 0.85rem;
          color: var(--text-muted);
          font-weight: 500;
        }

        .stat-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-top: 8px;
          border-top: 1px solid var(--border-light);
        }

        .stat-status-badge {
          display: flex;
          align-items: center;
          gap: 4px;
          font-size: 0.75rem;
          font-weight: 600;
        }

        .stat-change {
          font-size: 0.725rem;
          color: var(--text-muted);
        }
      `}</style>
    </div>
  );
}
