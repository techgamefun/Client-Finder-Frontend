"use client";

import { useEffect, useMemo, useRef } from "react";
import { Node, type Editor } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type NodeViewProps,
} from "@tiptap/react";
import {
  Bold,
  Italic,
  Link as LinkIcon,
  List,
  Sparkles,
} from "lucide-react";
import type { EmailTemplateVariableMetadata } from "@/lib/api";
import {
  buildEmailEditorHtml,
  getEmailSampleValue,
  normalizeEmailMergeToken,
  sanitizeEmailEditorHtml,
  type SampleContactId,
} from "./email-template-editor-utils";

function MergeFieldView({ node }: NodeViewProps) {
  const { token, label, sampleValue, showSampleData } = node.attrs as {
    token: string;
    label: string;
    sampleValue: string;
    showSampleData: boolean;
  };
  return (
    <NodeViewWrapper
      as="span"
      className="template-merge-chip"
      contentEditable={false}
      data-merge-field={token}
      title={label}
    >
      {showSampleData ? sampleValue : token}
    </NodeViewWrapper>
  );
}

const MergeFieldNode = Node.create({
  name: "mergeField",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      token: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-merge-field") ?? "",
        renderHTML: (attributes) => ({ "data-merge-field": attributes.token }),
      },
      label: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-merge-label") ?? "",
        renderHTML: (attributes) => ({ "data-merge-label": attributes.label }),
      },
      sampleValue: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-sample-value") ?? "",
        renderHTML: (attributes) => ({ "data-sample-value": attributes.sampleValue }),
      },
      showSampleData: {
        default: false,
        parseHTML: (element) => element.getAttribute("data-show-sample-data") !== "false",
        renderHTML: (attributes) => ({
          "data-show-sample-data": String(attributes.showSampleData),
        }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-merge-field]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const text = node.attrs.showSampleData
      ? node.attrs.sampleValue
      : node.attrs.token;
    return ["span", { ...HTMLAttributes, class: "template-merge-chip" }, text];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MergeFieldView);
  },
});

const extensions = [
  StarterKit.configure({ link: false }),
  Link.configure({ openOnClick: false }),
  Placeholder.configure({ placeholder: "Write your email…" }),
  MergeFieldNode,
];

export function insertEmailMergeField(
  editor: Editor,
  variable: EmailTemplateVariableMetadata,
  sampleContactId: SampleContactId,
  showSampleData: boolean,
) {
  const { from, to } = editor.state.selection;
  const before = editor.state.doc.textBetween(Math.max(0, from - 2), from, "\n", "\ufffc");
  const insertFrom = from === to && before.endsWith("{{") ? from - 2 : from;
  const token = normalizeEmailMergeToken(variable.placeholder);
  const path = variable.path;
  editor
    .chain()
    .focus()
    .deleteRange({ from: insertFrom, to })
    .insertContent({
      type: "mergeField",
      attrs: {
        token,
        label: variable.label,
        sampleValue: getEmailSampleValue(path, sampleContactId),
        showSampleData,
      },
    })
    .run();
}

export function EmailTemplateRichEditor({
  value,
  variables,
  sampleContactId = "priya",
  showSampleData = false,
  focused = false,
  onChange,
  onFocus = () => undefined,
  onBlur = () => undefined,
  onRequestFieldPicker = () => undefined,
  onWriteWithAI = () => undefined,
  onEditorReady = () => undefined,
  label,
}: {
  value: string;
  variables: EmailTemplateVariableMetadata[];
  sampleContactId?: SampleContactId;
  showSampleData?: boolean;
  focused?: boolean;
  onChange: (value: string) => void;
  onFocus?: (editor: Editor) => void;
  onBlur?: () => void;
  onRequestFieldPicker?: (editor: Editor) => void;
  onWriteWithAI?: () => void;
  onEditorReady?: (editor: Editor | null) => void;
  label: string;
  editorRef?: (element: HTMLDivElement | null) => void;
}) {
  const rawValueRef = useRef(value);
  const callbacksRef = useRef({
    onChange,
    onFocus,
    onBlur,
    onRequestFieldPicker,
    onEditorReady,
  });
  const initialContent = useMemo(
    () => buildEmailEditorHtml(value, variables, sampleContactId, showSampleData),
    [sampleContactId, showSampleData, value, variables],
  );
  const editor = useEditor({
    extensions,
    content: initialContent,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        class: "template-rich-text-editor",
        role: "textbox",
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      const raw = sanitizeEmailEditorHtml(currentEditor.getHTML());
      rawValueRef.current = raw;
      callbacksRef.current.onChange(raw);
      const { from } = currentEditor.state.selection;
      const before = currentEditor.state.doc.textBetween(
        Math.max(0, from - 2),
        from,
        "\n",
        "\ufffc",
      );
      if (before.endsWith("{{")) {
        callbacksRef.current.onRequestFieldPicker(currentEditor);
      }
    },
    onFocus: ({ editor: currentEditor }) =>
      callbacksRef.current.onFocus(currentEditor),
    onBlur: () => callbacksRef.current.onBlur(),
    onSelectionUpdate: ({ editor: currentEditor }) => {
      if (currentEditor.isFocused) callbacksRef.current.onFocus(currentEditor);
    },
    onCreate: ({ editor: currentEditor }) => {
      rawValueRef.current = value;
      callbacksRef.current.onEditorReady(currentEditor);
    },
    onDestroy: () => callbacksRef.current.onEditorReady(null),
  });

  useEffect(() => {
    callbacksRef.current = {
      onChange,
      onFocus,
      onBlur,
      onRequestFieldPicker,
      onEditorReady,
    };
  }, [onBlur, onChange, onEditorReady, onFocus, onRequestFieldPicker]);

  useEffect(() => {
    if (!editor || rawValueRef.current === value) return;
    editor.commands.setContent(
      buildEmailEditorHtml(value, variables, sampleContactId, showSampleData),
      { emitUpdate: false },
    );
    rawValueRef.current = value;
  }, [editor, sampleContactId, showSampleData, value, variables]);

  useEffect(() => {
    if (!editor) return;
    let transaction = editor.state.tr;
    editor.state.doc.descendants((node, position) => {
      if (node.type.name !== "mergeField") return;
      const nextAttrs = {
        ...node.attrs,
        sampleValue: getEmailSampleValue(node.attrs.token, sampleContactId),
        showSampleData,
      };
      if (
        nextAttrs.sampleValue !== node.attrs.sampleValue ||
        nextAttrs.showSampleData !== node.attrs.showSampleData
      ) {
        transaction = transaction.setNodeMarkup(position, undefined, nextAttrs);
      }
    });
    if (transaction.docChanged) editor.view.dispatch(transaction);
  }, [editor, sampleContactId, showSampleData]);

  if (!editor) {
    return <div aria-label={label} className="template-rich-text-editor" />;
  }

  function runCommand(command: "bold" | "italic" | "bulletList") {
    const activeEditor = editor;
    if (!activeEditor) return;
    const chain = activeEditor.chain().focus();
    if (command === "bold") chain.toggleBold().run();
    if (command === "italic") chain.toggleItalic().run();
    if (command === "bulletList") chain.toggleBulletList().run();
  }

  return (
    <div
      className={`email-template-tiptap-block${focused ? " is-focused" : ""}`}
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLElement)) return;
        const command = event.target.closest<HTMLButtonElement>("[data-editor-command]");
        if (command) event.preventDefault();
      }}
    >
      {focused && (
        <div aria-label="Text formatting" className="email-template-floating-toolbar">
          <button
            aria-label="Bold"
            data-editor-command
            onClick={() => runCommand("bold")}
            title="Bold"
            type="button"
          >
            <Bold aria-hidden="true" size={16} />
          </button>
          <button
            aria-label="Italic"
            data-editor-command
            onClick={() => runCommand("italic")}
            title="Italic"
            type="button"
          >
            <Italic aria-hidden="true" size={16} />
          </button>
          <button
            aria-label="Add link"
            data-editor-command
            onClick={() => {
              const href = window.prompt("Enter a link URL");
              if (!href) return;
              try {
                const url = new URL(href);
                if (!["http:", "https:", "mailto:"].includes(url.protocol)) return;
                editor.chain().focus().setLink({ href }).run();
              } catch {
                return;
              }
            }}
            title="Add link"
            type="button"
          >
            <LinkIcon aria-hidden="true" size={16} />
          </button>
          <button
            aria-label="Bulleted list"
            data-editor-command
            onClick={() => runCommand("bulletList")}
            title="Bulleted list"
            type="button"
          >
            <List aria-hidden="true" size={16} />
          </button>
          <button
            aria-label="Insert field"
            data-editor-command
            onClick={() => onRequestFieldPicker(editor)}
            title="Insert field"
            type="button"
          >
            {"{{ }}" }
          </button>
          <button
            aria-label="Write with AI"
            data-editor-command
            onClick={onWriteWithAI}
            title="Write with AI"
            type="button"
          >
            <Sparkles aria-hidden="true" size={16} />
          </button>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
