import { useEffect, useRef } from "react";
import { Compartment, EditorState, EditorSelection } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { syntaxHighlighting, indentOnInput, bracketMatching, foldGutter, foldKeymap, HighlightStyle, StreamLanguage } from "@codemirror/language";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { autocompletion, closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { tags } from "@lezer/highlight";

// ── Catppuccin Latte / Mocha themes ─────────────────────────────

const latteTheme = EditorView.theme(
  {
    "&": {
      color: "#4c4f69",
      backgroundColor: "#eff1f5",
      fontSize: "13px",
      fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', Menlo, monospace",
    },
    ".cm-content": { caretColor: "#dc8a78" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#dc8a78" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
      { backgroundColor: "#bcc0cc" },
    ".cm-panels": { backgroundColor: "#e6e9ef", color: "#4c4f69" },
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid #ccd0da" },
    ".cm-panels.cm-panels-bottom": { borderTop: "1px solid #ccd0da" },
    ".cm-searchMatch": { backgroundColor: "#acb0be66", outline: "1px solid #acb0be" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "#1e66f533" },
    ".cm-activeLine": { backgroundColor: "#e6e9ef" },
    ".cm-selectionMatch": { backgroundColor: "#acb0be44" },
    "&.cm-focused .cm-matchingBracket": {
      backgroundColor: "#acb0be66",
      outline: "1px solid #1e66f5",
    },
    ".cm-gutters": {
      backgroundColor: "#e6e9ef",
      color: "#8c8fa1",
      border: "none",
      borderRight: "1px solid #ccd0da",
    },
    ".cm-activeLineGutter": { backgroundColor: "#eff1f5", color: "#6c6f85" },
    ".cm-foldPlaceholder": {
      backgroundColor: "#ccd0da",
      color: "#6c6f85",
      border: "none",
    },
    ".cm-tooltip": {
      backgroundColor: "#eff1f5",
      border: "1px solid #ccd0da",
      color: "#4c4f69",
    },
    ".cm-tooltip .cm-tooltip-arrow:before": { borderTopColor: "#ccd0da" },
    ".cm-tooltip .cm-tooltip-arrow:after": { borderTopColor: "#eff1f5" },
    ".cm-tooltip-autocomplete": {
      "& > ul > li[aria-selected]": { backgroundColor: "#bcc0cc" },
    },
    // Search panel styling
    ".cm-panel.cm-search": {
      backgroundColor: "#e6e9ef",
      padding: "4px 8px",
    },
    ".cm-panel.cm-search input": {
      backgroundColor: "#eff1f5",
      border: "1px solid #bcc0cc",
      color: "#4c4f69",
      borderRadius: "3px",
      padding: "2px 6px",
    },
    ".cm-panel.cm-search button": {
      backgroundColor: "#ccd0da",
      border: "1px solid #bcc0cc",
      color: "#4c4f69",
      borderRadius: "3px",
      cursor: "pointer",
    },
    ".cm-panel.cm-search label": { color: "#6c6f85" },
  },
  { dark: false }
);

const mochaTheme = EditorView.theme(
  {
    "&": {
      color: "#cdd6f4",
      backgroundColor: "#1e1e2e",
      fontSize: "13px",
      fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', Menlo, monospace",
    },
    ".cm-content": { caretColor: "#f5e0dc" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#f5e0dc" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "#45475a",
    },
    ".cm-panels": { backgroundColor: "#181825", color: "#cdd6f4" },
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid #313244" },
    ".cm-panels.cm-panels-bottom": { borderTop: "1px solid #313244" },
    ".cm-searchMatch": { backgroundColor: "#f9e2af44", outline: "1px solid #f9e2af" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "#89b4fa55" },
    ".cm-activeLine": { backgroundColor: "#313244" },
    ".cm-selectionMatch": { backgroundColor: "#585b7066" },
    "&.cm-focused .cm-matchingBracket": {
      backgroundColor: "#585b7066",
      outline: "1px solid #89b4fa",
    },
    ".cm-gutters": {
      backgroundColor: "#181825",
      color: "#6c7086",
      border: "none",
      borderRight: "1px solid #313244",
    },
    ".cm-activeLineGutter": { backgroundColor: "#313244", color: "#a6adc8" },
    ".cm-foldPlaceholder": {
      backgroundColor: "#45475a",
      color: "#a6adc8",
      border: "none",
    },
    ".cm-tooltip": {
      backgroundColor: "#1e1e2e",
      border: "1px solid #45475a",
      color: "#cdd6f4",
    },
    ".cm-tooltip .cm-tooltip-arrow:before": { borderTopColor: "#45475a" },
    ".cm-tooltip .cm-tooltip-arrow:after": { borderTopColor: "#1e1e2e" },
    ".cm-tooltip-autocomplete": {
      "& > ul > li[aria-selected]": { backgroundColor: "#45475a" },
    },
    ".cm-panel.cm-search": {
      backgroundColor: "#181825",
      padding: "4px 8px",
    },
    ".cm-panel.cm-search input": {
      backgroundColor: "#1e1e2e",
      border: "1px solid #45475a",
      color: "#cdd6f4",
      borderRadius: "3px",
      padding: "2px 6px",
    },
    ".cm-panel.cm-search button": {
      backgroundColor: "#313244",
      border: "1px solid #45475a",
      color: "#cdd6f4",
      borderRadius: "3px",
      cursor: "pointer",
    },
    ".cm-panel.cm-search label": { color: "#a6adc8" },
  },
  { dark: true }
);

const latteHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: "#8839ef" },
  { tag: tags.operator, color: "#04a5e5" },
  { tag: tags.special(tags.variableName), color: "#d20f39" },
  { tag: tags.typeName, color: "#df8e1d" },
  { tag: tags.atom, color: "#fe640b" },
  { tag: tags.number, color: "#fe640b" },
  { tag: tags.definition(tags.variableName), color: "#1e66f5" },
  { tag: tags.string, color: "#40a02b" },
  { tag: tags.special(tags.string), color: "#40a02b" },
  { tag: tags.comment, color: "#8c8fa1", fontStyle: "italic" },
  { tag: tags.variableName, color: "#4c4f69" },
  { tag: tags.tagName, color: "#1e66f5" },
  { tag: tags.bracket, color: "#7c7f93" },
  { tag: tags.meta, color: "#dc8a78" },
  { tag: tags.link, color: "#1e66f5", textDecoration: "underline" },
  { tag: tags.heading, color: "#1e66f5", fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.bool, color: "#fe640b" },
  { tag: tags.regexp, color: "#d20f39" },
  { tag: tags.className, color: "#df8e1d" },
  { tag: tags.propertyName, color: "#1e66f5" },
  { tag: tags.function(tags.variableName), color: "#1e66f5" },
  { tag: tags.self, color: "#d20f39" },
]);

const mochaHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: "#cba6f7" },
  { tag: tags.operator, color: "#89dceb" },
  { tag: tags.special(tags.variableName), color: "#f38ba8" },
  { tag: tags.typeName, color: "#f9e2af" },
  { tag: tags.atom, color: "#fab387" },
  { tag: tags.number, color: "#fab387" },
  { tag: tags.definition(tags.variableName), color: "#89b4fa" },
  { tag: tags.string, color: "#a6e3a1" },
  { tag: tags.special(tags.string), color: "#a6e3a1" },
  { tag: tags.comment, color: "#7f849c", fontStyle: "italic" },
  { tag: tags.variableName, color: "#cdd6f4" },
  { tag: tags.tagName, color: "#89b4fa" },
  { tag: tags.bracket, color: "#9399b2" },
  { tag: tags.meta, color: "#f5c2e7" },
  { tag: tags.link, color: "#89b4fa", textDecoration: "underline" },
  { tag: tags.heading, color: "#89b4fa", fontWeight: "bold" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.bool, color: "#fab387" },
  { tag: tags.regexp, color: "#f38ba8" },
  { tag: tags.className, color: "#f9e2af" },
  { tag: tags.propertyName, color: "#89b4fa" },
  { tag: tags.function(tags.variableName), color: "#89b4fa" },
  { tag: tags.self, color: "#f38ba8" },
]);

const themeCompartment = new Compartment();
const highlightCompartment = new Compartment();

// ── Component ───────────────────────────────────────────────────

export interface JumpTarget {
  line: number;   // 1-indexed
  ch: number;     // 0-indexed char offset within the line
  length: number; // selection length
  key: number;    // increment to re-trigger jump to same position
}

interface Props {
  source: string | null;
  loading: boolean;
  onSourceChange: (newSource: string) => void;
  jumpTo?: JumpTarget | null;
  insertRequest?: { key: number; text: string } | null;
  darkMode?: boolean;
}

export function CodeEditorPanel({ source, loading, onSourceChange, jumpTo, insertRequest, darkMode = false }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onSourceChange);
  onChangeRef.current = onSourceChange;
  // Flag to suppress onChange during programmatic doc swaps
  const suppressChangeRef = useRef(false);
  const lastInsertedKeyRef = useRef<number | null>(null);

  // Create the editor when container is available
  // We track whether the editor has been created to avoid double-creation
  const editorCreated = useRef(false);

  useEffect(() => {
    if (!containerRef.current || editorCreated.current) return;

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged && !suppressChangeRef.current) {
        onChangeRef.current(update.state.doc.toString());
      }
    });

    const state = EditorState.create({
      doc: source ?? "",
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        highlightSelectionMatches(),
        StreamLanguage.define(ruby),
        themeCompartment.of(darkMode ? mochaTheme : latteTheme),
        highlightCompartment.of(syntaxHighlighting(darkMode ? mochaHighlight : latteHighlight)),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          indentWithTab,
        ]),
        updateListener,
        EditorView.lineWrapping,
        EditorState.tabSize.of(2),
      ],
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;
    editorCreated.current = true;

    return () => {
      view.destroy();
      viewRef.current = null;
      editorCreated.current = false;
    };
    // Re-run when source becomes non-null (editor container appears)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source !== null]);

  // Update CodeMirror's theme live when the application theme changes.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        themeCompartment.reconfigure(darkMode ? mochaTheme : latteTheme),
        highlightCompartment.reconfigure(
          syntaxHighlighting(darkMode ? mochaHighlight : latteHighlight)
        ),
      ],
    });
  }, [darkMode]);

  // Insert a selected library snippet at the current editor selection.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || source === null || loading || !insertRequest) return;
    if (lastInsertedKeyRef.current === insertRequest.key) return;
    lastInsertedKeyRef.current = insertRequest.key;
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: insertRequest.text },
      selection: { anchor: from + insertRequest.text.length },
    });
    view.focus();
  }, [insertRequest?.key, source, loading]);

  // Swap document when source changes, then apply any pending jump target.
  // Keying off both `source` and `jumpTo` ensures navigation to the same
  // position in the same script also works (key field makes jumpTo unique).
  useEffect(() => {
    const view = viewRef.current;
    if (!view || source === null) return;

    const currentDoc = view.state.doc.toString();
    if (currentDoc !== source) {
      suppressChangeRef.current = true;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: source },
      });
      suppressChangeRef.current = false;
    }

    if (jumpTo) {
      const doc = view.state.doc;
      const lineNum = Math.min(Math.max(1, jumpTo.line), doc.lines);
      const lineObj = doc.line(lineNum);
      const from = lineObj.from + Math.min(jumpTo.ch, lineObj.length);
      const to   = Math.min(from + jumpTo.length, lineObj.to);
      view.dispatch({
        selection: EditorSelection.range(from, to),
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
      view.focus();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, jumpTo]);

  return (
    <div className="script-code-panel">
      {loading && <div className="script-code-loading">Loading script...</div>}
      {!loading && source === null && (
        <div className="script-code-empty">Select a script to edit</div>
      )}
      <div
        className="script-code-editor"
        ref={containerRef}
        style={{ display: source !== null && !loading ? undefined : "none" }}
      />
    </div>
  );
}
