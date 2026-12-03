import {
  computeAutoIndent,
  findMatchingBracket,
  renderHighlightedHtml,
} from './scl-highlight.ts';

export interface SclEditorOptions {
  readonly container: HTMLElement;
  readonly onChange?: (value: string) => void;
  readonly onEval?: (value: string) => void;
  readonly onCursor?: (line: number, col: number) => void;
}

/**
 * Zero-dependency syntax-highlighted SCL (Lisp) code editor built on a
 * pixel-locked transparent <textarea wrap="off"> over a highlighted <pre>,
 * with synchronized line numbers, active/error line bands, bracket matching,
 * inline #hex underline swatches, Tab indent/outdent, and Lisp auto-indent.
 */
export class SclEditor {
  readonly root: HTMLDivElement;
  readonly textarea: HTMLTextAreaElement;
  private readonly gutter: HTMLDivElement;
  private readonly activeBand: HTMLDivElement;
  private readonly errorBand: HTMLDivElement;
  private readonly pre: HTMLPreElement;
  private readonly codeWrap: HTMLDivElement;

  private readonly onChangeCb?: (value: string) => void;
  private readonly onEvalCb?: (value: string) => void;
  private readonly onCursorCb?: (line: number, col: number) => void;

  private errorLine: number | null = null;
  private activeLine = 1;
  private lineCount = 0;

  private static readonly PAD_TOP = 10;
  private static readonly LINE_H = 17;

  constructor(opts: SclEditorOptions) {
    this.onChangeCb = opts.onChange;
    this.onEvalCb = opts.onEval;
    this.onCursorCb = opts.onCursor;

    this.root = document.createElement('div');
    this.root.className = 'scl-ed';

    this.gutter = document.createElement('div');
    this.gutter.className = 'scl-gutter';
    this.gutter.setAttribute('aria-hidden', 'true');

    this.codeWrap = document.createElement('div');
    this.codeWrap.className = 'scl-code-wrap';

    this.activeBand = document.createElement('div');
    this.activeBand.className = 'scl-line-band scl-active-band';

    this.errorBand = document.createElement('div');
    this.errorBand.className = 'scl-line-band scl-error-band';
    this.errorBand.hidden = true;

    this.pre = document.createElement('pre');
    this.pre.className = 'scl-pre';
    this.pre.setAttribute('aria-hidden', 'true');

    this.textarea = document.createElement('textarea');
    this.textarea.className = 'scl-ta';
    this.textarea.spellcheck = false;
    this.textarea.autocomplete = 'off';
    this.textarea.setAttribute('autocorrect', 'off');
    this.textarea.setAttribute('autocapitalize', 'off');
    this.textarea.wrap = 'off';
    this.textarea.setAttribute('aria-label', 'SCL code editor');

    this.codeWrap.append(this.activeBand, this.errorBand, this.pre, this.textarea);
    this.root.append(this.gutter, this.codeWrap);
    opts.container.appendChild(this.root);

    this.bindEvents();
    this.syncAll();
  }

  getValue(): string {
    return this.textarea.value;
  }

  setValue(value: string, opts: { resetScroll?: boolean } = {}): void {
    this.textarea.value = value;
    if (opts.resetScroll) {
      this.textarea.scrollTop = 0;
      this.textarea.scrollLeft = 0;
      this.textarea.setSelectionRange(0, 0);
    }
    this.syncAll();
    this.syncScroll();
  }

  setErrorLine(line: number | null): void {
    const next = line !== null && line >= 1 ? line : null;
    if (this.errorLine === next) return;
    this.errorLine = next;
    this.updateLineBands();
    this.updateGutterStates();
  }

  jumpToLine(line: number, col = 1): void {
    const text = this.textarea.value;
    const lines = text.split('\n');
    const clampedLine = Math.max(1, Math.min(lines.length, line));
    let offset = 0;
    for (let i = 0; i < clampedLine - 1; i++) {
      offset += lines[i].length + 1;
    }
    const clampedCol = Math.max(0, Math.min(lines[clampedLine - 1].length, col - 1));
    const pos = offset + clampedCol;

    this.textarea.focus();
    this.textarea.setSelectionRange(pos, pos);

    const targetY = Math.max(
      0,
      (clampedLine - 1) * SclEditor.LINE_H - this.textarea.clientHeight * 0.35,
    );
    this.textarea.scrollTop = targetY;
    this.syncAll();
    this.syncScroll();
  }

  focus(): void {
    this.textarea.focus();
  }

  hasFocus(): boolean {
    return document.activeElement === this.textarea;
  }

  private bindEvents(): void {
    this.textarea.addEventListener('input', () => {
      this.syncAll();
      this.onChangeCb?.(this.textarea.value);
    });

    this.textarea.addEventListener('scroll', () => {
      this.syncScroll();
    });

    const updateCaret = () => this.syncCaretAndHighlight();
    this.textarea.addEventListener('click', updateCaret);
    this.textarea.addEventListener('keyup', (e) => {
      if (
        e.key.startsWith('Arrow') ||
        e.key === 'Home' ||
        e.key === 'End' ||
        e.key === 'PageUp' ||
        e.key === 'PageDown'
      ) {
        updateCaret();
      }
    });
    this.textarea.addEventListener('focus', updateCaret);

    this.textarea.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        this.onEvalCb?.(this.textarea.value);
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        this.handleTab(e.shiftKey);
        return;
      }

      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const start = this.textarea.selectionStart;
        const end = this.textarea.selectionEnd;
        const indent = computeAutoIndent(this.textarea.value, start);
        this.replaceRange(start, end, `\n${indent}`, start + 1 + indent.length);
      }
    });
  }

  private handleTab(outdent: boolean): void {
    const val = this.textarea.value;
    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;

    if (start === end && !outdent) {
      this.replaceRange(start, end, '  ', start + 2);
      return;
    }

    const blockStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const blockEndIdx = val.indexOf('\n', end);
    const blockEnd = blockEndIdx === -1 ? val.length : blockEndIdx;
    const lines = val.slice(blockStart, blockEnd).split('\n');

    let firstDelta = 0;
    let totalDelta = 0;
    const updated = lines.map((line, idx) => {
      if (outdent) {
        const remove = line.startsWith('  ') ? 2 : line.startsWith(' ') || line.startsWith('\t') ? 1 : 0;
        if (idx === 0) firstDelta = -remove;
        totalDelta -= remove;
        return line.slice(remove);
      }
      if (idx === 0) firstDelta = 2;
      totalDelta += 2;
      return `  ${line}`;
    });

    const replacement = updated.join('\n');
    const newStart = Math.max(blockStart, start + firstDelta);
    const newEnd = Math.max(newStart, end + totalDelta);
    this.textarea.value = val.slice(0, blockStart) + replacement + val.slice(blockEnd);
    this.textarea.setSelectionRange(newStart, newEnd);
    this.syncAll();
    this.onChangeCb?.(this.textarea.value);
  }

  private replaceRange(start: number, end: number, text: string, caret: number): void {
    const val = this.textarea.value;
    this.textarea.value = val.slice(0, start) + text + val.slice(end);
    this.textarea.setSelectionRange(caret, caret);
    this.syncAll();
    this.onChangeCb?.(this.textarea.value);
  }

  private syncAll(): void {
    const val = this.textarea.value;
    const lines = val.split('\n').length;
    if (lines !== this.lineCount) {
      this.lineCount = lines;
      const frag = document.createDocumentFragment();
      for (let i = 1; i <= lines; i++) {
        const span = document.createElement('div');
        span.className = 'scl-ln';
        span.textContent = String(i);
        frag.appendChild(span);
      }
      this.gutter.innerHTML = '';
      this.gutter.appendChild(frag);
    }
    this.syncCaretAndHighlight();
  }

  private syncCaretAndHighlight(): void {
    const val = this.textarea.value;
    const pos = this.textarea.selectionStart ?? 0;

    let line = 1;
    let lastNl = -1;
    for (let i = 0; i < pos; i++) {
      if (val[i] === '\n') {
        line++;
        lastNl = i;
      }
    }
    const col = pos - lastNl;
    this.activeLine = line;

    const match = findMatchingBracket(val, pos);
    this.pre.innerHTML = renderHighlightedHtml(val, match);
    this.updateLineBands();
    this.updateGutterStates();
    this.onCursorCb?.(line, col);
  }

  private updateLineBands(): void {
    const scrollTop = this.textarea.scrollTop;
    const activeY = SclEditor.PAD_TOP + (this.activeLine - 1) * SclEditor.LINE_H - scrollTop;
    this.activeBand.style.transform = `translateY(${activeY}px)`;

    if (this.errorLine !== null && this.errorLine <= this.lineCount) {
      const errY = SclEditor.PAD_TOP + (this.errorLine - 1) * SclEditor.LINE_H - scrollTop;
      this.errorBand.style.transform = `translateY(${errY}px)`;
      this.errorBand.hidden = false;
    } else {
      this.errorBand.hidden = true;
    }
  }

  private updateGutterStates(): void {
    const kids = this.gutter.children;
    for (let i = 0; i < kids.length; i++) {
      const ln = i + 1;
      const el = kids[i] as HTMLElement;
      el.classList.toggle('active', ln === this.activeLine);
      el.classList.toggle('err', this.errorLine === ln);
    }
  }

  private syncScroll(): void {
    const st = this.textarea.scrollTop;
    const sl = this.textarea.scrollLeft;
    this.pre.scrollTop = st;
    this.pre.scrollLeft = sl;
    this.gutter.scrollTop = st;
    this.updateLineBands();
  }
}
