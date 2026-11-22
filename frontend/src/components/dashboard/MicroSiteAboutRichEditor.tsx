'use client';

import { useEffect, useRef } from 'react';


type Props = { uiLang?: string; plain: string; rich: string; onChange: (plain: string, rich: string) => void };
type Command = 'bold' | 'italic' | 'underline' | 'insertUnorderedList';

export default function MicroSiteAboutRichEditor({ plain, rich, onChange,  }: Props) {
  const copy = { bold: 'Bold', italic: 'Italic', underline: 'Underline', bulletList: 'Bullet list', aboutFormatting: 'About formatting', richAbout: 'About text' };
  const editor = useRef<HTMLDivElement>(null);
  const selection = useRef<Range | null>(null);
  useEffect(() => {
    const node = editor.current;
    if (!node || document.activeElement === node) return;
    if (rich) {
      if (node.innerHTML !== rich) node.innerHTML = rich;
    } else if (node.textContent !== plain) {
      node.textContent = plain;
    }
  }, [plain, rich]);
  const rememberSelection = () => {
    const current = window.getSelection();
    if (current?.rangeCount && editor.current?.contains(current.anchorNode)) selection.current = current.getRangeAt(0).cloneRange();
  };
  const report = () => {
    const node = editor.current;
    if (!node) return;
    onChange(node.innerText.replace(/\r/g, '').trim(), node.innerHTML);
  };
  const format = (command: Command) => {
    editor.current?.focus({ preventScroll: true });
    if (selection.current) {
      const current = window.getSelection();
      current?.removeAllRanges();
      current?.addRange(selection.current);
    }
    document.execCommand(command, false);
    rememberSelection();
    report();
  };
  const commands: Array<{ command: Command; label: string; glyph: string }> = [
    { command: 'bold', label: copy.bold, glyph: 'B' },
    { command: 'italic', label: copy.italic, glyph: 'I' },
    { command: 'underline', label: copy.underline, glyph: 'U' },
    { command: 'insertUnorderedList', label: copy.bulletList, glyph: `• ${copy.bulletList}` },
  ];
  return <div className="text-left">
    <div role="toolbar" aria-label={copy.aboutFormatting} className="mb-2 flex flex-wrap gap-1 rounded-lg border border-white/30 bg-slate-950/45 p-1">
      {commands.map(({ command, label, glyph }) => <button key={command} type="button" aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={() => format(command)} className={`min-h-9 min-w-9 rounded px-2 text-sm font-bold text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white ${command === 'italic' ? 'italic' : command === 'underline' ? 'underline' : ''}`}>{glyph}</button>)}
    </div>
    <div ref={editor} contentEditable role="textbox" aria-label={copy.richAbout} aria-multiline="true" suppressContentEditableWarning onInput={report} onKeyUp={rememberSelection} onMouseUp={rememberSelection} onPaste={(event) => { event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain')); report(); }} className="min-h-40 w-full rounded-lg border border-white/30 bg-slate-950/20 px-3 py-2 text-base leading-7 text-white caret-white outline-none focus-visible:ring-2 focus-visible:ring-white [&_li]:ml-5 [&_li]:list-disc [&_p]:my-2" />
    <p className={`mt-1 text-right text-xs ${plain.length > 350 ? 'font-bold text-red-200' : 'text-white/70'}`}>{plain.length} / 350</p>
  </div>;
}
