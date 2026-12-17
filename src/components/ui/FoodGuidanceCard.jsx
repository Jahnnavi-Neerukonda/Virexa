import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  BookOpen,
  FileText,
  ExternalLink,
  Info,
  Volume2,
  Square
} from 'lucide-react';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../../utils/speech';

export default function FoodGuidanceCard({ guidance }) {
  const [expanded, setExpanded] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const canSpeak = isSpeechSynthesisSupported();

  if (!guidance) return null;

  const verdictConfig = {
    YES: {
      label: 'YES',
      className: 'fg-badge-yes',
      Icon: CheckCircle2
    },
    NO: {
      label: 'NO',
      className: 'fg-badge-no',
      Icon: XCircle
    },
    NEEDS_REVIEW: {
      label: 'NEEDS REVIEW',
      className: 'fg-badge-review',
      Icon: AlertTriangle
    }
  }[guidance.verdict] || {
    label: 'NEEDS REVIEW',
    className: 'fg-badge-review',
    Icon: AlertTriangle
  };

  const VerdictIcon = verdictConfig.Icon;

  return (
    <div className="food-guidance-card">
      <div className="fg-top-row" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`fg-verdict-badge ${verdictConfig.className}`}>
            <VerdictIcon size={14} aria-hidden="true" />
            <span>{verdictConfig.label}</span>
          </span>
          {guidance.foodItem && <span className="fg-food-chip">{guidance.foodItem}</span>}
        </div>
        {canSpeak && (
          <button
            type="button"
            onClick={() => {
              if (speaking) {
                stopSpeaking();
                setSpeaking(false);
              } else {
                setSpeaking(true);
                speakText(`${verdictConfig.label}. ${guidance.shortAnswer}`, { onEnd: () => setSpeaking(false) });
              }
            }}
            className="listen-btn"
            aria-label={speaking ? 'Stop reading food guidance aloud' : 'Listen to food guidance'}
          >
            {speaking ? <Square size={12} /> : <Volume2 size={13} />}
            <span>{speaking ? 'Stop' : 'Listen'}</span>
          </button>
        )}
      </div>

      <p className="fg-short-answer">{guidance.shortAnswer}</p>

      {!guidance.recordsAvailable && (
        <div className="fg-notice-banner">
          <Info size={14} />
          <span>No personal medical records were available on file for this check.</span>
        </div>
      )}

      {guidance.warnings && guidance.warnings.length > 0 && (
        <div className="fg-warnings-list">
          {guidance.warnings.map((w, idx) => (
            <div key={idx} className="fg-warning-line">
              <AlertTriangle size={13} />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {guidance.beneficialSuggestions && guidance.beneficialSuggestions.length > 0 && (
        <div className="fg-suggestions-row">
          <span className="fg-sub-label">Generally helpful options:</span>
          <div className="fg-pills-wrap">
            {guidance.beneficialSuggestions.map((item, idx) => (
              <span key={idx} className="fg-pill-good">{item}</span>
            ))}
          </div>
        </div>
      )}

      {guidance.moderationNotes && guidance.moderationNotes.length > 0 && (
        <div className="fg-suggestions-row">
          <span className="fg-sub-label">Moderate or use caution:</span>
          <div className="fg-pills-wrap">
            {guidance.moderationNotes.map((item, idx) => (
              <span key={idx} className="fg-pill-caution">{item}</span>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="fg-why-btn"
      >
        <span>Why?</span>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {expanded && (
        <div className="fg-why-drawer">
          <div className="fg-why-block">
            <div className="fg-why-heading">
              <BookOpen size={14} className="text-cyan" />
              <strong>Explanation & Context</strong>
            </div>
            <p className="fg-why-text">{guidance.whyExplanation}</p>
          </div>

          <div className="fg-why-block">
            <div className="fg-why-heading">
              <FileText size={14} className="text-teal" />
              <strong>Patient Records Checked</strong>
            </div>
            {guidance.patientRecordsUsed && guidance.patientRecordsUsed.length > 0 ? (
              <ul className="fg-list">
                {guidance.patientRecordsUsed.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            ) : (
              <p className="fg-muted">No relevant patient records were available on file.</p>
            )}
          </div>

          {guidance.evidenceSources && guidance.evidenceSources.length > 0 && (
            <>
              {guidance.evidenceSources.some(s => s.category === 'NUTRITION_FACT' || s.category === 'EVIDENCE_GAP') && (
                <div className="fg-why-block">
                  <div className="fg-why-heading">
                    <BookOpen size={14} className="text-cyan" />
                    <strong>Nutritional Composition Facts (Not Clinical Advice)</strong>
                  </div>
                  <ul className="fg-list">
                    {guidance.evidenceSources
                      .filter(s => s.category === 'NUTRITION_FACT' || s.category === 'EVIDENCE_GAP')
                      .map((src, idx) => (
                        <li key={`nf-${idx}`}>
                          <strong>{src.sourceName}:</strong> {src.detail}
                          {src.sourceUrl && (
                            <>
                              {' '}
                              <a href={src.sourceUrl} target="_blank" rel="noreferrer" className="fg-source-link">
                                Source <ExternalLink size={11} />
                              </a>
                            </>
                          )}
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              <div className="fg-why-block">
                <div className="fg-why-heading">
                  <BookOpen size={14} className="text-amber" />
                  <strong>Clinical Guideline References</strong>
                </div>
                <ul className="fg-list">
                  {guidance.evidenceSources
                    .filter(s => s.category !== 'NUTRITION_FACT' && s.category !== 'EVIDENCE_GAP')
                    .map((src, idx) => (
                      <li key={`cg-${idx}`}>
                        <strong>{src.sourceName}:</strong> {src.detail}
                        {src.sourceUrl && (
                          <>
                            {' '}
                            <a href={src.sourceUrl} target="_blank" rel="noreferrer" className="fg-source-link">
                              Source <ExternalLink size={11} />
                            </a>
                          </>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
