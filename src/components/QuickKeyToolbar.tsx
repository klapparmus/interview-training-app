import React from 'react';

export type QuickKeyAction =
  | { type: 'indent'; spaces: number; label: string }
  | { type: 'dedent'; spaces: number; label: string }
  | { type: 'pair'; open: string; close: string; label: string }
  | { type: 'insert'; text: string; label: string };

export interface QuickKeyDefinition {
  id: string;
  label: string;
  ariaLabel: string;
  accent?: 'indent' | 'keyword' | 'symbol';
  action: QuickKeyAction;
}

export const PYTHON_QUICK_KEYS: readonly QuickKeyDefinition[] = [
  {
    id: 'tab',
    label: 'Tab',
    ariaLabel: 'Indent 4 spaces (Tab)',
    accent: 'indent',
    action: { type: 'indent', spaces: 4, label: 'Tab' },
  },
  {
    id: 'ded',
    label: 'Ded',
    ariaLabel: 'Outdent up to 4 spaces (Ded)',
    accent: 'indent',
    action: { type: 'dedent', spaces: 4, label: 'Ded' },
  },
  {
    id: 'colon',
    label: ':',
    ariaLabel: 'Insert colon',
    accent: 'symbol',
    action: { type: 'insert', text: ':', label: ':' },
  },
  {
    id: 'parens',
    label: '()',
    ariaLabel: 'Insert parentheses',
    accent: 'symbol',
    action: { type: 'pair', open: '(', close: ')', label: '()' },
  },
  {
    id: 'brackets',
    label: '[]',
    ariaLabel: 'Insert square brackets',
    accent: 'symbol',
    action: { type: 'pair', open: '[', close: ']', label: '[]' },
  },
  {
    id: 'braces',
    label: '{}',
    ariaLabel: 'Insert curly braces',
    accent: 'symbol',
    action: { type: 'pair', open: '{', close: '}', label: '{}' },
  },
  {
    id: 'underscore',
    label: '_',
    ariaLabel: 'Insert underscore',
    accent: 'symbol',
    action: { type: 'insert', text: '_', label: '_' },
  },
  {
    id: 'arrow',
    label: '->',
    ariaLabel: 'Insert return type arrow',
    accent: 'symbol',
    action: { type: 'insert', text: '->', label: '->' },
  },
  {
    id: 'equals',
    label: '=',
    ariaLabel: 'Insert equals sign',
    accent: 'symbol',
    action: { type: 'insert', text: '=', label: '=' },
  },
  {
    id: 'quote',
    label: '"',
    ariaLabel: 'Insert double quote',
    accent: 'symbol',
    action: { type: 'insert', text: '"', label: '"' },
  },
  {
    id: 'hash',
    label: '#',
    ariaLabel: 'Insert comment hash',
    accent: 'symbol',
    action: { type: 'insert', text: '#', label: '#' },
  },
  {
    id: 'def',
    label: 'def',
    ariaLabel: 'Insert def keyword',
    accent: 'keyword',
    action: { type: 'insert', text: 'def ', label: 'def' },
  },
  {
    id: 'return',
    label: 'return',
    ariaLabel: 'Insert return keyword',
    accent: 'keyword',
    action: { type: 'insert', text: 'return ', label: 'return' },
  },
] as const;

export interface QuickKeyToolbarProps {
  onInsertKey: (action: QuickKeyAction) => void;
  disabled?: boolean;
  className?: string;
}

const TOOLBAR_WRAPPER_STYLE: React.CSSProperties = {
  width: '100%',
  maxWidth: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  backgroundColor: '#16161B',
  borderTop: '1px solid #2D2D37',
  padding: '6px 8px',
  overflowX: 'auto',
  overflowY: 'hidden',
  WebkitOverflowScrolling: 'touch',
  overscrollBehaviorX: 'contain',
  touchAction: 'pan-x',
  flexShrink: 0,
};

const TOOLBAR_TRACK_STYLE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  minWidth: 'max-content',
};

function getKeyButtonStyle(
  accent: QuickKeyDefinition['accent'],
  disabled: boolean,
): React.CSSProperties {
  const isKeyword = accent === 'keyword';
  const isIndent = accent === 'indent';

  return {
    minHeight: 44,
    minWidth: 44,
    height: 44,
    padding: isKeyword ? '0 14px' : '0 12px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    borderRadius: 10,
    border: isKeyword
      ? '1px solid rgba(200, 90, 50, 0.45)'
      : isIndent
        ? '1px solid rgba(243, 241, 236, 0.18)'
        : '1px solid #353542',
    backgroundColor: isKeyword
      ? 'rgba(200, 90, 50, 0.16)'
      : isIndent
        ? '#2B2B36'
        : '#23232C',
    color: isKeyword ? '#F2A384' : '#F3F1EC',
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 14,
    fontWeight: 600,
    letterSpacing: '0.01em',
    lineHeight: 1,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    userSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    transition: 'background-color 120ms ease, border-color 120ms ease, transform 80ms ease',
    whiteSpace: 'nowrap',
  };
}

export const QuickKeyToolbar: React.FC<QuickKeyToolbarProps> = ({
  onInsertKey,
  disabled = false,
  className,
}) => {
  return (
    <div
      role="toolbar"
      aria-label="Python quick keys"
      data-testid="quick-key-toolbar"
      className={className}
      style={TOOLBAR_WRAPPER_STYLE}
    >
      <div style={TOOLBAR_TRACK_STYLE}>
        {PYTHON_QUICK_KEYS.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            aria-label={item.ariaLabel}
            data-quick-key={item.label}
            className="min-h-[44px] min-w-[44px]"
            style={getKeyButtonStyle(item.accent, disabled)}
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={() => {
              if (!disabled) {
                onInsertKey(item.action);
              }
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default QuickKeyToolbar;
