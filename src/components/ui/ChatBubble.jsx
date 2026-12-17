import React, { useState } from 'react';
import { Bot, User, Volume2, Square } from 'lucide-react';
import WhyThisAnswerBox from './WhyThisAnswerBox';
import FoodGuidanceCard from './FoodGuidanceCard';
import MedicationReviewCard from './MedicationReviewCard';
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from '../../utils/speech';

export default function ChatBubble({ message }) {
  const isAI = message.sender === 'ai';
  const [speaking, setSpeaking] = useState(false);
  const canSpeak = isSpeechSynthesisSupported();

  const toggleSpeak = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speakText(message.text, { onEnd: () => setSpeaking(false) });
  };

  return (
    <div className={`chat-bubble-row ${isAI ? 'ai-row' : 'user-row'}`}>
      <div className={`avatar-box ${isAI ? 'ai-avatar' : 'user-avatar'}`}>
        {isAI ? <Bot size={18} className="text-cyan" /> : <User size={18} className="text-white" />}
      </div>

      <div className="bubble-content-wrapper">
        {isAI && message.foodGuidance ? (
          <FoodGuidanceCard guidance={message.foodGuidance} />
        ) : isAI && message.medicationReview ? (
          <MedicationReviewCard review={message.medicationReview} />
        ) : (
          <>
            <div className={`bubble-card ${isAI ? 'ai-bubble' : 'user-bubble'}`}>
              <div className="bubble-meta">
                <span className="sender-name">{isAI ? 'Virexa HealthPilot' : 'You'}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {isAI && canSpeak && (
                    <button
                      type="button"
                      onClick={toggleSpeak}
                      className="listen-btn"
                      aria-label={speaking ? 'Stop reading answer aloud' : 'Listen to answer'}
                    >
                      {speaking ? <Square size={11} /> : <Volume2 size={12} />}
                      <span>{speaking ? 'Stop' : 'Listen'}</span>
                    </button>
                  )}
                  <span className="timestamp">{message.timestamp}</span>
                </div>
              </div>

              <div className="markdown-body">
                {message.text.split('\n').map((line, idx) => (
                  <p key={idx}>{line}</p>
                ))}
              </div>
            </div>

            {/* Display "Why this answer?" Transparency Box for AI Messages */}
            {isAI && (
              <WhyThisAnswerBox
                historyUsed={message.historyUsed || []}
                doctorAdviceUsed={Boolean(message.doctorAdviceUsed)}
                generalKnowledgeUsed={Boolean(message.generalKnowledgeUsed)}
                doctorName={message.doctorName || ''}
              />
            )}
          </>
        )}
      </div>

      <style>{`
        .chat-bubble-row {
          display: flex;
          gap: 12px;
          margin-bottom: 12px;
        }

        .user-row {
          flex-direction: row-reverse;
        }

        .avatar-box {
          width: 38px;
          height: 38px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .ai-avatar {
          background: var(--mint);
          border: 1px solid #B7D3C2;
          color: #35543A;
        }

        .user-avatar {
          background: var(--peach-pale);
          border: 1px solid var(--peach);
          color: var(--primary-hover);
        }

        .bubble-content-wrapper {
          max-width: 82%;
          display: flex;
          flex-direction: column;
        }

        .bubble-card {
          padding: 16px 18px;
          border-radius: var(--radius-md);
          font-size: 0.96rem;
          line-height: 1.6;
        }

        .ai-bubble {
          background: var(--white);
          border: 1px solid var(--border-light);
          color: var(--text-primary);
          box-shadow: var(--shadow-sm);
        }

        .user-bubble {
          background: var(--primary);
          color: #ffffff;
        }

        .user-bubble .markdown-body p {
          color: #ffffff;
        }

        .bubble-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 8px;
          font-size: 0.8rem;
          opacity: 0.9;
        }

        .sender-name {
          font-weight: 700;
        }

        .markdown-body p {
          margin-bottom: 6px;
        }
        .markdown-body p:last-child {
          margin-bottom: 0;
        }
      `}</style>
    </div>
  );
}
