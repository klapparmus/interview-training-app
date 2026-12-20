import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { PYTHON_QUICK_KEYS, QuickKeyToolbar } from './QuickKeyToolbar';
import { PythonEditor, handlePythonEnter } from './PythonEditor';

afterEach(() => {
  cleanup();
});

describe('QuickKeyToolbar & PythonEditor', () => {
  it('renders all 13 Python quick keys with >=44px touch targets and prevents mousedown focus theft', () => {
    const onInsertKey = vi.fn();
    render(<QuickKeyToolbar onInsertKey={onInsertKey} />);

    const toolbar = screen.getByTestId('quick-key-toolbar');
    expect(toolbar).toBeInTheDocument();

    const expectedLabels = [
      'Tab',
      'Ded',
      ':',
      '()',
      '[]',
      '{}',
      '_',
      '->',
      '=',
      '"',
      '#',
      'def',
      'return',
    ];
    expect(PYTHON_QUICK_KEYS.map((k) => k.label)).toEqual(expectedLabels);

    for (const label of expectedLabels) {
      const btn = toolbar.querySelector<HTMLButtonElement>(
        `button[data-quick-key="${CSS.escape(label)}"]`,
      );
      expect(btn).toBeTruthy();
      expect(btn).toHaveClass('min-h-[44px]');
      expect(btn).toHaveClass('min-w-[44px]');

      const mouseDownEvent = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      const notPrevented = btn!.dispatchEvent(mouseDownEvent);
      expect(notPrevented).toBe(false);
    }
  });

  it('inserts (), Tab, Ded, ->, def, and return with smart cursor placement inside PythonEditor', () => {
    let latestCode = '';
    const handleChange = vi.fn((next: string) => {
      latestCode = next;
    });

    const { container } = render(
      <PythonEditor value="" onChange={handleChange} />,
    );

    expect(screen.getByTestId('python-editor')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Python 3 code scratchpad'),
    ).toBeInTheDocument();

    const clickKey = (label: string): void => {
      const btn = container.querySelector<HTMLButtonElement>(
        `button[data-quick-key="${CSS.escape(label)}"]`,
      );
      expect(btn).toBeTruthy();
      fireEvent.click(btn!);
    };

    // def + () places cursor inside () so inserting _ lands inside parentheses!
    clickKey('def');
    expect(latestCode).toBe('def ');

    clickKey('()');
    expect(latestCode).toBe('def ()');

    clickKey('_');
    expect(latestCode).toBe('def (_)');

    // Move cursor by inserting -> on a fresh editor state to verify ->, Tab, Ded cleanly
    cleanup();
    latestCode = 'fn';
    const { container: c2 } = render(
      <PythonEditor value="fn" onChange={handleChange} />,
    );
    const clickKey2 = (label: string): void => {
      const btn = c2.querySelector<HTMLButtonElement>(
        `button[data-quick-key="${CSS.escape(label)}"]`,
      );
      fireEvent.click(btn!);
    };

    // Cursor starts at 0: Tab indents 4 spaces, Ded removes those 4 spaces
    clickKey2('Tab');
    expect(latestCode).toBe('    fn');

    clickKey2('Ded');
    expect(latestCode).toBe('fn');

    // Insert -> and return
    clickKey2('->');
    expect(latestCode).toBe('->fn');

    clickKey2('return');
    expect(latestCode).toBe('->return fn');
  });

  it('auto-indents 4 spaces on Enter after a colon and preserves indent on normal Enter', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);

    const view = new EditorView({
      state: EditorState.create({
        doc: 'def solve(x):',
        selection: { anchor: 'def solve(x):'.length },
      }),
      parent,
    });

    handlePythonEnter(view);
    expect(view.state.doc.toString()).toBe('def solve(x):\n    ');

    // Now type a statement on the indented line and hit Enter again
    view.dispatch({
      changes: { from: view.state.doc.length, insert: 'y = x + 1' },
      selection: { anchor: view.state.doc.length + 'y = x + 1'.length },
    });
    handlePythonEnter(view);
    expect(view.state.doc.toString()).toBe('def solve(x):\n    y = x + 1\n    ');

    view.destroy();
    parent.remove();
  });

  it('syncs external value changes when switching problems and hides toolbar in readOnly mode', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PythonEditor value="def day1():\n    pass" onChange={onChange} />,
    );

    expect(screen.getByTestId('quick-key-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('python-editor')).toHaveTextContent('def day1():');

    // Switching to another problem updates the document without firing onChange
    rerender(
      <PythonEditor
        value="def day2():\n    return 42"
        onChange={onChange}
        readOnly
      />,
    );

    expect(screen.getByTestId('python-editor')).toHaveTextContent('def day2():');
    expect(screen.queryByTestId('quick-key-toolbar')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
