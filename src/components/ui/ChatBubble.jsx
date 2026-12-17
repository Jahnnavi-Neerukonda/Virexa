import React from 'react';
import { Bot, User } from 'lucide-react';
import WhyThisAnswerBox from './WhyThisAnswerBox';
import FoodGuidanceCard from './FoodGuidanceCard';

export default function ChatBubble({ message }) {
  const isAI = message.sender === 'ai';

  return (
    <div className={`chat-bubble-row ${isAI ? 'ai-row' : 'user-row'}`}>
      <div className={`avatar-box ${isAI ? 'ai-avatar' : 'user-avatar'}`}>
        {isAI ? <Bot size={18} className="text-cyan" /> : <User size={18} className="text-white" />}
      </div>

      <div className="bubble-content-wrapper">
        {isAI && message.foodGuidance ? (
          <FoodGuidanceCard guidance={message.foodGuidance} />
        ) : (
          <>
            <div className={`bubble-card ${isAI ? 'ai-bubble' : 'user-bubble'}`}>
              <div className="bubble-meta">
                <span className="sender-name">{isAI ? 'Virexa HealthPilot' : 'You'}</span>
                <span className="timestamp">{message.timestamp}</span>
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
          width: 36px;
          height: 36px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .ai-avatar {
          background: rgba(2, 132, 199, 0.2);
          border: 1px solid rgba(6, 182, 212, 0.4);
        }

        .user-avatar {
          background: rgba(255, 255, 255, 0.15);
        }

        .bubble-content-wrapper {
          max-width: 80%;
          display: flex;
          flex-direction: column;
        }

        .bubble-card {
          padding: 14px 16px;
          border-radius: var(--radius-md);
          font-size: 0.875rem;
          line-height: 1.5;
        }

        .ai-bubble {
          background: rgba(13, 23, 38, 0.95);
          border: 1px solid var(--border-light);
          color: var(--text-primary);
          border-top-left-radius: 2px;
        }

        .user-bubble {
          background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
          color: #ffffff;
          border-top-right-radius: 2px;
        }

        .bubble-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 6px;
          font-size: 0.725rem;
          opacity: 0.8;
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
