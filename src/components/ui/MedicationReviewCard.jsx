import React, { useState } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Pill,
  Stethoscope,
  Volume2,
  Square
} from 'lucide-react';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../../utils/speech';

export default function MedicationReviewCard({ review }) {
  const [expanded, setExpanded] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  if (!review) return null;

  const badgeConfig =
    review.overallStatus === 'NO_ISSUES_FOUND'
      ? { label: 'NO CONFLICTS FOUND', cls: 'fg-badge-yes', Icon: CheckCircle2 }
      : review.overallStatus === 'INSUFFICIENT_RECORDS'
      ? { label: 'NO MEDICATION RECORDS', cls: 'fg-badge-review', Icon: AlertTriangle }
      : { label: 'REVIEW RECOMMENDED', cls: 'fg-badge-review', Icon: ShieldAlert };

  const StatusIcon = badgeConfig.Icon;
  const canSpeak = isSpeechSynthesisSupported();

  const toggleSpeak = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const text = `${badgeConfig.label}. ${review.shortSummary}. ${review.disclaimer}`;
    setSpeaking(true);
    speakText(text, { onEnd: () => setSpeaking(false) });
  };

  return (
    <div className="food-guidance-card med-review-card" role="region" aria-label="Medication Safety Review">
      <div className="fg-top-row" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`fg-verdict-badge ${badgeConfig.cls}`}>
            <StatusIcon size={14} aria-hidden="true" />
            <span>{badgeConfig.label}</span>
          </span>
          <span className="fg-food-chip">
            <Pill size={12} aria-hidden="true" /> {review.medicationsInspected?.length || 0} medicines checked
          </span>
        </div>

        {canSpeak && (
          <button
            type="button"
            onClick={toggleSpeak}
            className="listen-btn"
            aria-label={speaking ? 'Stop reading medication review aloud' : 'Listen to medication review'}
          >
            {speaking ? <Square size={12} /> : <Volume2 size={13} />}
            <span>{speaking ? 'Stop' : 'Listen'}</span>
          </button>
        )}
      </div>

      <p className="fg-short-answer">{review.shortSummary}</p>

      {review.issues && review.issues.length > 0 && (
        <div className="fg-warnings-list">
          {review.issues.slice(0, 3).map((issue, idx) => (
            <div key={idx} className="fg-warning-line">
              <AlertTriangle size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>
                <strong>{issue.title}:</strong> {issue.summary}
              </span>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="fg-why-btn"
        aria-expanded={expanded}
      >
        <span>{expanded ? 'Hide Checklist & Medicines' : 'Doctor / Pharmacist Review Details'}</span>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {expanded && (
        <div className="fg-why-drawer">
          {review.doctorReviewChecklist && review.doctorReviewChecklist.length > 0 && (
            <div className="fg-why-block">
              <div className="fg-why-heading">
                <Stethoscope size={14} className="text-cyan" aria-hidden="true" />
                <strong>Questions to Confirm With Your Doctor or Pharmacist</strong>
              </div>
              <ul className="fg-list">
                {review.doctorReviewChecklist.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {review.issues && review.issues.length > 3 && (
            <div className="fg-why-block">
              <div className="fg-why-heading">
                <AlertTriangle size={14} className="text-amber" aria-hidden="true" />
                <strong>Additional Flags ({review.issues.length - 3})</strong>
              </div>
              <ul className="fg-list">
                {review.issues.slice(3).map((issue, idx) => (
                  <li key={idx}>
                    <strong>{issue.title}:</strong> {issue.summary}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {review.medicationsInspected && review.medicationsInspected.length > 0 && (
            <div className="fg-why-block">
              <div className="fg-why-heading">
                <Pill size={14} className="text-teal" aria-hidden="true" />
                <strong>Medication Records Compared</strong>
              </div>
              <ul className="fg-list">
                {review.medicationsInspected.map((m, idx) => (
                  <li key={idx}>
                    <strong>{m.rawName}</strong> (Active ingredient: {m.canonicalIngredient}) — {m.strength}, {m.dosage}, {m.frequency} • {m.prescribedBy} ({m.prescriptionDate}, {m.sourceRecordTitle})
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="fg-muted">{review.disclaimer}</p>
        </div>
      )}
    </div>
  );
}
