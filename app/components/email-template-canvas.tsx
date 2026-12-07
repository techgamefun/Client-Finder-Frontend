"use client";

import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import Link from "next/link";
import Image from "next/image";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import * as Popover from "@radix-ui/react-popover";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Image as ImageIcon,
  Minus,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { Editor } from "@tiptap/core";
import { toast } from "sonner";
import type {
  EmailTemplateInput,
  EmailTemplateVariableMetadata,
} from "@/lib/api";
import {
  createEmailBuilderBlock,
  normalizeEmailMergeToken,
  renderEmailBuilderBlocks,
  renderEmailTemplateWithSampleData,
  type EmailBuilderBlock,
  type EmailBuilderBlockType,
  type SampleContactId,
} from "./email-template-editor-utils";
import {
  EmailTemplateRichEditor,
  insertEmailMergeField,
} from "./email-template-rich-editor";
import { EmailTemplateFieldPicker } from "./email-template-field-picker";

type SaveStatus = "saving" | "saved" | "error";
type CanvasMode = "visual" | "html";

interface EmailTemplateCanvasProps {
  draft: EmailTemplateInput;
  blocks: EmailBuilderBlock[];
  selectedBlockId: string | null;
  variables: EmailTemplateVariableMetadata[];
  mode: CanvasMode;
  saveStatus: SaveStatus;
  saveError: string | null;
  savePending: boolean;
  isAdmin: boolean;
  isDirty: boolean;
  onDraftChange: (draft: EmailTemplateInput) => void;
  onBlocksChange: (blocks: EmailBuilderBlock[]) => void;
  onSelectedBlockChange: (id: string | null) => void;
  onModeChange: (mode: CanvasMode) => void;
  onSave: () => void;
  onRetryDraftSave: () => void;
  onSendTest: () => void;
  onWriteWithAI: () => void;
  onDiscard: () => void;
  onParseHtml: () => boolean;
}

function isSafeEmailUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "https:" || protocol === "http:" || protocol === "mailto:";
  } catch {
    return false;
  }
}

function blockText(block: EmailBuilderBlock) {
  return block.text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function sampleName(id: SampleContactId) {
  if (id === "jordan") return "Jordan Lee";
  if (id === "alex") return "Alex Morgan";
  return "Priya Shah";
}

function sampleEmail(id: SampleContactId) {
  const firstName = sampleName(id).split(" ")[0].toLowerCase();
  return `${firstName}@northstar.example`;
}

function fieldToken(variable: EmailTemplateVariableMetadata) {
  return normalizeEmailMergeToken(variable.placeholder);
}

function isBodyPresent(blocks: EmailBuilderBlock[], htmlBody: string, mode: CanvasMode) {
  if (mode === "html") {
    return htmlBody.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").trim().length > 0;
  }
  return blocks.some((block) => {
    if (block.type === "divider") return false;
    if (block.type === "image") return Boolean(block.url?.trim());
    return Boolean(blockText(block));
  });
}

function AddBlockMenu({
  onAdd,
  label = "Add block",
}: {
  onAdd: (type: EmailBuilderBlockType) => void;
  label?: string;
}) {
  const options: {
    type: EmailBuilderBlockType;
    label: string;
    icon: typeof Plus;
  }[] = [
    { type: "paragraph", label: "Text", icon: Plus },
    { type: "button", label: "Button", icon: Plus },
    { type: "image", label: "Image", icon: ImageIcon },
    { type: "divider", label: "Divider", icon: Minus },
  ];
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button className="email-canvas-add-trigger" type="button">
          <Plus aria-hidden="true" size={16} />
          {label}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="center"
          className="email-canvas-add-menu"
          side="bottom"
          sideOffset={8}
        >
          {options.map(({ type, label: optionLabel, icon: Icon }) => (
            <button
              key={type}
              onClick={() => onAdd(type)}
              type="button"
            >
              <Icon aria-hidden="true" size={16} />
              {optionLabel}
            </button>
          ))}
          <Popover.Arrow className="email-canvas-popover-arrow" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SortableEmailBlock({
  block,
  index,
  focused,
  sampleContactId,
  showSampleData,
  variables,
  onFocus,
  onChange,
  onSettingsChange,
  onDelete,
  onMove,
  onRequestFieldPicker,
  onWriteWithAI,
  onEditorReady,
}: {
  block: EmailBuilderBlock;
  index: number;
  focused: boolean;
  sampleContactId: SampleContactId;
  showSampleData: boolean;
  variables: EmailTemplateVariableMetadata[];
  onFocus: (editor: Editor) => void;
  onChange: (value: string) => void;
  onSettingsChange: (update: Partial<EmailBuilderBlock>) => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
  onRequestFieldPicker: (editor: Editor) => void;
  onWriteWithAI: () => void;
  onEditorReady: (editor: Editor | null) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: block.id });
  const style = {
    transform: transform
      ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`
      : undefined,
    transition,
  };
  const label = block.type === "paragraph" ? "Text" : block.type;

  return (
    <article
      aria-label={`${label} block ${index + 1}`}
      className={`email-canvas-block email-canvas-block-${block.type}${focused ? " is-selected" : ""}${isDragging ? " is-dragging" : ""}`}
      data-block-id={block.id}
      ref={setNodeRef}
      style={style}
    >
      <div className="email-canvas-block-controls">
        <button
          aria-label={`Drag ${label} block`}
          className="email-canvas-icon-button email-canvas-drag-handle"
          title="Drag to reorder"
          type="button"
          {...attributes}
          {...listeners}
        >
          <GripVertical aria-hidden="true" size={18} />
        </button>
        <button
          aria-label={`Move ${label} block up`}
          className="email-canvas-icon-button"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          title="Move up"
          type="button"
        >
          <ChevronUp aria-hidden="true" size={17} />
        </button>
        <button
          aria-label={`Move ${label} block down`}
          className="email-canvas-icon-button"
          onClick={() => onMove(1)}
          title="Move down"
          type="button"
        >
          <ChevronDown aria-hidden="true" size={17} />
        </button>
        <button
          aria-label={`Delete ${label} block`}
          className="email-canvas-icon-button"
          onClick={onDelete}
          title="Delete block"
          type="button"
        >
          <Trash2 aria-hidden="true" size={16} />
        </button>
      </div>

      {block.type === "divider" ? (
        <hr className="email-canvas-divider" />
      ) : block.type === "image" ? (
        <div className="email-canvas-image-block">
          {block.url ? (
            <Image
              alt={block.altText ?? ""}
              height={360}
              src={block.url}
              unoptimized
              width={600}
            />
          ) : (
            <div className="email-canvas-image-empty">
              <ImageIcon aria-hidden="true" size={20} />
              <span>Add an image URL below</span>
            </div>
          )}
          {focused && (
            <div className="email-canvas-block-settings">
              <label>
                Image URL
                <input
                  aria-label="Image URL"
                  onChange={(event) => onSettingsChange({ url: event.target.value })}
                  placeholder="https://example.com/image.jpg"
                  value={block.url ?? ""}
                />
              </label>
              <label>
                Alternative text
                <input
                  aria-label="Image alternative text"
                  onChange={(event) => onSettingsChange({ altText: event.target.value })}
                  placeholder="Describe the image"
                  value={block.altText ?? ""}
                />
              </label>
            </div>
          )}
        </div>
      ) : (
        <div className={block.type === "button" ? "email-canvas-button-block" : undefined}>
          <EmailTemplateRichEditor
            focused={focused}
            label={`${label} block content`}
            onBlur={() => undefined}
            onChange={onChange}
            onEditorReady={onEditorReady}
            onFocus={onFocus}
            onRequestFieldPicker={onRequestFieldPicker}
            onWriteWithAI={onWriteWithAI}
            sampleContactId={sampleContactId}
            showSampleData={showSampleData}
            value={block.text}
            variables={variables}
          />
          {block.type === "button" && focused && (
            <label className="email-canvas-button-link">
              Button link
              <input
                aria-label="Button link"
                onChange={(event) => onSettingsChange({ url: event.target.value })}
                placeholder="https://example.com"
                value={block.url ?? ""}
              />
            </label>
          )}
        </div>
      )}
    </article>
  );
}

export function EmailTemplateCanvas({
  draft,
  blocks,
  selectedBlockId,
  variables,
  mode,
  saveStatus,
  saveError,
  savePending,
  isAdmin,
  isDirty,
  onDraftChange,
  onBlocksChange,
  onSelectedBlockChange,
  onModeChange,
  onSave,
  onRetryDraftSave,
  onSendTest,
  onWriteWithAI,
  onDiscard,
  onParseHtml,
}: EmailTemplateCanvasProps) {
  const sampleContactId: SampleContactId = "priya";
  const nameInputRef = useRef<HTMLInputElement>(null);
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const htmlInputRef = useRef<HTMLTextAreaElement>(null);
  const editorMapRef = useRef(new Map<string, Editor>());
  const focusedEditorRef = useRef<Editor | null>(null);
  const [fieldPickerOpen, setFieldPickerOpen] = useState(false);
  const [fieldPickerTarget, setFieldPickerTarget] = useState<
    { type: "subject" } | { type: "block"; id: string } | null
  >(null);
  const [touched, setTouched] = useState({ name: false, subject: false, body: false });
  const [saveAttempted, setSaveAttempted] = useState(false);
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");
  const [modeWarningShown, setModeWarningShown] = useState(false);
  const [validationMessage, setValidationMessage] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const showSampleData = false;

  const subjectError =
    (touched.subject || saveAttempted) && !draft.subject.trim()
      ? "Add a subject line."
      : "";
  const nameError =
    (touched.name || saveAttempted) && !draft.name.trim()
      ? "Add a template name."
      : "";
  const bodyError =
    (touched.body || saveAttempted) && !isBodyPresent(blocks, draft.body_content, mode)
      ? "Add your email message."
      : "";
  const invalidActionBlock = blocks.find(
    (block) =>
      (block.type === "button" &&
        (!blockText(block) || !isSafeEmailUrl(block.url ?? ""))) ||
      (block.type === "image" && !isSafeEmailUrl(block.url ?? "")),
  );
  const sampleSubject = useMemo(
    () => renderEmailTemplateWithSampleData(draft.subject, sampleContactId),
    [draft.subject, sampleContactId],
  );
  const canSend = !savePending && !isDirty;

  function updateDraftField(field: keyof EmailTemplateInput, value: string) {
    onDraftChange({ ...draft, [field]: value });
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveAttempted(true);
    setTouched({ name: true, subject: true, body: true });
    setValidationMessage("");
    if (!draft.name.trim()) {
      nameInputRef.current?.focus();
      return;
    }
    if (!draft.subject.trim()) {
      subjectInputRef.current?.focus();
      return;
    }
    if (!isBodyPresent(blocks, draft.body_content, mode)) {
      setValidationMessage("Add your email message before saving.");
      editorMapRef.current.get(blocks[0]?.id)?.commands.focus();
      return;
    }
    if (invalidActionBlock) {
      setValidationMessage(
        invalidActionBlock.type === "button"
          ? "Add a button label and a valid link before saving."
          : "Add a valid image URL before saving.",
      );
      onSelectedBlockChange(invalidActionBlock.id);
      return;
    }
    onSave();
  }

  function addBlock(type: EmailBuilderBlockType) {
    const defaultText = type === "button" ? "Learn more" : type === "paragraph" ? "Start writing…" : "";
    const block = createEmailBuilderBlock(type, defaultText);
    onBlocksChange([...blocks, block]);
    onSelectedBlockChange(block.id);
  }

  function removeBlock(id: string) {
    const index = blocks.findIndex((block) => block.id === id);
    const removed = blocks[index];
    if (!removed) return;
    onBlocksChange(blocks.filter((block) => block.id !== id));
    if (selectedBlockId === id) {
      onSelectedBlockChange(blocks[index + 1]?.id ?? blocks[index - 1]?.id ?? null);
    }
    toast("Block deleted", {
      action: {
        label: "Undo",
        onClick: () => {
          const restored = [...blocks];
          restored.splice(index, 0, removed);
          onBlocksChange(restored);
          onSelectedBlockChange(id);
        },
      },
    });
  }

  function updateBlock(id: string, update: Partial<EmailBuilderBlock>) {
    onBlocksChange(blocks.map((block) => (block.id === id ? { ...block, ...update } : block)));
  }

  function moveBlock(id: string, direction: -1 | 1) {
    const currentIndex = blocks.findIndex((block) => block.id === id);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= blocks.length) return;
    onBlocksChange(arrayMove(blocks, currentIndex, targetIndex));
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = blocks.findIndex((block) => block.id === active.id);
    const to = blocks.findIndex((block) => block.id === over.id);
    if (from >= 0 && to >= 0) onBlocksChange(arrayMove(blocks, from, to));
  }

  function requestPickerForEditor(editor: Editor) {
    const target = Array.from(editorMapRef.current.entries()).find(([, candidate]) =>
      candidate === editor,
    );
    if (target) {
      onSelectedBlockChange(target[0]);
      setFieldPickerTarget({ type: "block", id: target[0] });
    }
    setFieldPickerOpen(true);
  }

  function selectField(variable: EmailTemplateVariableMetadata) {
    const token = fieldToken(variable);
    if (fieldPickerTarget?.type === "subject") {
      const input = subjectInputRef.current;
      if (!input) return;
      let start = input.selectionStart ?? input.value.length;
      let end = input.selectionEnd ?? start;
      if (input.value.slice(0, start).endsWith("{{")) {
        start -= 2;
        end = Math.max(start, end - 2);
      }
      const next = input.value.slice(0, start) + token + input.value.slice(end);
      updateDraftField("subject", next);
      window.requestAnimationFrame(() => {
        input.focus();
        input.setSelectionRange(start + token.length, start + token.length);
      });
    } else if (fieldPickerTarget?.type === "block") {
      const editor = editorMapRef.current.get(fieldPickerTarget.id);
      if (editor) insertEmailMergeField(editor, variable, sampleContactId, showSampleData);
    } else if (focusedEditorRef.current) {
      insertEmailMergeField(
        focusedEditorRef.current,
        variable,
        sampleContactId,
        showSampleData,
      );
    }
    setFieldPickerOpen(false);
  }

  function handleSubjectKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.currentTarget.value.slice(0, event.currentTarget.selectionStart ?? 0).endsWith("{{")) {
      setFieldPickerTarget({ type: "subject" });
      setFieldPickerOpen(true);
    }
  }

  function switchToVisual() {
    if (mode !== "html") return;
    if (!onParseHtml()) {
      if (!modeWarningShown) {
        window.alert("This HTML cannot be represented as visual blocks. Your HTML is unchanged.");
        setModeWarningShown(true);
      }
      return;
    }
    onModeChange("visual");
  }

  function updateRawHtml(value: string) {
    updateDraftField("body_content", value);
  }

  return (
    <div className="email-template-canvas-page">
      <Popover.Root open={fieldPickerOpen} onOpenChange={setFieldPickerOpen}>
        <header className="email-template-canvas-header">
        <Link
          aria-label="Back to email templates"
          className="email-template-canvas-back"
          href="/templates"
          onClick={(event) => {
            if (!isDirty) return;
            event.preventDefault();
            if (window.confirm("Discard your unsaved changes and go back?")) onDiscard();
          }}
        >
          <ArrowLeft aria-hidden="true" size={18} />
          <span>Templates</span>
        </Link>
        <div className="email-template-canvas-title">
          <label className="sr-only" htmlFor="email-template-name">Template name</label>
          <input
            aria-describedby={nameError ? "canvas-name-error" : undefined}
            aria-invalid={Boolean(nameError)}
            autoComplete="off"
            className="email-template-canvas-name"
            id="email-template-name"
            maxLength={100}
            onBlur={() => setTouched((current) => ({ ...current, name: true }))}
            onChange={(event) => updateDraftField("name", event.target.value)}
            placeholder="Untitled template"
            ref={nameInputRef}
            value={draft.name}
          />
          <div
            aria-live="polite"
            className={`email-template-canvas-save-status${saveStatus === "saving" ? " is-saving" : saveStatus === "error" ? " is-error" : ""}`}
          >
            {saveStatus === "saving" ? (
              "Saving…"
            ) : saveStatus === "error" ? (
              <>
                Draft not saved
                <button onClick={onRetryDraftSave} type="button">Retry</button>
              </>
            ) : (
              "Draft saved"
            )}
          </div>
          {nameError && (
            <span className="email-template-canvas-error" id="canvas-name-error">
              {nameError}
            </span>
          )}
        </div>
        <Popover.Anchor asChild>
          <div className="email-template-canvas-topbar-controls">
            <div aria-label="Email width" className="email-canvas-device-toggle">
              <button
                aria-pressed={previewWidth === "desktop"}
                onClick={() => setPreviewWidth("desktop")}
                type="button"
              >
                Desktop
              </button>
              <button
                aria-pressed={previewWidth === "mobile"}
                onClick={() => setPreviewWidth("mobile")}
                type="button"
              >
                Mobile
              </button>
            </div>
            <div aria-label="Email editing mode" className="email-canvas-tabs" role="tablist">
              <button
                aria-selected={mode === "visual"}
                className={mode === "visual" ? "is-active" : ""}
                onClick={switchToVisual}
                role="tab"
                type="button"
              >
                Visual
              </button>
              <button
                aria-selected={mode === "html"}
                className={mode === "html" ? "is-active" : ""}
                onClick={() => onModeChange("html")}
                role="tab"
                type="button"
              >
                HTML (advanced)
              </button>
            </div>
          </div>
        </Popover.Anchor>
        <div className="email-template-canvas-header-actions">
          <button
            aria-label="Write with AI"
            className="email-template-canvas-ai-button"
            onClick={onWriteWithAI}
            type="button"
          >
            <Sparkles aria-hidden="true" size={15} />
            Write with AI
          </button>
          <button
            className="button button-secondary"
            disabled={!canSend}
            onClick={onSendTest}
            title={canSend ? "Send test email" : "Save the template before sending a test"}
            type="button"
          >
            Send test email
          </button>
          <button
            className="button button-primary"
            disabled={!isAdmin || savePending}
            form="email-template-canvas-form"
            title={!isAdmin ? "Only organization admins can save templates" : undefined}
            type="submit"
          >
            {savePending ? "Saving…" : "Save template"}
          </button>
        </div>
      </header>

      <div className="email-template-canvas-content">
          <Popover.Portal>
            <Popover.Content
              align="start"
              className="email-canvas-field-popover"
              side="bottom"
              sideOffset={8}
            >
              <EmailTemplateFieldPicker
                onClose={() => setFieldPickerOpen(false)}
                onSelect={(placeholder) => {
                  const variable =
                    variables.find((item) => fieldToken(item) === placeholder) ??
                    variables.find((item) => item.placeholder === placeholder);
                  if (variable) selectField(variable);
                }}
                variables={variables}
              />
            </Popover.Content>
          </Popover.Portal>

          <main className="email-template-email-stage">
            <form
              id="email-template-canvas-form"
              onSubmit={handleSave}
              noValidate
              className={`email-template-email-card is-${previewWidth}`}
              style={{ width: previewWidth === "desktop" ? 720 : 375 }}
            >
              <div className="email-template-mail-headers">
                <div className="email-template-mail-row">
                  <span>From</span>
                  <strong>Alex Morgan &lt;alex@example.com&gt;</strong>
                </div>
                <div className="email-template-mail-row">
                  <span>To</span>
                  <strong>{sampleName(sampleContactId)} &lt;{sampleEmail(sampleContactId)}&gt;</strong>
                </div>
                <div className="email-template-mail-subject">
                  <label htmlFor="email-template-subject">Subject</label>
                  <div className="email-template-mail-subject-edit">
                    <input
                      aria-describedby={subjectError ? "canvas-subject-error" : "canvas-subject-counter"}
                      aria-invalid={Boolean(subjectError)}
                      id="email-template-subject"
                      maxLength={150}
                      onBlur={() => setTouched((current) => ({ ...current, subject: true }))}
                      onChange={(event) => updateDraftField("subject", event.target.value)}
                      onKeyUp={handleSubjectKeyDown}
                      onKeyDown={handleSubjectKeyDown}
                      placeholder="Add a subject line."
                      ref={subjectInputRef}
                      value={draft.subject}
                    />
                    <button
                      aria-label="Insert personalization field in subject"
                      className="email-canvas-subject-insert"
                      onClick={() => {
                        setFieldPickerTarget({ type: "subject" });
                        setFieldPickerOpen(true);
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      title="Insert field"
                      type="button"
                    >
                      {"{{ }}" }
                    </button>
                    <span aria-live="polite" id="canvas-subject-counter">
                      {draft.subject.length}/150
                    </span>
                  </div>
                  {showSampleData && draft.subject.trim() && (
                    <p className="email-template-subject-sample">
                      Sample: {sampleSubject}
                    </p>
                  )}
                  {subjectError && (
                    <span className="email-template-canvas-error" id="canvas-subject-error">
                      {subjectError}
                    </span>
                  )}
                </div>
              </div>

              {mode === "visual" ? (
                <div className="email-template-canvas-body">
                  <DndContext
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                    sensors={sensors}
                  >
                    <SortableContext
                      items={blocks.map((block) => block.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      {blocks.map((block, index) => (
                        <div className="email-canvas-block-group" key={block.id}>
                          <SortableEmailBlock
                            block={block}
                            focused={selectedBlockId === block.id}
                            index={index}
                            onChange={(value) => {
                              updateBlock(block.id, { text: value });
                              setTouched((current) => ({ ...current, body: true }));
                            }}
                              onSettingsChange={(update) => updateBlock(block.id, update)}
                            onDelete={() => removeBlock(block.id)}
                            onEditorReady={(editor) => {
                              if (editor) editorMapRef.current.set(block.id, editor);
                              else editorMapRef.current.delete(block.id);
                            }}
                            onFocus={(editor) => {
                              focusedEditorRef.current = editor;
                              onSelectedBlockChange(block.id);
                            }}
                            onMove={(direction) => moveBlock(block.id, direction)}
                            onRequestFieldPicker={requestPickerForEditor}
                            onWriteWithAI={onWriteWithAI}
                            sampleContactId={sampleContactId}
                            showSampleData={showSampleData}
                            variables={variables}
                          />
                          <div className="email-canvas-between-add">
                            <AddBlockMenu
                              label="Add block"
                              onAdd={(type) => addBlock(type)}
                            />
                          </div>
                        </div>
                      ))}
                    </SortableContext>
                  </DndContext>
                  {blocks.length === 0 && (
                    <div className="email-canvas-empty">
                      Click “Add block” to start your message.
                    </div>
                  )}
                  <AddBlockMenu label="Add block" onAdd={addBlock} />
                  {bodyError && (
                    <p className="email-template-canvas-error" role="alert">{bodyError}</p>
                  )}
                </div>
              ) : (
                <div className="email-template-html-workspace">
                  <label htmlFor="email-template-html">HTML email body</label>
                  <div className="email-template-html-split">
                    <textarea
                      aria-label="HTML email body"
                      id="email-template-html"
                      onBlur={() => setTouched((current) => ({ ...current, body: true }))}
                      onChange={(event) => updateRawHtml(event.target.value)}
                      ref={htmlInputRef}
                      rows={18}
                      value={draft.body_content}
                    />
                    <iframe
                      aria-label="HTML rendered preview"
                      className="email-template-html-preview"
                      sandbox=""
                      srcDoc={buildEmailPreviewDocument(
                        draft.body_content,
                      )}
                      title="Rendered email preview"
                    />
                  </div>
                  {bodyError && (
                    <p className="email-template-canvas-error" role="alert">{bodyError}</p>
                  )}
                </div>
              )}
              {validationMessage && (
                <p className="email-template-canvas-error" role="alert">{validationMessage}</p>
              )}
              {saveError && (
                <p className="email-template-canvas-error" role="alert">{saveError}</p>
              )}
              {saveStatus === "error" && (
                <button className="email-template-canvas-retry" onClick={onRetryDraftSave} type="button">
                  Retry draft save
                </button>
              )}
            </form>
          </main>

        {!isAdmin && <p className="email-template-canvas-error">Only organization admins can save templates.</p>}
      </div>
      <div className="email-template-canvas-mobile-save">
        <span aria-live="polite">{saveStatus === "error" ? "Draft not saved" : saveStatus === "saving" ? "Saving…" : "Draft saved"}</span>
        <button
          className="button button-primary"
          disabled={!isAdmin || savePending}
          form="email-template-canvas-form"
          type="submit"
        >
          {savePending ? "Saving…" : "Save template"}
        </button>
      </div>
      </Popover.Root>
    </div>
  );
}

function buildEmailPreviewDocument(bodyContent: string): string {
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\">",
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: http: data:; style-src \'unsafe-inline\'; font-src data:">',
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "<style>body{margin:0;padding:24px;color:#23263a;font:16px/1.6 Arial,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>",
    `</head><body>${bodyContent}</body></html>`,
  ].join("");
}
