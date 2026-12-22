import React from 'react';

/**
 * Renders plain prose containing lightweight inline `code` and **bold** spans
 * as clean native typography with zero raw markdown characters showing.
 */
export const RichInlineText: React.FC<{ text: string }> = ({ text }) => {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);

  return (
    <>
      {tokens.map((part, idx) => {
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code
              key={idx}
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.9em',
                padding: '1px 5px',
                borderRadius: 5,
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                color: 'var(--ink)',
                wordBreak: 'break-word',
              }}
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return <strong key={idx}>{part.slice(2, -2)}</strong>;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
};
