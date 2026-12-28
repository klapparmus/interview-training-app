import React, { useState } from 'react';
import { HelpCircle, Loader2, Send } from 'lucide-react';
import type { ClarificationQA } from '../types/state';
import { RichInlineText } from './RichInlineText';

export interface ClarifyQuestionBoxProps {
  title?: string;
  subtitle?: string;
  placeholder: string;
  quickQuestions: string[];
  history: ClarificationQA[];
  onAsk: (question: string) => Promise<void>;
  testIdPrefix: string;
  compact?: boolean;
}

export const ClarifyQuestionBox: React.FC<ClarifyQuestionBoxProps> = ({
  title = 'Ask a Clarifying Question',
  subtitle = 'Check edge cases, limits, or assumptions before committing to an approach.',
  placeholder,
  quickQuestions,
  history,
  onAsk,
  testIdPrefix,
  compact = false,
}) => {
  const [draft, setDraft] = useState('');
  const [isAsking, setIsAsking] = useState(false);

  const submitQuestion = async (raw: string): Promise<void> => {
    const cleaned = raw.trim();
    if (!cleaned || isAsking) return;
    setIsAsking(true);
    setDraft('');
    try {
      await onAsk(cleaned);
    } finally {
      setIsAsking(false);
    }
  };

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    void submitQuestion(draft);
  };

  return (
    <div
      data-testid={`${testIdPrefix}-clarify-box`}
      className={compact ? 'card-subtle' : 'card'}
      style={{
        padding: compact ? '12px 14px' : '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <HelpCircle
            size={16}
            color="var(--accent)"
            aria-hidden="true"
            style={{ flexShrink: 0 }}
          />
          <span style={{ fontWeight: 700, fontSize: compact ? 13.5 : 15, color: 'var(--ink)' }}>
            {title}
          </span>
        </div>
        {history.length > 0 && (
          <span className="badge badge-neutral font-mono">
            {history.length} asked
          </span>
        )}
      </div>

      {!compact && subtitle && (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
          {subtitle}
        </p>
      )}

      {quickQuestions.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            width: '100%',
          }}
        >
          {quickQuestions.map((q, idx) => (
            <button
              key={idx}
              type="button"
              className="btn btn-secondary"
              data-testid={`${testIdPrefix}-quick-clarify-${idx}`}
              disabled={isAsking}
              onClick={() => void submitQuestion(q)}
              style={{
                minHeight: 44,
                height: 'auto',
                maxWidth: '100%',
                padding: '8px 12px',
                fontSize: 12.5,
                lineHeight: 1.35,
                borderRadius: 12,
                fontWeight: 600,
                whiteSpace: 'normal',
                textAlign: 'left',
                justifyContent: 'flex-start',
                wordBreak: 'break-word',
              }}
            >
              {q}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'stretch' }}
      >
        <input
          type="text"
          className="field-input"
          data-testid={`${testIdPrefix}-clarify-input`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          aria-label="Ask the interviewer a clarifying question"
          disabled={isAsking}
          style={{ flex: '1 1 180px', minWidth: 0, minHeight: 44, fontSize: 14 }}
        />
        <button
          type="submit"
          className="btn btn-primary"
          data-testid={`${testIdPrefix}-clarify-ask-btn`}
          disabled={isAsking || !draft.trim()}
          style={{ padding: '0 16px', flexShrink: 0 }}
        >
          {isAsking ? (
            <Loader2
              size={15}
              aria-hidden="true"
              style={{ animation: 'spin 1s linear infinite' }}
            />
          ) : (
            <Send size={15} aria-hidden="true" />
          )}
          <span>Ask</span>
        </button>
      </form>

      {history.length > 0 && (
        <div
          data-testid={`${testIdPrefix}-clarify-log`}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}
        >
          {history.map((item) => (
            <div
              key={item.id}
              style={{
                borderRadius: 10,
                border: '1px solid var(--border)',
                backgroundColor: '#FFFFFF',
                overflow: 'hidden',
                fontSize: 13.5,
                lineHeight: 1.55,
              }}
            >
              <div
                style={{
                  padding: '8px 12px',
                  backgroundColor: 'var(--surface-tint)',
                  borderBottom: '1px solid var(--border)',
                  color: 'var(--ink)',
                  fontWeight: 600,
                }}
              >
                You: {item.question}
              </div>
              <div style={{ padding: '9px 12px', color: 'var(--ink-secondary)' }}>
                <strong style={{ color: 'var(--sage)' }}>Interviewer: </strong>
                <RichInlineText text={item.answer} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ClarifyQuestionBox;
