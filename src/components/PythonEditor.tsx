import React, { useCallback, useEffect, useRef } from 'react';
import {
  Compartment,
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  type ChangeSpec,
  type SelectionRange,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder,
  type DecorationSet,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { tags } from '@lezer/highlight';
import { QuickKeyToolbar, type QuickKeyAction } from './QuickKeyToolbar';

const INDENT_SPACES = '    ';

const setHighlightLineEffect = StateEffect.define<number | null>();

const traceHighlightDecoration = Decoration.line({
  class: 'cm-trace-highlight-line',
});

const highlightLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    let next = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setHighlightLineEffect)) {
        const lineNum = effect.value;
        if (lineNum != null && lineNum >= 1 && lineNum <= tr.state.doc.lines) {
          const line = tr.state.doc.line(lineNum);
          next = Decoration.set([traceHighlightDecoration.range(line.from)]);
        } else {
          next = Decoration.none;
        }
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const warmSlateHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword], color: '#E88D67', fontWeight: '600' },
  { tag: [tags.operatorKeyword, tags.moduleKeyword], color: '#E88D67' },
  { tag: [tags.string, tags.special(tags.string)], color: '#8CC9A7' },
  { tag: [tags.number, tags.bool, tags.null], color: '#E5C07B' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#8BB8F0' },
  { tag: [tags.className, tags.typeName, tags.standard(tags.typeName)], color: '#F0C987' },
  { tag: [tags.definition(tags.variableName)], color: '#F5EFE6' },
  { tag: [tags.self], color: '#D9897C', fontStyle: 'italic' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#8C8A96', fontStyle: 'italic' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: '#C9C5BD' },
  { tag: [tags.meta, tags.annotation], color: '#D4A5E8' },
]);

const warmSlateTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#1E1E24',
      color: '#F3F1EC',
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: '16px',
      lineHeight: '1.55',
      width: '100%',
      maxWidth: '100%',
    },
    '.cm-scroller': {
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: '16px',
      lineHeight: '1.55',
      overflow: 'auto',
      WebkitOverflowScrolling: 'touch',
    },
    '.cm-content': {
      caretColor: '#E07A53',
      padding: '12px 10px 16px 6px',
      minHeight: '120px',
    },
    '.cm-line': {
      padding: '0 4px',
    },
    '.cm-gutters': {
      backgroundColor: '#19191F',
      color: '#767482',
      borderRight: '1px solid #2B2B35',
      paddingRight: '4px',
      userSelect: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#25252E',
      color: '#D7D3CA',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
    },
    '.cm-trace-highlight-line': {
      backgroundColor: 'rgba(200, 90, 50, 0.22)',
      boxShadow: 'inset 3px 0 0 #C85A32',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#E07A53',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(200, 90, 50, 0.30)',
    },
    '.cm-matchingBracket': {
      backgroundColor: 'rgba(139, 184, 240, 0.22)',
      outline: '1px solid rgba(139, 184, 240, 0.55)',
      borderRadius: '2px',
    },
    '.cm-placeholder': {
      color: '#767482',
      fontStyle: 'italic',
    },
    '&.cm-focused': {
      outline: 'none',
    },
  },
  { dark: true },
);

export function handlePythonEnter(view: EditorView): boolean {
  const { state } = view;
  const transaction = state.changeByRange((range) => {
    const line = state.doc.lineAt(range.from);
    const beforeCursor = line.text.slice(0, range.from - line.from);
    const leadingMatch = beforeCursor.match(/^([ \t]*)/);
    const baseIndent = leadingMatch ? leadingMatch[1] : '';
    const trimmed = beforeCursor.trimEnd();
    const extraIndent = trimmed.endsWith(':') ? INDENT_SPACES : '';
    const insertion = `\n${baseIndent}${extraIndent}`;

    return {
      changes: { from: range.from, to: range.to, insert: insertion },
      range: EditorSelection.cursor(range.from + insertion.length),
    };
  });

  view.dispatch(
    state.update(transaction, {
      scrollIntoView: true,
      userEvent: 'input',
    }),
  );
  return true;
}

function dedentRange(
  state: EditorState,
  range: SelectionRange,
  maxSpaces: number,
): { changes: ChangeSpec[]; range: SelectionRange } {
  const startLine = state.doc.lineAt(range.from);
  const endPos =
    range.to > range.from && state.doc.lineAt(range.to).from === range.to
      ? range.to - 1
      : range.to;
  const endLine = state.doc.lineAt(endPos);

  const changes: ChangeSpec[] = [];
  let removedBeforeAnchor = 0;
  let removedBeforeHead = 0;
  const regex = new RegExp(`^( {1,${maxSpaces}}|\\t)`);

  for (let lineNo = startLine.number; lineNo <= endLine.number; lineNo += 1) {
    const line = state.doc.line(lineNo);
    const match = line.text.match(regex);
    if (!match) continue;
    const removeLen = match[1].length;
    changes.push({ from: line.from, to: line.from + removeLen, insert: '' });

    if (range.anchor >= line.from) {
      const withinRemoved = Math.min(removeLen, range.anchor - line.from);
      removedBeforeAnchor += withinRemoved;
    }
    if (range.head >= line.from) {
      const withinRemoved = Math.min(removeLen, range.head - line.from);
      removedBeforeHead += withinRemoved;
    }
  }

  return {
    changes,
    range: EditorSelection.range(
      Math.max(0, range.anchor - removedBeforeAnchor),
      Math.max(0, range.head - removedBeforeHead),
    ),
  };
}

export function applyQuickKey(view: EditorView, action: QuickKeyAction): void {
  const { state } = view;

  if (action.type === 'indent') {
    const indentStr = ' '.repeat(action.spaces);
    const transaction = state.changeByRange((range) => {
      const startLine = state.doc.lineAt(range.from);
      const endLine = state.doc.lineAt(range.to);

      if (range.empty || startLine.number === endLine.number) {
        return {
          changes: { from: range.from, to: range.to, insert: indentStr },
          range: EditorSelection.cursor(range.from + indentStr.length),
        };
      }

      const changes: ChangeSpec[] = [];
      let addedCount = 0;
      for (let lineNo = startLine.number; lineNo <= endLine.number; lineNo += 1) {
        const line = state.doc.line(lineNo);
        changes.push({ from: line.from, to: line.from, insert: indentStr });
        addedCount += indentStr.length;
      }

      return {
        changes,
        range: EditorSelection.range(
          range.anchor + indentStr.length,
          range.head + addedCount,
        ),
      };
    });

    view.dispatch(
      state.update(transaction, { scrollIntoView: true, userEvent: 'input' }),
    );
    view.focus();
    return;
  }

  if (action.type === 'dedent') {
    const transaction = state.changeByRange((range) =>
      dedentRange(state, range, action.spaces),
    );
    view.dispatch(
      state.update(transaction, { scrollIntoView: true, userEvent: 'delete' }),
    );
    view.focus();
    return;
  }

  if (action.type === 'pair') {
    const transaction = state.changeByRange((range) => {
      if (range.empty) {
        const insert = `${action.open}${action.close}`;
        return {
          changes: { from: range.from, to: range.to, insert },
          range: EditorSelection.cursor(range.from + action.open.length),
        };
      }

      const selected = state.sliceDoc(range.from, range.to);
      const insert = `${action.open}${selected}${action.close}`;
      return {
        changes: { from: range.from, to: range.to, insert },
        range: EditorSelection.range(
          range.from + action.open.length,
          range.from + action.open.length + selected.length,
        ),
      };
    });

    view.dispatch(
      state.update(transaction, { scrollIntoView: true, userEvent: 'input' }),
    );
    view.focus();
    return;
  }

  const transaction = state.changeByRange((range) => ({
    changes: { from: range.from, to: range.to, insert: action.text },
    range: EditorSelection.cursor(range.from + action.text.length),
  }));

  view.dispatch(
    state.update(transaction, { scrollIntoView: true, userEvent: 'input' }),
  );
  view.focus();
}

export interface PythonEditorProps {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  highlightLine?: number | null;
  minHeight?: number | string;
  maxHeight?: number | string;
  fillHeight?: boolean;
  lineWrap?: boolean;
  placeholder?: string;
  showQuickKeys?: boolean;
  ariaLabel?: string;
  className?: string;
}

export const PythonEditor: React.FC<PythonEditorProps> = ({
  value,
  onChange,
  readOnly = false,
  highlightLine = null,
  minHeight = 220,
  maxHeight,
  fillHeight = false,
  lineWrap = true,
  placeholder = '# Write your Python 3 solution here...',
  showQuickKeys,
  ariaLabel = 'Python 3 code scratchpad',
  className,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const syncingExternalRef = useRef(false);

  const readOnlyCompartmentRef = useRef(new Compartment());
  const ariaCompartmentRef = useRef(new Compartment());
  const placeholderCompartmentRef = useRef(new Compartment());

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const parent = hostRef.current;
    if (!parent) return;

    const readOnlyCompartment = readOnlyCompartmentRef.current;
    const ariaCompartment = ariaCompartmentRef.current;
    const placeholderCompartment = placeholderCompartmentRef.current;

    const pythonKeymap = Prec.high(
      keymap.of([
        { key: 'Enter', run: handlePythonEnter },
        {
          key: 'Tab',
          run: (view) => {
            applyQuickKey(view, { type: 'indent', spaces: 4, label: 'Tab' });
            return true;
          },
        },
        {
          key: 'Shift-Tab',
          run: (view) => {
            applyQuickKey(view, { type: 'dedent', spaces: 4, label: 'Ded' });
            return true;
          },
        },
      ]),
    );

    const startState = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        bracketMatching(),
        ...(lineWrap ? [EditorView.lineWrapping] : []),
        indentUnit.of(INDENT_SPACES),
        python(),
        warmSlateTheme,
        syntaxHighlighting(warmSlateHighlightStyle),
        highlightLineField,
        pythonKeymap,
        keymap.of([...defaultKeymap, ...historyKeymap]),
        readOnlyCompartment.of([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
        ariaCompartment.of(
          EditorView.contentAttributes.of({
            'aria-label': ariaLabel,
            spellcheck: 'false',
            autocorrect: 'off',
            autocapitalize: 'off',
            'data-gramm': 'false',
          }),
        ),
        placeholderCompartment.of(placeholder ? cmPlaceholder(placeholder) : []),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !syncingExternalRef.current) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state: startState,
      parent,
    });
    viewRef.current = view;

    if (highlightLine != null) {
      view.dispatch({
        effects: setHighlightLineEffect.of(highlightLine),
      });
    }

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Mount CodeMirror once; dynamic props synchronize via compartments/effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (e.g. switching problems, drills, or resetting starter code)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;

    syncingExternalRef.current = true;
    try {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        selection: EditorSelection.cursor(0),
      });
    } finally {
      syncingExternalRef.current = false;
    }
  }, [value]);

  // Sync readOnly state
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartmentRef.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  // Sync aria-label
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: ariaCompartmentRef.current.reconfigure(
        EditorView.contentAttributes.of({
          'aria-label': ariaLabel,
          spellcheck: 'false',
          autocorrect: 'off',
          autocapitalize: 'off',
          'data-gramm': 'false',
        }),
      ),
    });
  }, [ariaLabel]);

  // Sync placeholder
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: placeholderCompartmentRef.current.reconfigure(
        placeholder ? cmPlaceholder(placeholder) : [],
      ),
    });
  }, [placeholder]);

  // Sync highlighted trace line
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setHighlightLineEffect.of(highlightLine ?? null),
    });
  }, [highlightLine]);

  const handleQuickKey = useCallback(
    (action: QuickKeyAction) => {
      const view = viewRef.current;
      if (!view || readOnly) return;
      applyQuickKey(view, action);
    },
    [readOnly],
  );

  const shouldShowQuickKeys = showQuickKeys ?? !readOnly;
  const combinedClass = [fillHeight ? 'python-editor-fill' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <div
      data-testid="python-editor"
      className={combinedClass || undefined}
      style={{
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        borderRadius: fillHeight ? 12 : 14,
        overflow: 'hidden',
        border: '1px solid #2F2F3A',
        backgroundColor: '#1E1E24',
        boxShadow: fillHeight ? 'none' : '0 8px 24px rgba(26, 25, 23, 0.12)',
        display: 'flex',
        flexDirection: 'column',
        ...(fillHeight ? { flex: '1 1 0%', minHeight: 0, height: '100%' } : {}),
      }}
    >
      <div
        ref={hostRef}
        style={{
          width: '100%',
          minWidth: 0,
          ...(fillHeight
            ? { flex: '1 1 0%', minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }
            : { minHeight, maxHeight, overflowY: maxHeight ? 'auto' : 'visible' }),
          backgroundColor: '#1E1E24',
        }}
      />
      {shouldShowQuickKeys && (
        <QuickKeyToolbar onInsertKey={handleQuickKey} disabled={readOnly} />
      )}
    </div>
  );
};

export default PythonEditor;
