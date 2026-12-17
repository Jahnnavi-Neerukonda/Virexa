import React from 'react';
import { Heart, Activity, Zap, Scale, TrendingUp, TrendingDown, Minus } from 'lucide-react';

const ICON_MAP = {
  Heart,
  Activity,
  Zap,
  Scale
};

/**
 * Warm, legible StatCard preserving all props (`vital`, `title`, `value`, `unit`, `trend`, etc.).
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
  const statName = vital?.name || vital?.title || name || title || 'Metric';
  const statValue = vital?.value ?? value ?? '--';
  const statUnit = vital?.unit ?? unit ?? '';
  const statTrend = vital?.trend ?? trend ?? 'Not recorded';
  const statStatus = vital?.status ?? status ?? 'normal';
  const statBg = vital?.bg || bg || '#F8E9E2';
  const statColor = vital?.color || color || '#A94E43';
  const statChange = vital?.change || change || '';

  let IconComponent = Activity;
  const rawIcon = vital?.icon || icon;
  if (rawIcon) {
    if (typeof rawIcon === 'function' || typeof rawIcon === 'object') {
      IconComponent = rawIcon;
    } else if (typeof rawIcon === 'string' && ICON_MAP[rawIcon]) {
      IconComponent = ICON_MAP[rawIcon];
    }
  }

  const renderTrendIcon = (t) => {
    const lowerTrend = String(t || '').toLowerCase();
    if (lowerTrend === 'up' || lowerTrend.includes('top') || lowerTrend.includes('normal') || lowerTrend.includes('optimal')) {
      return <TrendingUp size={14} className="text-emerald" aria-hidden="true" />;
    }
    if (lowerTrend === 'down') {
      return <TrendingDown size={14} className="text-cyan" aria-hidden="true" />;
    }
    return <Minus size={14} className="text-muted" aria-hidden="true" />;
  };

  if (!vital && !title && !name && value === undefined) {
    return (
      <div className="stat-card virexa-card placeholder-stat-card">
        <div className="stat-header">
          <span className="stat-name">Metric Unavailable</span>
          <div className="stat-icon-wrapper" style={{ background: '#F3EEE8' }}>
            <Activity size={18} className="text-muted" aria-hidden="true" />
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
        <div className="stat-icon-wrapper" style={{ background: statBg, color: statColor }}>
          <IconComponent size={18} aria-hidden="true" />
        </div>
      </div>

      <div className="stat-body">
        <span className="stat-value">{statValue}</span>
        {statUnit && <span className="stat-unit">{statUnit}</span>}
      </div>

      <div className="stat-footer">
        <div className="stat-status-badge">
          {renderTrendIcon(statTrend)}
          <span>{typeof statTrend === 'string' ? statTrend : statStatus}</span>
        </div>
        {statChange && <span className="stat-change">{statChange}</span>}
      </div>

      <style>{`
        .stat-card {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 18px 20px;
        }
        .placeholder-stat-card {
          opacity: 0.7;
        }
        .stat-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .stat-name {
          font-size: 0.9rem;
          font-weight: 600;
          color: var(--text-secondary);
        }
        .stat-icon-wrapper {
          width: 36px;
          height: 36px;
          border-radius: 10px;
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
          font-size: 1.65rem;
          font-weight: 700;
          color: var(--text-primary);
        }
        .stat-unit {
          font-size: 0.875rem;
          color: var(--text-secondary);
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
          gap: 5px;
          font-size: 0.8rem;
          font-weight: 600;
          color: var(--text-secondary);
        }
        .stat-change {
          font-size: 0.78rem;
          color: var(--text-secondary);
        }
      `}</style>
    </div>
  );
}
