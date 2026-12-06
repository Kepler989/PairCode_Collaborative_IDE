import React, { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import type * as Y from 'yjs';
import type { WebsocketProvider } from 'y-websocket';
import { MonacoBinding } from 'y-monaco';
import {
  ChevronRight,
  Columns2,
  FileCode2,
  Minus,
  Plus,
  Rows2,
  RotateCcw,
} from 'lucide-react';
import { LANGUAGE_OPTIONS } from '../constants';
import type { Collaborator, SplitDirection, SupportedLanguage } from '../types';

interface CollaborativeEditorProps {
  roomId: string;
  language: SupportedLanguage;
  yText: Y.Text | null;
  provider: WebsocketProvider | null;
  synced: boolean;
  collaborators: Collaborator[];
  splitDirection: SplitDirection;
  onToggleSplit: (dir: SplitDirection) => void;
  onCursorChange: (lineNumber: number, column: number) => void;
  onRunCode: () => void;
  onResetTemplate: () => void;
}

function escapeCssContent(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
}

export const CollaborativeEditor: React.FC<CollaborativeEditorProps> = ({
  roomId,
  language,
  yText,
  provider,
  synced,
  collaborators,
  splitDirection,
  onToggleSplit,
  onCursorChange,
  onRunCode,
  onResetTemplate,
}) => {
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  const bindingRef = useRef<MonacoBinding | null>(null);
  const onRunCodeRef = useRef(onRunCode);
  onRunCodeRef.current = onRunCode;

  const onCursorChangeRef = useRef(onCursorChange);
  onCursorChangeRef.current = onCursorChange;

  const [editorReady, setEditorReady] = useState(false);
  const [fontSize, setFontSize] = useState(14);

  const langSpec = LANGUAGE_OPTIONS[language];

  // Dynamically generate per-peer remote cursor & floating nametag CSS
  const remoteCursorCss = useMemo(() => {
    return collaborators
      .filter((peer) => !peer.isLocal)
      .map((peer) => {
        const safeName = escapeCssContent(peer.name);
        return `
          .yRemoteSelection-${peer.clientId} {
            background-color: ${peer.color}38 !important;
          }
          .yRemoteSelectionHead-${peer.clientId} {
            border-color: ${peer.color} !important;
          }
          .yRemoteSelectionHead-${peer.clientId}::after {
            content: "${safeName}";
            background-color: ${peer.color};
          }
        `;
      })
      .join('\n');
  }, [collaborators]);

  // Bind Monaco model to Yjs CRDT text & awareness
  useEffect(() => {
    const editor = editorRef.current;
    if (!editorReady || !editor || !yText || !provider) return;

    const model = editor.getModel();
    if (!model) return;

    const binding = new MonacoBinding(
      yText,
      model,
      new Set([editor]),
      provider.awareness
    );
    bindingRef.current = binding;

    return () => {
      binding.destroy();
      bindingRef.current = null;
    };
  }, [editorReady, yText, provider]);

  // Sync Monaco syntax highlighting in-place without recreating the model
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (model) {
      monaco.editor.setModelLanguage(model, langSpec.monacoLanguage);
    }
  }, [langSpec.monacoLanguage, editorReady]);

  // Keep Monaco responsive when split pane resizes
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const id = requestAnimationFrame(() => editor.layout());
    return () => cancelAnimationFrame(id);
  }, [splitDirection]);

  const handleBeforeMount = (monaco: typeof Monaco) => {
    monaco.editor.defineTheme('paircode-vscode-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
        { token: 'keyword', foreground: '569CD6' },
        { token: 'string', foreground: 'CE9178' },
        { token: 'number', foreground: 'B5CEA8' },
        { token: 'type', foreground: '4EC9B0' },
        { token: 'function', foreground: 'DCDCAA' },
      ],
      colors: {
        'editor.background': '#1F1F1F',
        'editor.foreground': '#D4D4D4',
        'editor.lineHighlightBackground': '#282828',
        'editor.lineHighlightBorder': '#282828',
        'editor.selectionBackground': '#264F78',
        'editor.inactiveSelectionBackground': '#3A3D41',
        'editorLineNumber.foreground': '#6E7681',
        'editorLineNumber.activeForeground': '#CCCCCC',
        'editorCursor.foreground': '#AEAFAD',
        'editorIndentGuide.background1': '#2D2D2D',
        'editorIndentGuide.activeBackground1': '#4A4A4A',
        'editorGutter.background': '#1F1F1F',
        'editorWidget.background': '#252526',
        'editorWidget.border': '#3C3C3C',
        'scrollbarSlider.background': '#79797940',
        'scrollbarSlider.hoverBackground': '#79797970',
      },
    });
  };

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setEditorReady(true);

    // Ctrl+Enter / Cmd+Enter runs code directly inside Monaco
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunCodeRef.current();
    });

    const initialPos = editor.getPosition();
    if (initialPos) {
      onCursorChangeRef.current(initialPos.lineNumber, initialPos.column);
    }

    editor.onDidChangeCursorPosition((ev) => {
      onCursorChangeRef.current(ev.position.lineNumber, ev.position.column);
    });
  };

  const remoteCount = collaborators.filter((c) => !c.isLocal).length;

  return (
    <section
      aria-label="Collaborative Code Editor"
      className="flex h-full min-h-0 min-w-0 flex-col bg-[#1F1F1F]"
    >
      {/* Inject dynamic per-collaborator cursor colors & nametags */}
      <style>{remoteCursorCss}</style>

      {/* VS Code Editor Tab Strip */}
      <div className="flex h-[35px] shrink-0 items-center justify-between border-b border-[#2B2B2B] bg-[#181818] select-none">
        <div className="flex h-full items-center">
          {/* Active File Tab */}
          <div className="relative flex h-full items-center gap-2 border-r border-[#2B2B2B] bg-[#1F1F1F] px-3 text-[12px] text-white">
            <span className="absolute inset-x-0 top-0 h-[1.5px] bg-[#0078D4]" />
            <FileCode2 className="h-3.5 w-3.5" style={{ color: langSpec.badgeColor }} />
            <span className="font-mono font-medium">{langSpec.fileName}</span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                synced ? 'bg-[#4EC9B0]' : 'bg-[#CCA700]'
              }`}
              title={synced ? 'Yjs CRDT synced' : 'Synchronizing document...'}
            />
          </div>

          <div className="hidden items-center gap-2 px-3 text-[11px] text-[#8C8C8C] sm:flex">
            <span>{synced ? 'CRDT Synced' : 'Syncing...'}</span>
            {remoteCount > 0 && (
              <>
                <span className="text-[#3C3C3C]">•</span>
                <span className="text-[#4EC9B0]">
                  {remoteCount} remote {remoteCount === 1 ? 'cursor' : 'cursors'} live
                </span>
              </>
            )}
          </div>
        </div>

        {/* Editor Actions: Template Reset, Font Size, Split Orientation */}
        <div className="flex items-center gap-1 pr-2">
          <button
            type="button"
            onClick={onResetTemplate}
            title={`Load default ${langSpec.label} starter code`}
            className="flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] text-[#9D9D9D] hover:bg-[#2A2D2E] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden xl:inline">Starter</span>
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-[#2B2B2B]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setFontSize((s) => Math.max(11, s - 1))}
            title="Decrease editor font size"
            aria-label="Decrease editor font size"
            className="rounded-sm p-1 text-[#9D9D9D] hover:bg-[#2A2D2E] hover:text-white"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="w-6 text-center font-mono text-[10px] tabular-nums text-[#8C8C8C]">
            {fontSize}
          </span>
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.min(22, s + 1))}
            title="Increase editor font size"
            aria-label="Increase editor font size"
            className="rounded-sm p-1 text-[#9D9D9D] hover:bg-[#2A2D2E] hover:text-white"
          >
            <Plus className="h-3 w-3" />
          </button>

          <span className="mx-0.5 hidden h-3.5 w-px bg-[#2B2B2B] lg:inline-block" />

          <div className="hidden items-center lg:flex">
            <button
              type="button"
              onClick={() => onToggleSplit('horizontal')}
              title="Split Output Panel Right"
              aria-label="Split Output Panel Right"
              className={`rounded-sm p-1 ${
                splitDirection === 'horizontal'
                  ? 'bg-[#2A2D2E] text-white'
                  : 'text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onToggleSplit('vertical')}
              title="Split Output Panel Bottom"
              aria-label="Split Output Panel Bottom"
              className={`rounded-sm p-1 ${
                splitDirection === 'vertical'
                  ? 'bg-[#2A2D2E] text-white'
                  : 'text-[#8C8C8C] hover:bg-[#2A2D2E] hover:text-white'
              }`}
            >
              <Rows2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* VS Code Breadcrumb Bar */}
      <div className="flex h-[22px] shrink-0 items-center justify-between border-b border-[#262626] bg-[#1F1F1F] px-3 text-[11px] text-[#8C8C8C] select-none">
        <div className="flex items-center gap-1 font-mono">
          <span>rooms</span>
          <ChevronRight className="h-3 w-3 text-[#5A5A5A]" />
          <span>{roomId}</span>
          <ChevronRight className="h-3 w-3 text-[#5A5A5A]" />
          <span className="text-[#CCCCCC]">{langSpec.fileName}</span>
        </div>
        <span className="hidden font-mono text-[10px] text-[#6E7681] sm:inline">
          {langSpec.runtimeVersion}
        </span>
      </div>

      {/* Monaco Editor Canvas */}
      <div className="relative min-h-0 flex-1">
        <Editor
          height="100%"
          width="100%"
          path={`file:///${roomId}/workspace`}
          defaultLanguage={langSpec.monacoLanguage}
          theme="paircode-vscode-dark"
          beforeMount={handleBeforeMount}
          onMount={handleMount}
          loading={
            <div className="flex h-full items-center justify-center bg-[#1F1F1F] font-mono text-[12px] text-[#8C8C8C]">
              Initializing Monaco Editor...
            </div>
          }
          options={{
            fontSize,
            fontFamily:
              '"JetBrains Mono", "Cascadia Code", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace',
            fontLigatures: true,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            cursorSmoothCaretAnimation: 'on',
            renderWhitespace: 'selection',
            bracketPairColorization: { enabled: true },
            automaticLayout: true,
            tabSize: 4,
            padding: { top: 22, bottom: 20 },
            lineNumbersMinChars: 3,
            glyphMargin: false,
            folding: true,
            overviewRulerBorder: false,
          }}
        />
      </div>
    </section>
  );
};
