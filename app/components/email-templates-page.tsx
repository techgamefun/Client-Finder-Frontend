"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  Bold,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  GripVertical,
  Image as ImageIcon,
  Info,
  Italic,
  LoaderCircle,
  Link as LinkIcon,
  List,
  Minus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  createEmailTemplate,
  deleteEmailTemplate,
  getAssignedGmailAccounts,
  getApplicationSettings,
  getGroqModels,
  getAuthSession,
  getEmailTemplate,
  getEmailTemplatePage,
  getEmailTemplateVariables,
  generateEmailTemplateDraft,
  getWebsiteContacts,
  getWebsites,
  previewEmailTemplate,
  sendEmailTemplate,
  updateEmailTemplate,
  type EmailTemplate,
  type EmailTemplateInput,
  type EmailTemplatePageResponse,
  type GroqCompletionUsage,
  type GroqRequestUsageSnapshot,
} from "@/lib/api";
import { EmailTemplateFieldPicker } from "./email-template-field-picker";
import { EmailTemplateRichEditor } from "./email-template-rich-editor";
import { EmailTemplateCanvas } from "./email-template-canvas";
import {
  addEmailBuilderBlock,
  canSaveEmailTemplate,
  createEmailBuilderBlock,
  groupEmailVariables,
  isEmailDraftValid,
  moveEmailBuilderBlock,
  parseEmailBuilderBlocks,
  reorderEmailBuilderBlock,
  removeEmailBuilderBlock,
  renderEmailBuilderBlocks,
  renderEmailTemplateWithSampleData,
  type EmailBuilderBlock,
  type EmailBuilderBlockType,
  type SampleContactId,
} from "./email-template-editor-utils";
import { useToast } from "./toast-provider";

const emptyDraft: EmailTemplateInput = {
  name: "",
  subject: "",
  body_content: "",
};
const TEMPLATE_PAGE_SIZE = 10;
const TEMPLATE_SEARCH_DEBOUNCE_MS = 250;

type TemplateInsertTarget = "subject" | "body_content";
type EmailDraftProvider = "gemini" | "groq";
type EmailBuilderMode = "visual" | "html";

function isSafeEmailUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "https:" || protocol === "http:" || protocol === "mailto:";
  } catch {
    return false;
  }
}

export function EmailTemplatesPage({
  routeMode,
  routeTemplateId,
}: {
  routeMode?: "create" | "edit";
  routeTemplateId?: string;
} = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const shouldCreateFromQuery = searchParams.get("create") === "1";
  const queryClient = useQueryClient();
  const showToast = useToast();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const bodyInputRef = useRef<HTMLTextAreaElement>(null);
  const richEditorRefs = useRef(new Map<string, HTMLDivElement>());
  const [initialDraftSnapshot, setInitialDraftSnapshot] =
    useState<EmailTemplateInput>(emptyDraft);
  const draftDialogRef = useRef<HTMLDialogElement>(null);
  const templatePreviewDialogRef = useRef<HTMLDialogElement>(null);
  const generationPromptRef = useRef<HTMLTextAreaElement>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [selectedTemplateSnapshot, setSelectedTemplateSnapshot] =
    useState<EmailTemplate | null>(null);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null,
  );
  const [draft, setDraft] = useState<EmailTemplateInput>(emptyDraft);
  const [builderBlocks, setBuilderBlocks] = useState<EmailBuilderBlock[]>([]);
  const [selectedBuilderBlockId, setSelectedBuilderBlockId] = useState<
    string | null
  >(null);
  const [builderMode, setBuilderMode] = useState<EmailBuilderMode>("visual");
  const [templateContentError, setTemplateContentError] = useState("");
  const [fieldPickerTarget, setFieldPickerTarget] = useState<
    "subject" | string | null
  >(null);
  const [sampleContactId, setSampleContactId] =
    useState<SampleContactId>("priya");
  const [draftSaveStatus, setDraftSaveStatus] = useState<
    "saving" | "saved" | "error"
  >("saved");
  const [fieldTouched, setFieldTouched] = useState({
    name: false,
    subject: false,
    body: false,
  });
  const [sendTestDialogOpen, setSendTestDialogOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [emailPreviewMode, setEmailPreviewMode] = useState<
    "desktop" | "mobile"
  >("desktop");
  const [generationPrompt, setGenerationPrompt] = useState("");
  const [draftPanelOpen, setDraftPanelOpen] = useState(false);
  const [templatePreviewOpen, setTemplatePreviewOpen] = useState(false);
  const [generationProvider, setGenerationProvider] =
    useState<EmailDraftProvider>("gemini");
  const [groqModel, setGroqModel] = useState("openai/gpt-oss-20b");
  const [lastGroqUsage, setLastGroqUsage] = useState<{
    model: string;
    usage: GroqCompletionUsage;
  } | null>(null);
  const [variableTarget, setVariableTarget] =
    useState<TemplateInsertTarget>("body_content");
  const [variableSearch, setVariableSearch] = useState("");
  const [websiteId, setWebsiteId] = useState("");
  const [contactId, setContactId] = useState("");
  const [gmailAccountId, setGmailAccountId] = useState("");
  const [preview, setPreview] = useState<{
    subject: string;
    body_content: string;
  } | null>(null);
  const [sendOptionsOpen, setSendOptionsOpen] = useState(false);
  const [sendConfirmationOpen, setSendConfirmationOpen] = useState(false);
  const [templateSelection, setTemplateSelection] = useState<{
    organizationId: string;
    ids: string[];
  }>({ organizationId: "", ids: [] });
  const [deleteDialogTemplateIds, setDeleteDialogTemplateIds] = useState<
    string[] | null
  >(null);
  const [deleteDialogError, setDeleteDialogError] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<string | null>(null);
  const [createPermissionNotice, setCreatePermissionNotice] = useState(false);
  const [templateSearchInput, setTemplateSearchInput] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");
  const [templatePage, setTemplatePage] = useState(0);
  const routeInitializedRef = useRef(false);

  const sessionQuery = useQuery({
    queryKey: ["auth-session"],
    queryFn: getAuthSession,
    retry: false,
  });
  const organizationId = sessionQuery.data?.organization_id ?? "";
  const isAdmin = sessionQuery.data?.user.role === "admin";

  useEffect(() => {
    const timer = window.setTimeout(
      () => setTemplateSearch(templateSearchInput.trim()),
      TEMPLATE_SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [templateSearchInput]);

  const templatesQuery = useQuery({
    queryKey: [
      "email-templates",
      organizationId,
      "page",
      templateSearch,
      templatePage,
      TEMPLATE_PAGE_SIZE,
    ],
    queryFn: () =>
      getEmailTemplatePage(organizationId, {
        search: templateSearch,
        limit: TEMPLATE_PAGE_SIZE,
        offset: templatePage * TEMPLATE_PAGE_SIZE,
      }),
    enabled: Boolean(organizationId && !routeMode),
    retry: false,
  });
  const routeTemplateQuery = useQuery({
    queryKey: ["email-template", organizationId, routeTemplateId],
    queryFn: () => {
      if (!routeTemplateId) {
        throw new Error("Select a template to edit.");
      }
      return getEmailTemplate(organizationId, routeTemplateId);
    },
    enabled: Boolean(
      organizationId && routeMode === "edit" && routeTemplateId,
    ),
    retry: false,
  });
  const variablesQuery = useQuery({
    queryKey: ["email-template-variables", organizationId],
    queryFn: () => getEmailTemplateVariables(organizationId),
    enabled: Boolean(organizationId),
    retry: false,
  });
  const draftSettingsQuery = useQuery({
    queryKey: ["application-settings"],
    queryFn: getApplicationSettings,
    enabled: Boolean(organizationId),
    retry: false,
  });
  const groqModelsQuery = useQuery({
    queryKey: ["groq-models", sessionQuery.data?.user.id],
    queryFn: getGroqModels,
    enabled:
      draftPanelOpen &&
      generationProvider === "groq" &&
      draftSettingsQuery.data?.groq_configured === true,
    retry: false,
  });
  const availableGroqModels = groqModelsQuery.data?.models ?? [];
  const selectedGroqModel = availableGroqModels.includes(groqModel)
    ? groqModel
    : availableGroqModels.includes("openai/gpt-oss-20b")
      ? "openai/gpt-oss-20b"
      : availableGroqModels[0] ?? "";
  const websitesQuery = useQuery({
    queryKey: ["websites"],
    queryFn: getWebsites,
    enabled: Boolean(organizationId),
    retry: false,
  });
  const accountsQuery = useQuery({
    queryKey: ["gmail-assigned-accounts"],
    queryFn: getAssignedGmailAccounts,
    enabled: Boolean(organizationId),
    retry: false,
  });
  const generateMutation = useMutation({
    mutationFn: () =>
      generateEmailTemplateDraft(organizationId, {
        prompt: generationPrompt.trim(),
        provider: generationProvider,
        ...(generationProvider === "groq" && selectedGroqModel
          ? { model: selectedGroqModel }
          : {}),
      }),
    onSuccess: (generatedDraft) => {
      setDraftSaveStatus("saving");
      setDraft({
        name: generatedDraft.name,
        subject: generatedDraft.subject,
        body_content: generatedDraft.body_content,
      });
      setBuilderMode("html");
      const usage =
        generationProvider === "groq" ? generatedDraft.usage : undefined;
      setLastGroqUsage(
        usage && generatedDraft.model
          ? { model: generatedDraft.model, usage }
          : null,
      );
      if (
        usage &&
        generatedDraft.model &&
        sessionQuery.data?.user.id
      ) {
        queryClient.setQueryData<GroqRequestUsageSnapshot>(
          ["groq-request-usage", sessionQuery.data.user.id],
          {
            model: generatedDraft.model,
            usage,
            recorded_at: new Date().toISOString(),
          },
        );
      }
      setPreview(null);
      setSendResult(null);
      setDraftPanelOpen(false);
      showToast({
        type: "success",
        title: "Draft generated",
        message: usage
          ? `Groq used ${usage.total_tokens} tokens. Review and edit the template before saving.`
          : "Review and edit the template before saving.",
      });
    },
  });
  const resetGenerateMutation = generateMutation.reset;

  useEffect(() => {
    if (!editorOpen) return;
    const isDirty =
      JSON.stringify(draft) !== JSON.stringify(initialDraftSnapshot);
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [draft, editorOpen, initialDraftSnapshot]);

  useEffect(() => {
    const dialog = draftDialogRef.current;
    if (!dialog) return;
    if (draftPanelOpen && !dialog.open) {
      dialog.showModal();
      generationPromptRef.current?.focus();
    } else if (!draftPanelOpen && dialog.open) {
      dialog.close();
    }
  }, [draftPanelOpen]);

  useEffect(() => {
    const dialog = templatePreviewDialogRef.current;
    if (!dialog) return;
    if (templatePreviewOpen && !dialog.open) {
      dialog.showModal();
    } else if (!templatePreviewOpen && dialog.open) {
      dialog.close();
    }
  }, [templatePreviewOpen]);

  const providerName = generationProvider === "groq" ? "Groq" : "Gemini";
  const providerConfigured =
    generationProvider === "groq"
      ? draftSettingsQuery.data?.groq_configured === true
      : draftSettingsQuery.data?.gemini_configured === true;

  const templates = templatesQuery.data?.items ?? [];
  const totalTemplateCount = templatesQuery.data?.total_count ?? 0;
  const totalTemplatePages = Math.max(
    1,
    Math.ceil(totalTemplateCount / TEMPLATE_PAGE_SIZE),
  );
  const selectedTemplateIds =
    templateSelection.organizationId === organizationId
      ? templateSelection.ids
      : [];
  const currentPageSelectedCount = templates.filter((template) =>
    selectedTemplateIds.includes(template.id),
  ).length;
  const allCurrentPageSelected =
    templates.length > 0 && currentPageSelectedCount === templates.length;
  function updateSelectedTemplateIds(
    next: string[] | ((current: string[]) => string[]),
  ) {
    setTemplateSelection((current) => {
      const currentIds =
        current.organizationId === organizationId ? current.ids : [];
      return {
        organizationId,
        ids: typeof next === "function" ? next(currentIds) : next,
      };
    });
  }

  const activeTemplate =
    editorOpen && !editingTemplateId
      ? null
      : templates.find((template) => template.id === selectedTemplateId) ??
        selectedTemplateSnapshot ??
        templates[0] ??
        null;
  function preserveActiveTemplate() {
    if (!activeTemplate) return;
    setSelectedTemplateId(activeTemplate.id);
    setSelectedTemplateSnapshot(activeTemplate);
  }
  const websites = websitesQuery.data ?? [];
  const activeWebsiteId = websiteId;
  const contactsQuery = useQuery({
    queryKey: ["website-contacts", activeWebsiteId],
    queryFn: () => getWebsiteContacts(activeWebsiteId),
    enabled: Boolean(activeWebsiteId),
    retry: false,
  });
  const contacts = contactsQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];
  const activeGmailAccountId = gmailAccountId;
  const selectedContact = contacts.find((contact) => contact.id === contactId);
  const selectedAccount = accounts.find(
    (account) => account.id === activeGmailAccountId,
  );

  const saveMutation = useMutation({
    mutationFn: ({
      templateId,
      input,
    }: {
      templateId: string | null;
      input: EmailTemplateInput;
      autosave?: boolean;
    }) =>
      templateId
        ? updateEmailTemplate(organizationId, templateId, input)
        : createEmailTemplate(organizationId, input),
    onSuccess: (template, variables) => {
      queryClient.setQueryData(
        ["email-template", organizationId, template.id],
        template,
      );
      queryClient.setQueryData<EmailTemplate[]>(
        ["email-templates", organizationId],
        (current) => {
          if (!current) return [template];
          const exists = current.some((item) => item.id === template.id);
          return exists
            ? current.map((item) => (item.id === template.id ? template : item))
            : [...current, template];
        },
      );
      void queryClient.invalidateQueries({
        queryKey: ["email-templates", organizationId],
      });
      setSelectedTemplateId(template.id);
      setSelectedTemplateSnapshot(template);
      if (routeMode) {
        setEditingTemplateId(template.id);
        setInitialDraftSnapshot(variables.input);
        setDraftSaveStatus("saved");
        if (routeMode === "create") {
          router.replace(`/templates/${template.id}/edit`, { scroll: false });
        }
      } else if (!variables.autosave) {
        setEditingTemplateId(null);
        setEditorOpen(false);
        setSendTestDialogOpen(false);
        setPreview(null);
        setSendResult(null);
      } else {
        setEditingTemplateId(template.id);
        setInitialDraftSnapshot(variables.input);
        setDraftSaveStatus("saved");
      }
      window.localStorage.removeItem(
        `email-template-draft:${organizationId}:${variables.templateId ?? "new"}`,
      );
      showToast({
        type: "success",
        title: variables.templateId ? "Template updated" : "Template created",
        message: `${template.name} was saved.`,
      });
    },
    onError: (error) => {
      setDraftSaveStatus("error");
      console.error("Could not save the email template.", error);
    },
  });
  const saveTemplateMutation = saveMutation.mutate;
  const saveMutationPending = saveMutation.isPending;
  const resetSaveMutation = saveMutation.reset;

  useEffect(() => {
    if (!editorOpen || !organizationId || saveMutationPending) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          `email-template-draft:${organizationId}:${editingTemplateId ?? "new"}`,
          JSON.stringify(draft),
        );
        if (
          isEmailDraftValid(draft) &&
          JSON.stringify(draft) !== JSON.stringify(initialDraftSnapshot) &&
          isAdmin
        ) {
          setDraftSaveStatus("saving");
          saveTemplateMutation({
            templateId: editingTemplateId,
            input: {
              name: draft.name.trim(),
              subject: draft.subject.trim(),
              body_content: draft.body_content,
            },
            autosave: true,
          });
        } else {
          setDraftSaveStatus("saved");
        }
      } catch (error) {
        console.error("Could not save the email draft locally.", error);
        setDraftSaveStatus("error");
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    builderBlocks,
    builderMode,
    draft,
    editingTemplateId,
    editorOpen,
    initialDraftSnapshot,
    isAdmin,
    organizationId,
    saveMutationPending,
    saveTemplateMutation,
  ]);

  const deleteMutation = useMutation({
    mutationFn: async (templateIds: string[]) =>
      Promise.all(
        templateIds.map(async (id): Promise<{ id: string; error: string | null }> => {
          try {
            await deleteEmailTemplate(organizationId, id);
            return { id, error: null };
          } catch (error) {
            return { id, error: errorMessage(error) };
          }
        }),
      ),
    onSuccess: (results) => {
      const deletedIds = results
        .filter((result) => result.error === null)
        .map((result) => result.id);
      const failedResults = results.filter((result) => result.error !== null);
      const deletedIdSet = new Set(deletedIds);

      if (deletedIds.length > 0) {
        deletedIds.forEach((id) =>
          queryClient.removeQueries({
            queryKey: ["email-template", organizationId, id],
            exact: true,
          }),
        );
        queryClient.setQueryData<EmailTemplate[]>(
          ["email-templates", organizationId],
          (current) =>
            current?.filter((template) => !deletedIdSet.has(template.id)),
        );
        queryClient.setQueriesData<EmailTemplatePageResponse>(
          { queryKey: ["email-templates", organizationId, "page"] },
          (current) => {
            if (!current) return current;
            const remainingItems = current.items.filter(
              (template) => !deletedIdSet.has(template.id),
            );
            const removedFromPage = current.items.length - remainingItems.length;
            return {
              ...current,
              items: remainingItems,
              total_count: Math.max(0, current.total_count - removedFromPage),
            };
          },
        );
        setSelectedTemplateId((current) =>
          deletedIdSet.has(current) ? "" : current,
        );
        setSelectedTemplateSnapshot((current) =>
          current && deletedIdSet.has(current.id) ? null : current,
        );
        setMobilePreviewOpen(false);
        updateSelectedTemplateIds((current) =>
          current.filter((id) => !deletedIdSet.has(id)),
        );
        setPreview(null);
        setSendResult(null);
        showToast({
          type: "success",
          title: deletedIds.length === 1 ? "Template deleted" : "Templates deleted",
          message: `${deletedIds.length} ${deletedIds.length === 1 ? "template was" : "templates were"} removed.`,
        });
      }

      if (failedResults.length > 0) {
        const failures = failedResults.map((result) => {
          const name =
            templates.find((template) => template.id === result.id)?.name ??
            "Template";
          return `${name}: ${result.error}`;
        });
        setDeleteDialogTemplateIds(
          failedResults.map((result) => result.id),
        );
        updateSelectedTemplateIds(failedResults.map((result) => result.id));
        setDeleteDialogError(failures.join(" "));
      } else {
        setDeleteDialogTemplateIds(null);
        setDeleteDialogError(null);
      }

      if (deletedIds.length > 0 || failedResults.length === 0) {
        void queryClient.invalidateQueries({
          queryKey: ["email-templates", organizationId],
        });
      }
    },
  });
  const previewMutation = useMutation({
    mutationFn: ({
      templateId,
      selectedWebsiteId,
      selectedContactId,
      selectedGmailAccountId,
    }: {
      templateId: string;
      selectedWebsiteId: string;
      selectedContactId: string;
      selectedGmailAccountId: string;
    }) =>
      previewEmailTemplate(organizationId, templateId, {
        website_id: selectedWebsiteId,
        contact_id: selectedContactId || undefined,
        gmail_account_id: selectedGmailAccountId || undefined,
      }),
    onSuccess: (result) => {
      setPreview(result);
      setSendResult(null);
    },
  });
  const sendMutation = useMutation({
    mutationFn: ({
      templateId,
      selectedWebsiteId,
      selectedContactId,
      selectedGmailAccountId,
    }: {
      templateId: string;
      selectedWebsiteId: string;
      selectedContactId: string;
      selectedGmailAccountId: string;
    }) =>
      sendEmailTemplate(organizationId, templateId, {
        website_id: selectedWebsiteId,
        contact_id: selectedContactId,
        gmail_account_id: selectedGmailAccountId,
      }),
    onSuccess: (result) => {
      setSendOptionsOpen(false);
      setSendConfirmationOpen(false);
      setSendTestDialogOpen(false);
      setPreview(null);
      setSendResult(
        `Email sent to ${result.recipient_email}. Gmail message ID: ${result.message_id}`,
      );
    },
  });

  function selectTemplate(template: EmailTemplate) {
    setSelectedTemplateId(template.id);
    setSelectedTemplateSnapshot(template);
    setMobilePreviewOpen(true);
    setCreatePermissionNotice(false);
    setPreview(null);
    setSendResult(null);
    setDeleteDialogTemplateIds(null);
    setDeleteDialogError(null);
    previewMutation.reset();
    sendMutation.reset();
  }

  const startNewTemplate = useCallback(() => {
    setSelectedTemplateId("");
    setSelectedTemplateSnapshot(null);
    setMobilePreviewOpen(false);
    setEditingTemplateId(null);
    setCreatePermissionNotice(false);
    const blocks = [createEmailBuilderBlock("paragraph", "")];
    const newDraft = {
      ...emptyDraft,
      body_content: renderEmailBuilderBlocks(blocks),
    };
    setInitialDraftSnapshot(newDraft);
    let restoredDraft = newDraft;
    let restoredBlocks = blocks;
    try {
      const savedDraft = window.localStorage.getItem(
        `email-template-draft:${organizationId}:new`,
      );
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft) as Partial<EmailTemplateInput>;
        if (
          typeof parsed.name === "string" &&
          typeof parsed.subject === "string" &&
          typeof parsed.body_content === "string"
        ) {
          restoredDraft = {
            name: parsed.name,
            subject: parsed.subject,
            body_content: parsed.body_content,
          };
          restoredBlocks =
            parseEmailBuilderBlocks(parsed.body_content) ?? blocks;
          setInitialDraftSnapshot(restoredDraft);
        }
      }
    } catch (error) {
      console.error("Could not restore the saved email draft.", error);
      setDraftSaveStatus("error");
    }
    setDraft(restoredDraft);
    setFieldTouched({ name: false, subject: false, body: false });
    setBuilderBlocks(restoredBlocks);
    setSelectedBuilderBlockId(restoredBlocks[0]?.id ?? null);
    setFieldPickerTarget(null);
    setBuilderMode("visual");
    setTemplateContentError("");
    setGenerationPrompt("");
    setVariableTarget("body_content");
    setVariableSearch("");
    resetGenerateMutation();
    setEditorOpen(true);
    setDraftPanelOpen(false);
    setPreview(null);
    setSendResult(null);
    resetSaveMutation();
    setDraftSaveStatus("saved");
    window.requestAnimationFrame(() => nameInputRef.current?.focus());
  }, [
    organizationId,
    resetGenerateMutation,
    resetSaveMutation,
    setSelectedTemplateSnapshot,
    setPreview,
    setSendResult,
  ]);

  useEffect(() => {
    if (!shouldCreateFromQuery || sessionQuery.isPending) return;
    if (editorOpen) {
      router.replace("/templates", { scroll: false });
      return;
    }
    if (isAdmin) {
      window.requestAnimationFrame(startNewTemplate);
    } else {
      window.requestAnimationFrame(() => setCreatePermissionNotice(true));
    }
    router.replace("/templates", { scroll: false });
  }, [
    isAdmin,
    editorOpen,
    router,
    sessionQuery.isPending,
    shouldCreateFromQuery,
    startNewTemplate,
  ]);

  useEffect(() => {
    if (!routeMode || routeInitializedRef.current) return;
    if (sessionQuery.isPending) return;
    if (!isAdmin) {
      window.requestAnimationFrame(() => setCreatePermissionNotice(true));
      return;
    }

    if (routeMode === "create") {
      routeInitializedRef.current = true;
      window.requestAnimationFrame(startNewTemplate);
      return;
    }

    if (!routeTemplateId || routeTemplateQuery.isPending) return;
    const template = routeTemplateQuery.data;
    if (!template) {
      if (
        routeTemplateQuery.isSuccess ||
        (routeTemplateQuery.isError &&
          routeTemplateQuery.error instanceof ApiError &&
          routeTemplateQuery.error.status === 404)
      ) {
        router.replace("/templates");
      }
      return;
    }
    routeInitializedRef.current = true;
    window.requestAnimationFrame(() => {
      setCreatePermissionNotice(false);
      setEditingTemplateId(template.id);
      setSelectedTemplateId(template.id);
      setSelectedTemplateSnapshot(template);
      const parsedBlocks = parseEmailBuilderBlocks(template.body_content);
      setBuilderBlocks(parsedBlocks ?? []);
      setSelectedBuilderBlockId(parsedBlocks?.[0]?.id ?? null);
      setBuilderMode(parsedBlocks ? "visual" : "html");
      setTemplateContentError("");
      const templateDraft = {
        name: template.name,
        subject: template.subject,
        body_content: template.body_content,
      };
      setInitialDraftSnapshot(templateDraft);
      setDraft(templateDraft);
      setFieldTouched({ name: false, subject: false, body: false });
      setFieldPickerTarget(null);
      setGenerationPrompt("");
      setVariableTarget("body_content");
      setVariableSearch("");
      setEditorOpen(true);
      setDraftPanelOpen(false);
      setPreview(null);
      setSendResult(null);
      window.requestAnimationFrame(() => nameInputRef.current?.focus());
    });
  }, [
    isAdmin,
    routeMode,
    routeTemplateId,
    router,
    routeTemplateQuery.data,
    routeTemplateQuery.error,
    routeTemplateQuery.isError,
    routeTemplateQuery.isPending,
    routeTemplateQuery.isSuccess,
    sessionQuery.isPending,
    setSelectedTemplateId,
    setSelectedTemplateSnapshot,
    startNewTemplate,
  ]);

  function updateDraft(
    field: keyof EmailTemplateInput,
    value: string,
  ) {
    setDraftSaveStatus("saving");
    setTemplateContentError("");
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function saveTemplate(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (saveMutationPending) return;
    setFieldTouched({ name: true, subject: true, body: true });
    if (
      !isEmailDraftValid({
        ...draft,
        body_content: hasBodyContent ? draft.body_content : "",
      })
    ) {
      setTemplateContentError("Complete the template name, subject, and message before saving.");
      return;
    }
    if (
      builderMode === "visual" &&
      builderBlocks.some(
        (block) =>
          block.type === "button" &&
          !isSafeEmailUrl(block.url ?? ""),
      )
    ) {
      setTemplateContentError("Add a valid link to each button before saving.");
      return;
    }
    if (
      builderMode === "visual" &&
      builderBlocks.some(
        (block) =>
          block.type === "image" &&
          !isSafeEmailUrl(block.url ?? ""),
      )
    ) {
      setTemplateContentError("Add a valid image URL before saving.");
      return;
    }
    setTemplateContentError("");
    saveTemplateMutation({
      templateId: editingTemplateId,
      input: {
        name: draft.name.trim(),
        subject: draft.subject.trim(),
        body_content: draft.body_content,
      },
    });
  }

  function updateBuilderBlocks(nextBlocks: EmailBuilderBlock[]) {
    setDraftSaveStatus("saving");
    setBuilderBlocks(nextBlocks);
    setTemplateContentError("");
    setDraft((current) => ({
      ...current,
      body_content: renderEmailBuilderBlocks(nextBlocks),
    }));
  }

  function updateBuilderBlock(
    blockId: string,
    update: Partial<Pick<EmailBuilderBlock, "text" | "url" | "altText">>,
  ) {
    updateBuilderBlocks(
      builderBlocks.map((block) =>
        block.id === blockId ? { ...block, ...update } : block,
      ),
    );
  }

  function addBuilderBlock(type: EmailBuilderBlockType) {
    const defaultText =
      type === "heading"
        ? "Add a heading"
        : type === "button"
          ? "Learn more"
          : type === "paragraph"
            ? "Write your message here."
            : "";
    const block = createEmailBuilderBlock(type, defaultText);
    const nextBlocks = addEmailBuilderBlock(builderBlocks, block);
    updateBuilderBlocks(nextBlocks);
    setSelectedBuilderBlockId(block.id);
  }

  function moveBuilderBlock(blockId: string, direction: -1 | 1) {
    updateBuilderBlocks(moveEmailBuilderBlock(builderBlocks, blockId, direction));
  }

  function reorderBuilderBlock(blockId: string, targetId: string) {
    const nextBlocks = reorderEmailBuilderBlock(builderBlocks, blockId, targetId);
    if (nextBlocks === builderBlocks) return;
    updateBuilderBlocks(nextBlocks);
    setSelectedBuilderBlockId(blockId);
  }

  function removeBuilderBlock(blockId: string) {
    const blockIndex = builderBlocks.findIndex((block) => block.id === blockId);
    const removedBlock = builderBlocks[blockIndex];
    if (!removedBlock) return;
    const wasSelected = selectedBuilderBlockId === blockId;
    const nextBlocks = removeEmailBuilderBlock(builderBlocks, blockId);
    updateBuilderBlocks(nextBlocks);
    if (selectedBuilderBlockId === blockId) {
      setSelectedBuilderBlockId(nextBlocks[0]?.id ?? null);
    }
    toast("Block deleted", {
      action: {
        label: "Undo",
        onClick: () => {
          const restored = [...builderBlocks];
          restored.splice(blockIndex, 0, removedBlock);
          updateBuilderBlocks(restored);
          if (wasSelected) setSelectedBuilderBlockId(removedBlock.id);
        },
      },
    });
  }

  function insertVariable(
    field: "subject" | "body_content",
    placeholder: string,
  ) {
    if (field === "body_content" && builderMode === "visual") {
      const targetBlock = builderBlocks.find(
        (block) => block.id === selectedBuilderBlockId,
      );
      if (!targetBlock) return;
      const editor = richEditorRefs.current.get(targetBlock.id);
      if (editor) {
        const selection = window.getSelection();
        if (selection?.rangeCount) {
          const range = selection.getRangeAt(0);
          if (editor.contains(range.startContainer)) {
            range.deleteContents();
            const textNode = document.createTextNode(placeholder);
            range.insertNode(textNode);
            range.setStartAfter(textNode);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            editor.dispatchEvent(new Event("input", { bubbles: true }));
            return;
          }
        }
      }
      updateBuilderBlock(targetBlock.id, {
        text: `${targetBlock.text.replace(/\{\{$/, "")}${placeholder}`,
      });
      return;
    }

    const input =
      field === "subject" ? subjectInputRef.current : bodyInputRef.current;
    if (!input) return;

    let start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    let adjustedEnd = end;
    if (input.value.slice(0, start).endsWith("{{")) {
      start -= 2;
      adjustedEnd = Math.max(start, end - 2);
    }
    const value = draft[field];
    const nextValue =
      value.slice(0, start) + placeholder + value.slice(adjustedEnd);
    updateDraft(field, nextValue);
    window.requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + placeholder.length, start + placeholder.length);
    });
  }

  function insertField(placeholder: string) {
    if (fieldPickerTarget === "subject") {
      insertVariable("subject", placeholder);
    } else if (fieldPickerTarget === "body_content") {
      insertVariable("body_content", placeholder);
    } else if (fieldPickerTarget) {
      setSelectedBuilderBlockId(fieldPickerTarget);
      const target = builderBlocks.find((block) => block.id === fieldPickerTarget);
      if (!target) return;
      const editor = richEditorRefs.current.get(target.id);
      if (editor && target.text.endsWith("{{")) {
        updateBuilderBlock(target.id, {
          text: `${target.text.slice(0, -2)}${placeholder}`,
        });
        setFieldPickerTarget(null);
        window.requestAnimationFrame(() => editor.focus());
        return;
      }
      if (editor) {
        const selection = window.getSelection();
        if (selection?.rangeCount) {
          const range = selection.getRangeAt(0);
          if (editor.contains(range.startContainer)) {
            range.deleteContents();
            const textNode = document.createTextNode(placeholder);
            range.insertNode(textNode);
            range.setStartAfter(textNode);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            editor.dispatchEvent(new Event("input", { bubbles: true }));
            setFieldPickerTarget(null);
            return;
          }
        }
      }
      updateBuilderBlock(target.id, {
        text: `${target.text.replace(/\{\{$/, "")}${placeholder}`,
      });
    }
    setFieldPickerTarget(null);
  }

  function applyEditorCommand(command: string, value?: string) {
    const editor = selectedBuilderBlockId
      ? richEditorRefs.current.get(selectedBuilderBlockId)
      : null;
    editor?.focus();
    document.execCommand(command, false, value);
    editor?.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function requestPreview() {
    if (!activeTemplate || !activeWebsiteId) return;
    setPreview(null);
    setSendResult(null);
    previewMutation.mutate({
      templateId: activeTemplate.id,
      selectedWebsiteId: activeWebsiteId,
      selectedContactId: contactId,
      selectedGmailAccountId: activeGmailAccountId,
    });
  }

  function selectDraftProvider(provider: EmailDraftProvider) {
    setGenerationProvider(provider);
    setLastGroqUsage(null);
    generateMutation.reset();
  }

  function openDraftPanel() {
    setDraftPanelOpen(true);
  }

  function requestSend() {
    if (!activeTemplate || !activeWebsiteId || !contactId || !activeGmailAccountId) {
      return;
    }
    sendMutation.mutate({
      templateId: activeTemplate.id,
      selectedWebsiteId: activeWebsiteId,
      selectedContactId: contactId,
      selectedGmailAccountId: activeGmailAccountId,
    });
  }

  const variables = variablesQuery.data ?? [];
  const variableGroups = groupEmailVariables(variables, variableSearch);
  const samplePreview = activeTemplate
    ? {
        subject: renderEmailTemplateWithSampleData(
          activeTemplate.subject,
          sampleContactId,
        ),
        body_content: renderEmailTemplateWithSampleData(
          activeTemplate.body_content,
          sampleContactId,
        ),
      }
    : null;
  const displayedPreview = preview ?? samplePreview;
  const previewDocument = displayedPreview
    ? buildEmailPreviewDocument(displayedPreview.body_content)
    : "";
  const canSend =
    Boolean(
      activeTemplate &&
        activeWebsiteId &&
        contactId &&
        selectedContact?.business_email &&
        activeGmailAccountId &&
        preview,
    ) &&
    !sendMutation.isPending;
  const hasInvalidBuilderBlocks =
    builderMode === "visual" &&
    builderBlocks.some(
      (block) =>
        (block.type === "button" &&
          (!block.text.trim() || !isSafeEmailUrl(block.url ?? ""))) ||
        (block.type === "image" && !isSafeEmailUrl(block.url ?? "")),
    );
  const hasBodyContent =
    builderMode === "visual"
      ? builderBlocks.some((block) => {
          if (block.type === "divider") return false;
          if (block.type === "image") return Boolean(block.url?.trim());
          return Boolean(
            block.text
              .replace(/<[^>]*>/g, " ")
              .replace(/&nbsp;|&#160;/gi, " ")
              .trim(),
          );
        })
      : Boolean(
          draft.body_content
            .replace(/<[^>]*>/g, " ")
            .replace(/&nbsp;|&#160;/gi, " ")
            .trim(),
        );
  const draftForSave = {
    ...draft,
    body_content: hasBodyContent ? draft.body_content : "",
  };
  const isDraftDirty =
    JSON.stringify(draft) !== JSON.stringify(initialDraftSnapshot);
  const canSaveDraft = canSaveEmailTemplate(
    draftForSave,
    isAdmin,
    hasInvalidBuilderBlocks,
    saveMutation.isPending,
  );
  const canSendTest =
    Boolean(activeTemplate && !isDraftDirty) && !sendMutation.isPending;

  if (editorOpen) {
    return (
      <>
        <EmailTemplateCanvas
          blocks={builderBlocks}
          draft={draft}
          isAdmin={isAdmin}
          isDirty={isDraftDirty}
          mode={builderMode}
          onBlocksChange={updateBuilderBlocks}
          onDiscard={() => {
            setEditorOpen(false);
            setEditingTemplateId(null);
            setFieldPickerTarget(null);
            setDraftPanelOpen(false);
            saveMutation.reset();
            router.replace("/templates");
          }}
          onDraftChange={(nextDraft) => {
            setDraftSaveStatus("saving");
            setTemplateContentError("");
            setDraft(nextDraft);
          }}
          onModeChange={(nextMode) => setBuilderMode(nextMode)}
          onParseHtml={() => {
            const parsed = parseEmailBuilderBlocks(draft.body_content);
            if (!parsed) return false;
            setBuilderBlocks(parsed);
            setSelectedBuilderBlockId(parsed[0]?.id ?? null);
            return true;
          }}
          onRetryDraftSave={() => {
            setDraftSaveStatus("saving");
            saveTemplateMutation({
              templateId: editingTemplateId,
              input: {
                name: draft.name.trim(),
                subject: draft.subject.trim(),
                body_content: draft.body_content,
              },
            });
          }}
          onSave={() => saveTemplate()}
          onSelectedBlockChange={setSelectedBuilderBlockId}
          onSendTest={() => setSendTestDialogOpen(true)}
          onWriteWithAI={openDraftPanel}
          saveError={
            saveMutation.isError ? errorMessage(saveMutation.error) : null
          }
          savePending={saveMutation.isPending}
          saveStatus={draftSaveStatus}
          selectedBlockId={selectedBuilderBlockId}
          variables={variables}
        />
        {sendTestDialogOpen && (
          <div aria-labelledby="send-test-title" aria-modal="true" className="email-template-modal-backdrop" role="dialog">
            <section className="email-template-modal">
              <button aria-label="Close send test dialog" className="email-template-modal-close" onClick={() => setSendTestDialogOpen(false)} type="button">
                <X aria-hidden="true" size={18} />
              </button>
              <h2 id="send-test-title">Send a test email</h2>
              <p>This sends the saved template using the selected website, contact, and Gmail account.</p>
              <label>
                Website
                <select onChange={(event) => { setWebsiteId(event.target.value); setContactId(""); }} value={websiteId}>
                  <option value="">Choose a website</option>
                  {websites.map((website) => (
                    <option key={website.id} value={website.id}>{website.business_name || website.domain}</option>
                  ))}
                </select>
              </label>
              <label>
                Recipient
                <select onChange={(event) => setContactId(event.target.value)} value={contactId}>
                  <option value="">Choose a contact</option>
                  {contacts.filter((contact) => Boolean(contact.business_email)).map((contact) => (
                    <option key={contact.id} value={contact.id}>{contact.name || "Unnamed contact"} ({contact.business_email})</option>
                  ))}
                </select>
              </label>
              <label>
                Sending account
                <select onChange={(event) => setGmailAccountId(event.target.value)} value={gmailAccountId}>
                  <option value="">Choose a Gmail account</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.email_address}</option>
                  ))}
                </select>
              </label>
              {sendMutation.isError && <p className="email-template-inline-error" role="alert">{errorMessage(sendMutation.error)}</p>}
              <div className="email-template-modal-actions">
                <button className="button button-secondary" onClick={() => setSendTestDialogOpen(false)} type="button">Cancel</button>
                <button
                  className="button button-primary"
                  disabled={!canSendTest || !contactId || !activeWebsiteId || !activeGmailAccountId}
                  onClick={requestSend}
                  type="button"
                >
                  {sendMutation.isPending ? "Sending…" : "Send test email"}
                </button>
              </div>
            </section>
          </div>
        )}
        {draftPanelOpen && (
          <div aria-labelledby="write-with-ai-title" aria-modal="true" className="email-template-modal-backdrop" role="dialog">
            <section className="email-template-modal">
              <button aria-label="Close AI writing dialog" className="email-template-modal-close" onClick={() => setDraftPanelOpen(false)} type="button">
                <X aria-hidden="true" size={18} />
              </button>
              <h2 id="write-with-ai-title">Write with AI</h2>
              <p>Describe the message you want. Review the generated draft before saving.</p>
              <label htmlFor="email-template-ai-prompt">What should this email say?</label>
              <textarea
                id="email-template-ai-prompt"
                onChange={(event) => setGenerationPrompt(event.target.value)}
                placeholder="For example, introduce our new service to a potential customer."
                ref={generationPromptRef}
                rows={5}
                value={generationPrompt}
              />
              <label>
                AI provider
                <select onChange={(event) => setGenerationProvider(event.target.value as EmailDraftProvider)} value={generationProvider}>
                  <option value="gemini">Gemini</option>
                  <option value="groq">Groq</option>
                </select>
              </label>
              {generationProvider === "groq" && (
                <label>
                  Model
                  <select onChange={(event) => setGroqModel(event.target.value)} value={selectedGroqModel}>
                    {availableGroqModels.map((model) => <option key={model} value={model}>{model}</option>)}
                  </select>
                </label>
              )}
              {!providerConfigured && <p className="email-template-inline-error" role="status">{providerName} is not configured for this organization.</p>}
              {generateMutation.isError && <p className="email-template-inline-error" role="alert">{errorMessage(generateMutation.error)}</p>}
              <div className="email-template-modal-actions">
                <button className="button button-secondary" onClick={() => setDraftPanelOpen(false)} type="button">Cancel</button>
                <button
                  className="button button-primary"
                  disabled={!generationPrompt.trim() || !providerConfigured || generateMutation.isPending}
                  onClick={() => generateMutation.mutate()}
                  type="button"
                >
                  {generateMutation.isPending ? "Writing…" : "Generate draft"}
                </button>
              </div>
            </section>
          </div>
        )}
      </>
    );
    const activeBlock = builderBlocks.find(
      (block) => block.id === selectedBuilderBlockId,
    );
    const subjectError =
      fieldTouched.subject && !draft.subject.trim()
        ? "Add a subject line."
        : "";
    const nameError =
      fieldTouched.name && !draft.name.trim()
        ? "Add a template name."
        : "";
    const bodyError =
      fieldTouched.body && !hasBodyContent
        ? "Add your email message."
        : "";
    const sampleContactName =
      sampleContactId === "priya"
        ? "Priya Shah"
        : sampleContactId === "jordan"
          ? "Jordan Lee"
          : "Alex Morgan";
    const sampleEmail =
      sampleContactId === "priya"
        ? "priya@northstar.example"
        : sampleContactId === "jordan"
          ? "jordan@northstar.example"
          : "alex@northstar.example";
    const blockSummary = (block: EmailBuilderBlock) => {
      if (block.type === "divider") return "Divider";
      if (block.type === "image") return block.url || "Image";
      const plainText = block.text
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return plainText || (block.type === "button" ? "Button" : "Text");
    };

    return (
      <div className="email-template-compose">
        <header className="email-template-compose-header">
          <Link
            aria-label="Back to email templates"
            className="email-template-back"
            href="/templates"
            onClick={(event) => {
              if (!isDraftDirty) return;
              if (!window.confirm("Discard your unsaved changes and go back?")) {
                event.preventDefault();
                return;
              }
              setEditorOpen(false);
            }}
          >
            <ArrowLeft aria-hidden="true" size={18} />
            <span>Templates</span>
          </Link>
          <div className="email-template-title-group">
            <label className="sr-only" htmlFor="email-template-name">
              Template name
            </label>
            <input
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? "template-name-error" : undefined}
              autoComplete="off"
              id="email-template-name"
              maxLength={100}
              onBlur={() => setFieldTouched((current) => ({ ...current, name: true }))}
              onChange={(event) => updateDraft("name", event.target.value)}
              placeholder="Untitled template"
              ref={nameInputRef}
              value={draft.name}
            />
            {nameError && (
              <span className="email-template-inline-error" id="template-name-error">
                {nameError}
              </span>
            )}
          </div>
          <span
            aria-live="polite"
            className={`email-template-save-status is-${draftSaveStatus}`}
          >
            {draftSaveStatus === "saving"
              ? "Saving…"
              : draftSaveStatus === "error"
                ? "Draft not saved"
                : "Draft saved"}
          </span>
          <div className="email-template-header-actions">
            <button
              className="button button-secondary"
              disabled={!canSendTest}
              onClick={() => setSendTestDialogOpen(true)}
              title={
                canSendTest
                  ? "Send a test using the saved template"
                  : "Save the template and choose a contact and Gmail account first"
              }
              type="button"
            >
              Send test email
            </button>
            <button
              className="button button-primary"
              disabled={!canSaveDraft}
              form="email-template-compose-form"
              type="submit"
            >
              {saveMutation.isPending ? "Saving…" : "Save template"}
            </button>
          </div>
        </header>

        <div className="email-template-compose-intro">
          <h1>{editingTemplateId ? "Edit email template" : "Create an email template"}</h1>
          <p>Write a message and preview it with sample contact details.</p>
        </div>

        <main className="email-template-compose-grid">
          <form
            className="email-template-editor-column"
            id="email-template-compose-form"
            noValidate
            onSubmit={saveTemplate}
          >
            <section aria-labelledby="email-template-subject-label" className="email-template-subject">
              <div className="email-template-field-heading">
                <label id="email-template-subject-label" htmlFor="email-template-subject">
                  Subject
                </label>
                <span aria-live="polite">{draft.subject.length}/150</span>
              </div>
              <div className="email-template-subject-entry">
                <input
                  aria-describedby={subjectError ? "template-subject-error" : undefined}
                  aria-invalid={Boolean(subjectError)}
                  id="email-template-subject"
                  maxLength={150}
                  onBlur={() =>
                    setFieldTouched((current) => ({ ...current, subject: true }))
                  }
                  onChange={(event) => {
                    updateDraft("subject", event.target.value);
                    if (event.target.value.endsWith("{{")) {
                      setFieldPickerTarget("subject");
                    }
                  }}
                  placeholder="Add a subject line"
                  ref={subjectInputRef}
                  value={draft.subject}
                />
                <button
                  aria-label="Insert a personalization field in the subject"
                  className="email-template-insert-field"
                  onClick={() => setFieldPickerTarget("subject")}
                  onMouseDown={(event) => event.preventDefault()}
                  type="button"
                >
                  <Plus aria-hidden="true" size={15} />
                  Insert field
                </button>
                {fieldPickerTarget === "subject" && (
                  <EmailTemplateFieldPicker
                    onClose={() => setFieldPickerTarget(null)}
                    onSelect={insertField}
                    variables={variables}
                  />
                )}
              </div>
              {subjectError && (
                <span className="email-template-inline-error" id="template-subject-error">
                  {subjectError}
                </span>
              )}
            </section>

            <div aria-label="Email editor mode" className="email-template-mode-tabs" role="tablist">
              <button
                aria-selected={builderMode === "visual"}
                className={builderMode === "visual" ? "is-active" : ""}
                onClick={() => {
                  if (builderMode === "html") {
                    const parsed = parseEmailBuilderBlocks(draft.body_content);
                    if (!parsed) {
                      toast.warning("This HTML cannot be edited in Visual mode.");
                      return;
                    }
                    setBuilderBlocks(parsed);
                    setSelectedBuilderBlockId(parsed[0]?.id ?? null);
                  }
                  setBuilderMode("visual");
                }}
                role="tab"
                type="button"
              >
                Visual
              </button>
              <button
                aria-selected={builderMode === "html"}
                className={builderMode === "html" ? "is-active" : ""}
                onClick={() => setBuilderMode("html")}
                role="tab"
                type="button"
              >
                HTML (advanced)
              </button>
            </div>

            {builderMode === "visual" ? (
              <>
                <div className="email-template-toolbar" aria-label="Message formatting">
                  <button
                    aria-label="Bold"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyEditorCommand("bold")}
                    title="Bold"
                    type="button"
                  >
                    <Bold aria-hidden="true" size={17} />
                  </button>
                  <button
                    aria-label="Italic"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyEditorCommand("italic")}
                    title="Italic"
                    type="button"
                  >
                    <Italic aria-hidden="true" size={17} />
                  </button>
                  <button
                    aria-label="Add link"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      const url = window.prompt("Enter a link URL");
                      if (url && isSafeEmailUrl(url)) {
                        applyEditorCommand("createLink", url);
                      }
                    }}
                    title="Add link"
                    type="button"
                  >
                    <LinkIcon aria-hidden="true" size={17} />
                  </button>
                  <button
                    aria-label="Bulleted list"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyEditorCommand("insertUnorderedList")}
                    title="Bulleted list"
                    type="button"
                  >
                    <List aria-hidden="true" size={17} />
                  </button>
                  <span className="email-template-toolbar-divider" />
                  <button
                    className="email-template-toolbar-text"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() =>
                      setFieldPickerTarget(
                        activeBlock?.id ?? builderBlocks[0]?.id ?? null,
                      )
                    }
                    type="button"
                  >
                    <Plus aria-hidden="true" size={15} />
                    Insert field
                  </button>
                  <button
                    className="email-template-toolbar-text"
                    onClick={openDraftPanel}
                    type="button"
                  >
                    <Sparkles aria-hidden="true" size={16} />
                    Write with AI
                  </button>
                </div>

                <section aria-label="Email message blocks" className="email-template-block-list">
                  {builderBlocks.map((block, index) => {
                    const isExpanded = block.id === selectedBuilderBlockId;
                    return (
                      <article
                        aria-label={`${block.type === "paragraph" ? "Text" : block.type} block ${index + 1}`}
                        className={`email-template-block${isExpanded ? " is-expanded" : ""}`}
                        key={block.id}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          const movingId = event.dataTransfer.getData("text/plain");
                          if (movingId) reorderBuilderBlock(movingId, block.id);
                        }}
                      >
                        <div className="email-template-block-summary">
                          <button
                            aria-label={`Edit ${block.type === "paragraph" ? "text" : block.type} block`}
                            className="email-template-block-open"
                            onClick={() =>
                              setSelectedBuilderBlockId(isExpanded ? null : block.id)
                            }
                            type="button"
                          >
                            <span
                              aria-label="Drag to reorder"
                              className="email-template-drag-handle"
                              draggable
                              onDragStart={(event) => {
                                event.dataTransfer.setData("text/plain", block.id);
                                event.dataTransfer.effectAllowed = "move";
                              }}
                              title="Drag to reorder"
                            >
                              <GripVertical aria-hidden="true" size={18} />
                            </span>
                            <strong>
                              {block.type === "paragraph"
                                ? "Text"
                                : block.type[0].toUpperCase() + block.type.slice(1)}
                            </strong>
                            <span className="email-template-block-summary-text">
                              {blockSummary(block)}
                            </span>
                          </button>
                          <div className="email-template-block-actions">
                            <button
                              aria-label={`Move block ${index + 1} up`}
                              disabled={index === 0}
                              onClick={() => moveBuilderBlock(block.id, -1)}
                              title="Move up"
                              type="button"
                            >
                              <ChevronUp aria-hidden="true" size={17} />
                            </button>
                            <button
                              aria-label={`Move block ${index + 1} down`}
                              disabled={index === builderBlocks.length - 1}
                              onClick={() => moveBuilderBlock(block.id, 1)}
                              title="Move down"
                              type="button"
                            >
                              <ChevronDown aria-hidden="true" size={17} />
                            </button>
                            <button
                              aria-label={`Delete ${block.type === "paragraph" ? "text" : block.type} block`}
                              onClick={() => removeBuilderBlock(block.id)}
                              title="Delete block"
                              type="button"
                            >
                              <Trash2 aria-hidden="true" size={16} />
                            </button>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="email-template-block-content">
                            {block.type === "divider" ? (
                              <div className="email-template-divider-sample" aria-hidden="true" />
                            ) : block.type === "image" ? (
                              <>
                                <label className="email-template-image-input">
                                  Image URL
                                  <input
                                    aria-label="Image URL"
                                    onChange={(event) =>
                                      updateBuilderBlock(block.id, { url: event.target.value })
                                    }
                                    placeholder="https://example.com/image.jpg"
                                    value={block.url ?? ""}
                                  />
                                </label>
                                <label className="email-template-image-input">
                                  Alternative text
                                  <input
                                    aria-label="Image alternative text"
                                    onChange={(event) =>
                                      updateBuilderBlock(block.id, { altText: event.target.value })
                                    }
                                    placeholder="Describe the image"
                                    value={block.altText ?? ""}
                                  />
                                </label>
                              </>
                            ) : (
                              <EmailTemplateRichEditor
                                editorRef={(element) => {
                                  if (element) richEditorRefs.current.set(block.id, element);
                                  else richEditorRefs.current.delete(block.id);
                                }}
                                label={`${block.type === "button" ? "Button text" : "Text block"} content`}
                                onBlur={() =>
                                  setFieldTouched((current) => ({ ...current, body: true }))
                                }
                                onChange={(value) =>
                                  updateBuilderBlock(block.id, { text: value })
                                }
                                onFocus={() => setSelectedBuilderBlockId(block.id)}
                                onRequestFieldPicker={() => setFieldPickerTarget(block.id)}
                                value={block.text}
                                variables={variables}
                              />
                            )}
                            {block.type === "button" && (
                              <label className="email-template-image-input">
                                Button link
                                <input
                                  aria-label="Button link"
                                  onChange={(event) =>
                                    updateBuilderBlock(block.id, { url: event.target.value })
                                  }
                                  placeholder="https://example.com"
                                  value={block.url ?? ""}
                                />
                              </label>
                            )}
                            {fieldPickerTarget === block.id && (
                              <EmailTemplateFieldPicker
                                onClose={() => setFieldPickerTarget(null)}
                                onSelect={insertField}
                                variables={variables}
                              />
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                  {fieldTouched.body && bodyError && (
                    <span className="email-template-inline-error" role="alert">
                      {bodyError}
                    </span>
                  )}
                  {hasInvalidBuilderBlocks && (
                    <span className="email-template-inline-error" role="alert">
                      Add a valid link to each button and image before saving.
                    </span>
                  )}
                </section>
                <div aria-label="Add to your email" className="email-template-add-block">
                  <span>Add to your email</span>
                  {(
                    [
                      ["paragraph", "Text", Plus],
                      ["button", "Button", Plus],
                      ["image", "Image", ImageIcon],
                      ["divider", "Divider", Minus],
                    ] as const
                  ).map(([type, label, Icon]) => (
                    <button
                      key={type}
                      onClick={() => addBuilderBlock(type)}
                      type="button"
                    >
                      <Icon aria-hidden="true" size={16} />
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <section className="email-template-html-editor">
                <label htmlFor="email-template-html">HTML email body</label>
                <textarea
                  aria-describedby={bodyError ? "template-body-error" : undefined}
                  aria-invalid={Boolean(bodyError)}
                  id="email-template-html"
                  onBlur={() =>
                    setFieldTouched((current) => ({ ...current, body: true }))
                  }
                  onChange={(event) => updateDraft("body_content", event.target.value)}
                  placeholder="<p>Write your email...</p>"
                  ref={bodyInputRef}
                  rows={14}
                  value={draft.body_content}
                />
                {bodyError && (
                  <span className="email-template-inline-error" id="template-body-error">
                    {bodyError}
                  </span>
                )}
                <button
                  className="email-template-insert-field"
                  onClick={() => setFieldPickerTarget("body_content")}
                  onMouseDown={(event) => event.preventDefault()}
                  type="button"
                >
                  <Plus aria-hidden="true" size={15} />
                  Insert field
                </button>
                {fieldPickerTarget === "body_content" && (
                  <EmailTemplateFieldPicker
                    onClose={() => setFieldPickerTarget(null)}
                    onSelect={(placeholder) => insertVariable("body_content", placeholder)}
                    variables={variables}
                  />
                )}
              </section>
            )}
            {templateContentError && (
              <p className="email-template-inline-error" role="alert">
                {templateContentError}
              </p>
            )}
            {saveMutation.isError && (
              <p className="email-template-inline-error" role="alert">
                {errorMessage(saveMutation.error)}
              </p>
            )}
          </form>

          <aside
            aria-label="Live email preview"
            className={`email-template-preview-column${previewOpen ? " is-open" : ""}`}
          >
            <div className="email-template-preview-heading">
              <h2>Preview</h2>
              <button
                aria-expanded={previewOpen}
                className="email-template-preview-collapse"
                onClick={() => setPreviewOpen((open) => !open)}
                type="button"
              >
                {previewOpen ? "Hide preview" : "Show preview"}
              </button>
            </div>
            {previewOpen && (
              <>
                <div className="email-template-preview-controls">
                  <label>
                    Preview as:
                    <select
                      onChange={(event) =>
                        setSampleContactId(event.target.value as SampleContactId)
                      }
                      value={sampleContactId}
                    >
                      <option value="priya">Priya Shah</option>
                      <option value="jordan">Jordan Lee</option>
                      <option value="alex">Alex Morgan</option>
                    </select>
                  </label>
                  <div aria-label="Preview width" className="email-template-device-toggle">
                    <button
                      aria-pressed={emailPreviewMode === "desktop"}
                      onClick={() => setEmailPreviewMode("desktop")}
                      type="button"
                    >
                      Desktop
                    </button>
                    <button
                      aria-pressed={emailPreviewMode === "mobile"}
                      onClick={() => setEmailPreviewMode("mobile")}
                      type="button"
                    >
                      Mobile
                    </button>
                  </div>
                </div>
                <div className="email-template-preview-canvas">
                  <div
                    className={`email-template-email-frame is-${emailPreviewMode}`}
                    style={{
                      width: emailPreviewMode === "desktop" ? 600 : 375,
                    }}
                  >
                    <div className="email-template-email-header">
                      <span>From</span>
                      <strong>Alex Morgan &lt;alex@example.com&gt;</strong>
                      <span>To</span>
                      <strong>{sampleContactName} &lt;{sampleEmail}&gt;</strong>
                      <span>Subject</span>
                      <strong className={!draft.subject.trim() ? "is-placeholder" : ""}>
                        {draft.subject.trim()
                          ? renderEmailTemplateWithSampleData(
                              draft.subject,
                              sampleContactId,
                            )
                          : "Your subject line"}
                      </strong>
                    </div>
                    <iframe
                      aria-label={`Email preview for ${sampleContactName}`}
                      className="email-template-email-body"
                      sandbox=""
                      srcDoc={buildEmailPreviewDocument(
                        renderEmailTemplateWithSampleData(
                          draft.body_content,
                          sampleContactId,
                        ),
                      )}
                      title="Rendered email"
                    />
                  </div>
                </div>
              </>
            )}
          </aside>
        </main>

        <div className="email-template-mobile-save-bar">
          <span aria-live="polite">
            {draftSaveStatus === "saving"
              ? "Saving…"
              : draftSaveStatus === "error"
                ? "Draft not saved"
                : "Draft saved"}
          </span>
          <button
            className="button button-primary"
            disabled={!canSaveDraft}
            form="email-template-compose-form"
            type="submit"
          >
            {saveMutation.isPending ? "Saving…" : "Save template"}
          </button>
        </div>

        {sendTestDialogOpen && (
          <div
            aria-labelledby="send-test-title"
            aria-modal="true"
            className="email-template-modal-backdrop"
            role="dialog"
          >
            <section className="email-template-modal">
              <button
                aria-label="Close send test dialog"
                className="email-template-modal-close"
                onClick={() => setSendTestDialogOpen(false)}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
              <h2 id="send-test-title">Send a test email</h2>
              <p>
                This sends the saved template to the selected contact using the connected
                Gmail account.
              </p>
              <label>
                Website
                <select
                  onChange={(event) => {
                    setWebsiteId(event.target.value);
                    setContactId("");
                  }}
                  value={websiteId}
                >
                  <option value="">Choose a website</option>
                  {websites.map((website) => (
                    <option key={website.id} value={website.id}>
                      {website.business_name || website.domain}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Recipient
                <select
                  onChange={(event) => setContactId(event.target.value)}
                  value={contactId}
                >
                  <option value="">Choose a contact</option>
                  {contacts
                    .filter((contact) => Boolean(contact.business_email))
                    .map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name || "Unnamed contact"} ({contact.business_email || "no email"})
                    </option>
                    ))}
                </select>
              </label>
              <label>
                Sending account
                <select
                  onChange={(event) => setGmailAccountId(event.target.value)}
                  value={gmailAccountId}
                >
                  <option value="">Choose a Gmail account</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.email_address}
                    </option>
                  ))}
                </select>
              </label>
              {sendMutation.isError && (
                <p className="email-template-inline-error" role="alert">
                  {errorMessage(sendMutation.error)}
                </p>
              )}
              <div className="email-template-modal-actions">
                <button
                  className="button button-secondary"
                  onClick={() => setSendTestDialogOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="button button-primary"
                  disabled={!canSendTest || !contactId || !activeWebsiteId || !activeGmailAccountId}
                  onClick={requestSend}
                  type="button"
                >
                  {sendMutation.isPending ? "Sending…" : "Send test email"}
                </button>
              </div>
            </section>
          </div>
        )}

        {draftPanelOpen && (
          <div
            aria-labelledby="write-with-ai-title"
            aria-modal="true"
            className="email-template-modal-backdrop"
            role="dialog"
          >
            <section className="email-template-modal">
              <button
                aria-label="Close AI writing dialog"
                className="email-template-modal-close"
                onClick={() => setDraftPanelOpen(false)}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
              <h2 id="write-with-ai-title">Write with AI</h2>
              <p>Describe the message you want. Review the draft before saving.</p>
              <label htmlFor="email-template-ai-prompt">What should this email say?</label>
              <textarea
                id="email-template-ai-prompt"
                onChange={(event) => setGenerationPrompt(event.target.value)}
                placeholder="For example, introduce our new service to a potential customer."
                ref={generationPromptRef}
                rows={5}
                value={generationPrompt}
              />
              <label>
                AI provider
                <select
                  onChange={(event) =>
                    setGenerationProvider(event.target.value as EmailDraftProvider)
                  }
                  value={generationProvider}
                >
                  <option value="gemini">Gemini</option>
                  <option value="groq">Groq</option>
                </select>
              </label>
              {generationProvider === "groq" && (
                <label>
                  Model
                  <select
                    onChange={(event) => setGroqModel(event.target.value)}
                    value={selectedGroqModel}
                  >
                    {availableGroqModels.map((model) => (
                      <option key={model} value={model}>{model}</option>
                    ))}
                  </select>
                </label>
              )}
              {!providerConfigured && (
                <p className="email-template-inline-error" role="status">
                  {providerName} is not configured for this organization.
                </p>
              )}
              {generateMutation.isError && (
                <p className="email-template-inline-error" role="alert">
                  {errorMessage(generateMutation.error)}
                </p>
              )}
              <div className="email-template-modal-actions">
                <button
                  className="button button-secondary"
                  onClick={() => setDraftPanelOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="button button-primary"
                  disabled={
                    !generationPrompt.trim() ||
                    !providerConfigured ||
                    generateMutation.isPending
                  }
                  onClick={() => generateMutation.mutate()}
                  type="button"
                >
                  {generateMutation.isPending ? "Writing…" : "Generate draft"}
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`email-templates-page${editorOpen ? " is-editor-open" : ""}`}>
      {!editorOpen && (
        <header className="email-templates-heading">
          <h1>Email templates</h1>
          {isAdmin ? (
            <button
              className="button button-primary template-create-action"
              onClick={() => router.push("/templates/create")}
              type="button"
            >
              <Plus aria-hidden="true" size={17} />
              New template
            </button>
          ) : sessionQuery.isSuccess ? (
            <p className="template-admin-note">
              Ask an admin to add or edit templates.
            </p>
          ) : null}
        </header>
      )}

      {createPermissionNotice && (
        <div className="email-template-alert template-permission-alert" role="status">
          Only organization admins can create or edit shared templates.
        </div>
      )}

      <div className={`email-template-layout${editorOpen || routeMode || sessionQuery.isError ? " is-editor-open" : ""}${mobilePreviewOpen ? " is-mobile-preview-open" : ""}`}>
        {!editorOpen && !routeMode && !sessionQuery.isError && (
          <aside aria-label="Email template library" className="panel template-library">
            <label className="template-library-search">
              <Search aria-hidden="true" size={15} />
              <input
                aria-label="Search templates"
                maxLength={200}
                onChange={(event) => {
                  setTemplateSearchInput(event.target.value);
                  setTemplatePage(0);
                  preserveActiveTemplate();
                  updateSelectedTemplateIds([]);
                }}
                placeholder="Search templates"
                type="search"
                value={templateSearchInput}
              />
            </label>
            {isAdmin && templates.length > 0 && (
              <div className="template-library-heading">
                <label className="template-select-all">
                  <input
                    aria-checked={
                      currentPageSelectedCount > 0 && !allCurrentPageSelected
                        ? "mixed"
                        : allCurrentPageSelected
                    }
                    aria-label="Select all templates on this page"
                    checked={allCurrentPageSelected}
                    onChange={(event) => {
                      const pageIds = templates.map((template) => template.id);
                      updateSelectedTemplateIds((current) =>
                        event.target.checked
                          ? [...new Set([...current, ...pageIds])]
                          : current.filter((id) => !pageIds.includes(id)),
                      );
                    }}
                    type="checkbox"
                  />
                  <span>Select page</span>
                </label>
              </div>
            )}
            {isAdmin && selectedTemplateIds.length > 0 && (
              <div className="template-bulk-actions">
                <span>{selectedTemplateIds.length} selected</span>
                <button
                  className="button button-danger"
                  onClick={() => {
                    setDeleteDialogTemplateIds([...selectedTemplateIds]);
                    setDeleteDialogError(null);
                  }}
                  type="button"
                >
                  <Trash2 aria-hidden="true" size={14} />
                  Delete selected
                </button>
              </div>
            )}

            {(sessionQuery.isPending || (organizationId && templatesQuery.isLoading)) && (
              <p className="template-state" role="status">Loading templates…</p>
            )}
            {templatesQuery.isError && (
              <div className="template-state template-state-error" role="alert">
                <p>Could not load templates.</p>
                <span>{errorMessage(templatesQuery.error)}</span>
                <button
                  className="button button-secondary"
                  onClick={() => void templatesQuery.refetch()}
                  type="button"
                >
                  Try again
                </button>
              </div>
            )}
            {templatesQuery.isSuccess && templates.length === 0 && (
              <div className="template-state">
                <span className="template-empty-icon" aria-hidden="true">✉</span>
                <strong>
                  {templateSearch ? "No matching templates" : "No templates yet"}
                </strong>
                <span>
                  {templateSearch
                    ? "Try a different search."
                    : isAdmin
                    ? "Create a template to start building reusable outreach."
                    : "An organization admin can create shared templates."}
                </span>
              </div>
            )}
            {templates.length > 0 && (
              <ul className="template-list">
                {templates.map((template) => (
                  <li
                    className={`template-list-row${isAdmin ? " has-select" : ""}${selectedTemplateIds.includes(template.id) ? " is-selected" : ""}`}
                    key={template.id}
                  >
                    {isAdmin && (
                      <input
                        aria-label={`Select ${template.name}`}
                        checked={selectedTemplateIds.includes(template.id)}
                        onChange={(event) =>
                          updateSelectedTemplateIds((current) =>
                            event.target.checked
                              ? [...current, template.id]
                              : current.filter((id) => id !== template.id),
                          )
                        }
                        type="checkbox"
                      />
                    )}
                    <button
                      aria-current={activeTemplate?.id === template.id ? "true" : undefined}
                      className={`template-list-item${activeTemplate?.id === template.id ? " is-active" : ""}`}
                      onClick={() => selectTemplate(template)}
                      type="button"
                    >
                      <span className="template-list-copy">
                        <strong>{template.name}</strong>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="template-library-footer">
              <div aria-label="Template list pagination" className="template-pagination">
                <button
                  aria-label="Previous page"
                  className="button button-secondary"
                  disabled={
                    !templatesQuery.isSuccess ||
                    templatePage === 0 ||
                    templatesQuery.isFetching
                  }
                  onClick={() => {
                    preserveActiveTemplate();
                    setTemplatePage((current) => Math.max(0, current - 1));
                  }}
                  type="button"
                >
                  <ChevronLeft aria-hidden="true" size={15} />
                </button>
                <span>
                  Page {templatePage + 1} of {totalTemplatePages}
                </span>
                <button
                  aria-label="Next page"
                  className="button button-secondary"
                  disabled={
                    !templatesQuery.isSuccess ||
                    templatePage + 1 >= totalTemplatePages ||
                    templatesQuery.isFetching
                  }
                  onClick={() => {
                    preserveActiveTemplate();
                    setTemplatePage((current) =>
                      Math.min(totalTemplatePages - 1, current + 1),
                    );
                  }}
                  type="button"
                >
                  <ChevronRight aria-hidden="true" size={15} />
                </button>
              </div>
              {templatesQuery.isSuccess && (
                <span>
                  {totalTemplateCount}{" "}
                  {totalTemplateCount === 1 ? "template" : "templates"}
                </span>
              )}
            </div>
          </aside>
        )}

        <section
          aria-label={editorOpen ? "Email template editor" : "Selected email template"}
          className={`template-workspace${editorOpen ? " is-editing" : " panel"}`}
        >
          {routeMode === "edit" && routeTemplateQuery.isPending ? (
            <p className="template-state" role="status">Loading template…</p>
          ) : routeMode === "edit" && routeTemplateQuery.isError ? (
            <div className="template-state template-state-error" role="alert">
              <p>Could not load this template.</p>
              <span>{errorMessage(routeTemplateQuery.error)}</span>
              <button
                className="button button-secondary"
                onClick={() => void routeTemplateQuery.refetch()}
                type="button"
              >
                Try again
              </button>
            </div>
          ) : routeMode === "create" && !editorOpen ? (
            <p className="template-state" role="status">Preparing template editor…</p>
          ) : editorOpen ? (
            <div className="template-editor">
              <div className="template-section-heading">
                <div>
                  <h2>
                    {editingTemplateId
                      ? "Edit your template"
                      : "Create an email template"}
                  </h2>
                  <p className="template-editor-subtitle">
                    {editingTemplateId
                      ? "Make changes to your message and review it before saving."
                      : "Write your message in plain language and preview it as you go."}
                  </p>
                </div>
              </div>

              {!isAdmin && (
                <div className="email-template-alert email-template-alert-error" role="alert">
                  Only organization admins can create or edit templates.
                </div>
              )}

              <form
                className={`template-form${builderMode === "visual" ? " is-visual-builder" : ""}`}
                onSubmit={saveTemplate}
              >
                <div className="template-form-fields">
                  <div className="template-form-meta">
                    <label className="template-field">
                      Template name
                      <input
                        autoComplete="off"
                        maxLength={200}
                        name="template_name"
                        onChange={(event) => updateDraft("name", event.target.value)}
                        placeholder="e.g. First-touch introduction…"
                        ref={nameInputRef}
                        required
                        value={draft.name}
                      />
                    </label>
                    <label className="template-field">
                      Subject
                      <input
                        autoComplete="off"
                        maxLength={998}
                        name="template_subject"
                        onFocus={() => setVariableTarget("subject")}
                        onChange={(event) => updateDraft("subject", event.target.value)}
                        placeholder="A short, relevant subject…"
                        ref={subjectInputRef}
                        required
                        value={draft.subject}
                      />
                    </label>
                  </div>
                  <section
                    aria-labelledby="template-content-title"
                    className="template-body-editor"
                  >
                    <div className="template-body-editor-heading">
                      <div>
                        <h3 id="template-content-title">Email content</h3>
                        <p>Write in plain language. Your preview updates as you edit.</p>
                      </div>
                      {(!editingTemplateId || builderBlocks.length > 0) && (
                        <div
                          aria-label="Email content editor"
                          className="template-editor-mode"
                          role="group"
                        >
                          <button
                            aria-pressed={builderMode === "visual"}
                            className={builderMode === "visual" ? "is-active" : ""}
                            onClick={() => {
                              if (builderMode === "html") {
                                updateDraft(
                                  "body_content",
                                  renderEmailBuilderBlocks(builderBlocks),
                                );
                              }
                              setBuilderMode("visual");
                            }}
                            type="button"
                          >
                            Edit content
                          </button>
                          <button
                            aria-pressed={builderMode === "html"}
                            className={builderMode === "html" ? "is-active" : ""}
                            onClick={() => setBuilderMode("html")}
                            type="button"
                          >
                            HTML (advanced)
                          </button>
                        </div>
                      )}
                    </div>

                    {builderMode === "visual" ? (
                      <div className="template-visual-builder">
                        <div className="template-builder-block-list">
                          {builderBlocks.length === 0 && (
                            <p className="template-builder-empty">
                              Add a section to start writing your email.
                            </p>
                          )}
                          {builderBlocks.map((block, index) => (
                            <article
                              className={`template-builder-block${selectedBuilderBlockId === block.id ? " is-selected" : ""}`}
                              key={block.id}
                              onFocus={() => setSelectedBuilderBlockId(block.id)}
                            >
                              <div className="template-builder-block-heading">
                                <span>
                                  {block.type === "heading"
                                    ? "Heading"
                                    : block.type === "button"
                                      ? "Button"
                                      : "Text"}
                                  <small>{index + 1} of {builderBlocks.length}</small>
                                </span>
                                <div>
                                  <button
                                    aria-label={`Move section ${index + 1} up`}
                                    disabled={index === 0}
                                    onClick={() => moveBuilderBlock(block.id, -1)}
                                    title="Move up"
                                    type="button"
                                  >
                                    <ChevronUp aria-hidden="true" size={14} />
                                  </button>
                                  <button
                                    aria-label={`Move section ${index + 1} down`}
                                    disabled={index === builderBlocks.length - 1}
                                    onClick={() => moveBuilderBlock(block.id, 1)}
                                    title="Move down"
                                    type="button"
                                  >
                                    <ChevronDown aria-hidden="true" size={14} />
                                  </button>
                                  <button
                                    aria-label={`Remove section ${index + 1}`}
                                    onClick={() => removeBuilderBlock(block.id)}
                                    title="Remove section"
                                    type="button"
                                  >
                                    <Trash2 aria-hidden="true" size={13} />
                                  </button>
                                </div>
                              </div>
                              <label className="template-field">
                                {block.type === "heading"
                                  ? "Heading text"
                                  : block.type === "button"
                                    ? "Button label"
                                    : "Message text"}
                                {block.type === "heading" || block.type === "button" ? (
                                  <input
                                    maxLength={500}
                                    onChange={(event) =>
                                      updateBuilderBlock(block.id, {
                                        text: event.target.value,
                                      })
                                    }
                                    placeholder={
                                      block.type === "heading"
                                        ? "Write a clear heading…"
                                        : "e.g. Learn more…"
                                    }
                                    required
                                    value={block.text}
                                  />
                                ) : (
                                  <textarea
                                    maxLength={5000}
                                    onChange={(event) =>
                                      updateBuilderBlock(block.id, {
                                        text: event.target.value,
                                      })
                                    }
                                    placeholder="Write your message in plain language…"
                                    required
                                    rows={3}
                                    value={block.text}
                                  />
                                )}
                              </label>
                              {block.type === "button" && (
                                <label className="template-field">
                                  Button link
                                  <input
                                    aria-invalid={
                                      block.url && !isSafeEmailUrl(block.url)
                                        ? "true"
                                        : undefined
                                    }
                                    onChange={(event) =>
                                      updateBuilderBlock(block.id, {
                                        url: event.target.value,
                                      })
                                    }
                                    placeholder="https://example.com"
                                    required
                                    type="url"
                                    value={block.url ?? ""}
                                  />
                                  {block.url && !isSafeEmailUrl(block.url) && (
                                    <span className="template-field-hint" role="alert">
                                      Enter a full http, https, or mailto link.
                                    </span>
                                  )}
                                </label>
                              )}
                            </article>
                          ))}
                          <div className="template-builder-add-actions">
                            <span>Add to your email</span>
                            <button onClick={() => addBuilderBlock("heading")} type="button">
                              <Plus aria-hidden="true" size={14} /> Heading
                            </button>
                            <button onClick={() => addBuilderBlock("paragraph")} type="button">
                              <Plus aria-hidden="true" size={14} /> Text
                            </button>
                            <button onClick={() => addBuilderBlock("button")} type="button">
                              <Plus aria-hidden="true" size={14} /> Button
                            </button>
                          </div>
                          {hasInvalidBuilderBlocks && (
                            <p className="template-builder-validation" role="status">
                              Add a valid link to each button and image before saving.
                            </p>
                          )}
                          {templateContentError && (
                            <p className="template-builder-validation" role="alert">
                              {templateContentError}
                            </p>
                          )}
                        </div>

                        <section
                          aria-label="Live email preview"
                          className="template-builder-preview"
                        >
                          <div className="template-builder-preview-heading">
                            <div>
                              <strong>Live preview</strong>
                              <span>Updates as you edit</span>
                            </div>
                            <div
                              aria-label="Preview size"
                              className="template-preview-size"
                              role="group"
                            >
                              <button
                                aria-pressed={emailPreviewMode === "desktop"}
                                onClick={() => setEmailPreviewMode("desktop")}
                                type="button"
                              >
                                Desktop
                              </button>
                              <button
                                aria-pressed={emailPreviewMode === "mobile"}
                                onClick={() => setEmailPreviewMode("mobile")}
                                type="button"
                              >
                                Mobile
                              </button>
                            </div>
                          </div>
                          <div className="template-builder-preview-subject">
                            <span>Subject line</span>
                            <strong>{draft.subject || "Your subject line"}</strong>
                          </div>
                          <iframe
                            className={`template-builder-preview-frame${emailPreviewMode === "mobile" ? " is-mobile" : ""}`}
                            referrerPolicy="no-referrer"
                            sandbox=""
                            srcDoc={buildEmailPreviewDocument(draft.body_content)}
                            title={`${emailPreviewMode === "mobile" ? "Mobile" : "Desktop"} email preview`}
                          />
                        </section>
                      </div>
                    ) : (
                      <div className="template-html-editor">
                        {editingTemplateId && builderBlocks.length === 0 && (
                          <p className="template-field-hint">
                            This template uses custom HTML. You can edit the source below; existing content is kept as-is.
                          </p>
                        )}
                        {(!editingTemplateId || builderBlocks.length > 0) && (
                          <p className="template-field-hint">
                            Advanced option: edit the HTML directly. Switching back to the visual builder replaces these edits with your selected layout.
                          </p>
                        )}
                        <label className="template-field template-body-field">
                          HTML source
                          <textarea
                            className="template-body-input"
                            maxLength={200_000}
                            onFocus={() => setVariableTarget("body_content")}
                            onChange={(event) =>
                              updateDraft("body_content", event.target.value)
                            }
                            placeholder={"<p>Hi {{ contact.first_name | default(\"there\") }},</p>\n<p>I noticed {{ website.name }}...</p>"}
                            ref={bodyInputRef}
                            required
                            rows={16}
                            value={draft.body_content}
                          />
                        </label>
                      </div>
                    )}
                  </section>
                </div>

                <details className="template-variable-panel template-variable-disclosure">
                  <summary>
                    <span className="template-variable-summary-copy">
                      <strong id="template-variable-title">Personalize your email</strong>
                      <small>Insert contact or website details into your message.</small>
                    </span>
                    <span className="template-variable-summary-count">
                      {variables.length} {variables.length === 1 ? "field" : "fields"}
                      <ChevronDown aria-hidden="true" size={16} />
                    </span>
                  </summary>
                  <div className="template-variable-content">
                  <div className="template-variable-target-row">
                    <span className="template-variable-target-label">
                      Insert into
                    </span>
                    <div
                      aria-label="Insert personalization into"
                      className="template-variable-target"
                      role="group"
                    >
                      <button
                        aria-pressed={variableTarget === "subject"}
                        className="template-variable-target-button"
                        onClick={() => setVariableTarget("subject")}
                        type="button"
                      >
                        Subject
                      </button>
                      <button
                        aria-pressed={variableTarget === "body_content"}
                        className="template-variable-target-button"
                        onClick={() => setVariableTarget("body_content")}
                        type="button"
                      >
                        Body
                      </button>
                    </div>
                  </div>
                  <label className="template-variable-search">
                    <Search aria-hidden="true" size={15} />
                    <input
                      aria-label="Search personalization fields"
                      onChange={(event) => setVariableSearch(event.target.value)}
                      placeholder="Find a field…"
                      type="search"
                      value={variableSearch}
                    />
                  </label>
                  <div className="template-variable-list">
                    {variablesQuery.isError ? (
                      <p className="template-variable-error" role="alert">
                        Could not load fields: {errorMessage(variablesQuery.error)}
                      </p>
                    ) : variablesQuery.isPending ? (
                      <p className="template-state">Loading fields…</p>
                    ) : variableGroups.length ? (
                      <div className="template-variable-groups">
                        {variableGroups.map(({ group, items }) => (
                          <section
                            aria-labelledby={`template-variable-group-${group}`}
                            className="template-variable-group"
                            key={group}
                          >
                            <h4 id={`template-variable-group-${group}`}>
                              <span>{group}</span>
                              <span>{items.length}</span>
                            </h4>
                            <div className="template-variable-rows">
                              {items.map((variable) => (
                                <div className="template-variable-row" key={variable.path}>
                                  <span>
                                    <code>{variable.path}</code>
                                    <small>{variable.label}</small>
                                  </span>
                                  <button
                                    aria-label={`Insert ${variable.path} into the ${variableTarget === "subject" ? "subject" : "email body"}`}
                                    className="template-variable-action"
                                    disabled={
                                      variableTarget === "body_content" &&
                                      builderMode === "visual" &&
                                      !selectedBuilderBlockId
                                    }
                                    onClick={() =>
                                      insertVariable(variableTarget, variable.placeholder)
                                    }
                                    title={variable.description}
                                    type="button"
                                  >
                                    Insert
                                  </button>
                                </div>
                              ))}
                            </div>
                          </section>
                        ))}
                      </div>
                    ) : (
                      <p className="template-variable-empty" role="status">
                        {variables.length
                          ? "No fields match your search."
                          : "No personalization fields are available."}
                      </p>
                    )}
                  </div>
                  {variableTarget === "body_content" && builderMode === "visual" && (
                    <p className="template-variable-hint">
                      Select a section to insert a field at the end of its text.
                    </p>
                  )}
                  </div>
                </details>

                {saveMutation.isError && (
                  <div className="email-template-alert email-template-alert-error template-save-error" role="alert">
                    Could not save this template: {errorMessage(saveMutation.error)}
                  </div>
                )}
                <div className="template-form-actions">
                  {isAdmin && (
                    <button
                      aria-controls="template-ai-panel"
                      aria-haspopup="dialog"
                      className="template-ai-action"
                      onClick={openDraftPanel}
                      type="button"
                    >
                      <Sparkles aria-hidden="true" size={16} />
                      Ask AI
                      <ChevronDown aria-hidden="true" size={14} />
                    </button>
                  )}
                  <div className="template-form-action-buttons">
                    <button
                      className="button button-secondary"
                      disabled={!draft.body_content.trim()}
                      onClick={() => setTemplatePreviewOpen(true)}
                      type="button"
                    >
                      <Eye aria-hidden="true" size={15} />
                      Preview rendered email
                    </button>
                    <button
                      className="button button-secondary"
                      onClick={() => setEditorOpen(false)}
                      type="button"
                    >
                      Cancel
                    </button>
                    <button
                      className="button button-primary"
                      disabled={
                        !isAdmin ||
                        saveMutation.isPending
                      }
                      type="submit"
                    >
                      {saveMutation.isPending
                        ? "Saving…"
                        : editingTemplateId
                          ? "Save changes"
                          : "Save template"}
                    </button>
                  </div>
                </div>
              </form>

              {lastGroqUsage && (
                <p className="template-ai-message" role="status">
                  Last Groq request ({lastGroqUsage.model}):{" "}
                  {lastGroqUsage.usage.prompt_tokens.toLocaleString()} input +{" "}
                  {lastGroqUsage.usage.completion_tokens.toLocaleString()} output
                  = {lastGroqUsage.usage.total_tokens.toLocaleString()} tokens.
                  {typeof lastGroqUsage.usage.requests_remaining === "number" &&
                    ` ${lastGroqUsage.usage.requests_remaining.toLocaleString()} requests remaining.`}
                  {typeof lastGroqUsage.usage.tokens_remaining === "number" &&
                    ` ${lastGroqUsage.usage.tokens_remaining.toLocaleString()} tokens remaining in the rate-limit window.`}
                  {" "}Per-request usage, not account billing totals.
                </p>
              )}

              <dialog
                aria-labelledby="template-render-preview-title"
                className="template-ai-dialog template-render-dialog"
                onClose={() => setTemplatePreviewOpen(false)}
                ref={templatePreviewDialogRef}
              >
                <div className="template-ai-dialog-heading">
                  <div>
                    <h2 id="template-render-preview-title">Rendered template</h2>
                    <p>Live preview of the current subject and HTML body.</p>
                  </div>
                  <button
                    aria-label="Close rendered template preview"
                    className="template-ai-dialog-close"
                    onClick={() => setTemplatePreviewOpen(false)}
                    type="button"
                  >
                    <X aria-hidden="true" size={18} />
                  </button>
                </div>
                <div className="template-rendered-preview-heading">
                  <div>
                    <p className="eyebrow">SUBJECT</p>
                    <h3>{draft.subject || "No subject entered"}</h3>
                  </div>
                  <span className="template-preview-badge">Live preview</span>
                </div>
                <iframe
                  className="template-preview-frame"
                  referrerPolicy="no-referrer"
                  sandbox=""
                  srcDoc={buildEmailPreviewDocument(draft.body_content)}
                  title="Rendered template body"
                />
                <p className="template-ai-message">
                  Personalization placeholders remain visible here. Save the
                  template and use Preview and test to render values for a
                  website and contact.
                </p>
              </dialog>

              {isAdmin && (
                <dialog
                  aria-labelledby="template-ai-title"
                  className="template-ai-dialog template-ai-draft-dialog"
                  id="template-ai-panel"
                  onClose={() => setDraftPanelOpen(false)}
                  onClick={(event) => {
                    if (event.target === event.currentTarget) {
                      setDraftPanelOpen(false);
                    }
                  }}
                  ref={draftDialogRef}
                >
                  <div className="template-ai-dialog-heading">
                    <div>
                      <h2 id="template-ai-title">Create an AI draft</h2>
                      <p>Editable before saving.</p>
                    </div>
                    <button
                      aria-label="Close AI draft dialog"
                      className="template-ai-dialog-close"
                      onClick={() => setDraftPanelOpen(false)}
                      type="button"
                    >
                      <X aria-hidden="true" size={18} />
                    </button>
                  </div>
                  <div className="template-ai-provider-section">
                    <p className="template-ai-section-label">Draft provider</p>
                    <div
                      aria-label="Draft provider"
                      className="template-ai-provider-options"
                      role="group"
                    >
                      <button
                        aria-pressed={generationProvider === "gemini"}
                        className={`template-ai-provider-option${generationProvider === "gemini" ? " is-selected" : ""}`}
                        disabled={generateMutation.isPending}
                        onClick={() => selectDraftProvider("gemini")}
                        type="button"
                      >
                        <span>Gemini</span>
                        <span className="template-ai-provider-check" aria-hidden="true">
                          {generationProvider === "gemini" && <Check size={15} />}
                        </span>
                      </button>
                      <button
                        aria-pressed={generationProvider === "groq"}
                        className={`template-ai-provider-option${generationProvider === "groq" ? " is-selected" : ""}`}
                        disabled={generateMutation.isPending}
                        onClick={() => selectDraftProvider("groq")}
                        type="button"
                      >
                        <span>Groq</span>
                        <span className="template-ai-provider-check" aria-hidden="true">
                          {generationProvider === "groq" && <Check size={15} />}
                        </span>
                      </button>
                    </div>
                  </div>
                  <label className="template-ai-prompt">
                    <span className="template-ai-prompt-heading">
                      <span>Your brief</span>
                      <span aria-hidden="true">
                        {generationPrompt.length.toLocaleString()}/4,000
                      </span>
                    </span>
                    <textarea
                      disabled={generateMutation.isPending}
                      maxLength={4000}
                      minLength={8}
                      onChange={(event) => {
                        setGenerationPrompt(event.target.value);
                        generateMutation.reset();
                      }}
                      placeholder="Audience, goal, tone, and call to action"
                      ref={generationPromptRef}
                      rows={3}
                      value={generationPrompt}
                    />
                    {generationPrompt.trim().length > 0 &&
                      generationPrompt.trim().length < 8 && (
                        <span className="template-ai-field-error" role="status">
                          Enter at least 8 characters.
                        </span>
                      )}
                  </label>
                  {generationProvider === "groq" && providerConfigured && (
                    <>
                      {groqModelsQuery.isPending && (
                        <p className="template-ai-message" role="status">
                          Loading available Groq models…
                        </p>
                      )}
                      {groqModelsQuery.isError && (
                        <p className="template-ai-message is-error" role="alert">
                          Could not load Groq models:{" "}
                          {errorMessage(groqModelsQuery.error)}
                        </p>
                      )}
                      {groqModelsQuery.isSuccess &&
                        availableGroqModels.length === 0 && (
                          <p className="template-ai-message is-error" role="alert">
                            No Groq models with strict structured-output support are available for this key.
                          </p>
                        )}
                      {availableGroqModels.length > 0 && (
                        <label className="template-ai-prompt">
                          Model
                          <select
                            disabled={generateMutation.isPending}
                            onChange={(event) => setGroqModel(event.target.value)}
                            value={selectedGroqModel}
                          >
                            {availableGroqModels.map((model) => (
                              <option key={model} value={model}>
                                {model}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </>
                  )}
                  {draftSettingsQuery.isError && (
                    <p className="template-ai-message is-error" role="alert">
                      Could not check {providerName} settings.{" "}
                      {errorMessage(draftSettingsQuery.error)}
                    </p>
                  )}
                  {draftSettingsQuery.isPending && (
                    <p className="template-ai-message" role="status">
                      Checking {providerName} setup…
                    </p>
                  )}
                  {draftSettingsQuery.data && !providerConfigured && (
                    <p className="template-ai-config-notice">
                      <Info aria-hidden="true" size={16} />
                      <span>
                        Set up{" "}
                        <Link href={`/settings?section=${generationProvider}`}>
                          {providerName}
                        </Link>
                        {" "}in Settings to generate drafts.
                      </span>
                    </p>
                  )}
                  {generateMutation.isError && (
                    <p className="template-ai-message is-error" role="alert">
                      {errorMessage(generateMutation.error)}
                    </p>
                  )}
                  <div className="template-ai-dialog-footer">
                    <p>
                      Current fields will be replaced; nothing is sent.
                    </p>
                    <button
                      className="button button-primary"
                      disabled={
                        generateMutation.isPending ||
                        generationPrompt.trim().length < 8 ||
                        !providerConfigured ||
                        (generationProvider === "groq" &&
                          (groqModelsQuery.isPending ||
                            groqModelsQuery.isError ||
                            !selectedGroqModel))
                      }
                      onClick={() => generateMutation.mutate()}
                      type="button"
                    >
                      {generateMutation.isPending
                        ? (
                          <>
                            <LoaderCircle aria-hidden="true" className="template-ai-spinner" size={16} />
                            Generating…
                          </>
                        )
                        : "Generate draft"}
                    </button>
                  </div>
                </dialog>
              )}
            </div>
          ) : templatesQuery.isError ? (
            <div className="template-empty-workspace" role="alert">
              <span className="template-empty-icon" aria-hidden="true">!</span>
              <p className="eyebrow">TEMPLATES UNAVAILABLE</p>
              <h2>Could not load your templates</h2>
              <p>{errorMessage(templatesQuery.error)}</p>
              <button
                className="button button-secondary"
                onClick={() => void templatesQuery.refetch()}
                type="button"
              >
                Try again
              </button>
            </div>
          ) : sessionQuery.isError ? (
            <div className="template-empty-workspace" role="alert">
              <span className="template-empty-icon" aria-hidden="true">!</span>
              <p className="eyebrow">WORKSPACE UNAVAILABLE</p>
              <h2>Could not load your templates</h2>
              <p>{errorMessage(sessionQuery.error)}</p>
              <button
                className="button button-secondary"
                onClick={() => void sessionQuery.refetch()}
                type="button"
              >
                Try again
              </button>
            </div>
          ) : sessionQuery.isPending || templatesQuery.isLoading ? (
            <div className="template-loading-state" role="status" aria-label="Loading templates">
              <span className="template-loading-line is-short" />
              <span className="template-loading-line" />
              <span className="template-loading-block" />
              <span className="template-loading-line is-medium" />
            </div>
          ) : activeTemplate ? (
            <div className="template-detail-view">
              <div className="template-section-heading template-detail-heading">
                <div>
                  <button
                    className="button button-secondary template-mobile-back"
                    onClick={() => setMobilePreviewOpen(false)}
                    type="button"
                  >
                    <ChevronLeft aria-hidden="true" size={15} />
                    Templates
                  </button>
                  <h2>{activeTemplate.name}</h2>
                </div>
                <div className="template-detail-actions">
                  <button
                    className="button button-primary"
                    onClick={() => setSendOptionsOpen(true)}
                    type="button"
                  >
                    Send email
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        className="button button-secondary"
                        onClick={() =>
                          router.push(`/templates/${activeTemplate.id}/edit`)
                        }
                        type="button"
                      >
                        Edit template
                      </button>
                      <button
                        className="button button-danger"
                        onClick={() => {
                          setDeleteDialogTemplateIds([activeTemplate.id]);
                          setDeleteDialogError(null);
                        }}
                        type="button"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="template-subject-row">
                <span>Subject</span>
                <strong>{activeTemplate.subject}</strong>
              </div>
              <div className="template-detail-notices">
                {sendResult && (
                  <div
                    className="email-template-alert email-template-alert-success"
                    role="status"
                  >
                    {sendResult}
                  </div>
                )}
                {previewMutation.isError && (
                  <div className="template-inline-error" role="alert">
                    Could not render personalized preview: {errorMessage(previewMutation.error)}
                  </div>
                )}
              </div>

              <section aria-label="Rendered email preview" className="template-preview-pane">
                {displayedPreview ? (
                  <iframe
                    className="template-preview-frame"
                    referrerPolicy="no-referrer"
                    sandbox=""
                    srcDoc={previewDocument}
                    title="Rendered email body preview"
                  />
                ) : (
                  <div className="template-preview-empty">
                    <span aria-hidden="true">✉</span>
                    <p>Select a template to preview its email.</p>
                  </div>
                )}
              </section>

            </div>
          ) : templatesQuery.isPending ? (
            <div className="template-empty-workspace" role="status">
              <span className="template-empty-icon" aria-hidden="true">✉</span>
              <h2>Loading your templates…</h2>
            </div>
          ) : (
            <div className="template-empty-workspace">
              <span className="template-empty-icon" aria-hidden="true">✉</span>
              <p className="eyebrow">GET STARTED</p>
              <h2>Create a reusable email</h2>
              <p>
                Add a subject and HTML body, insert database-backed variables,
                then preview and send to a contact from your website records.
              </p>
              {isAdmin ? (
                <button
                  className="button button-primary"
                  onClick={() => router.push("/templates/create")}
                  type="button"
                >
                  <span aria-hidden="true">＋</span> Create your first template
                </button>
              ) : (
                <p className="template-empty-note">
                  Ask an organization admin to create the first shared template.
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {deleteDialogTemplateIds && (
        <div className="template-modal-backdrop">
          <section
            aria-labelledby="template-delete-confirm-heading"
            aria-modal="true"
            className="template-confirm-dialog template-delete-dialog"
            role="alertdialog"
          >
            <span className="template-dialog-icon" aria-hidden="true">
              <Trash2 size={18} />
            </span>
            <p className="eyebrow">CONFIRM DELETE</p>
            <h2 id="template-delete-confirm-heading">
              {deleteDialogTemplateIds.length === 1
                ? "Delete this template?"
                : `Delete ${deleteDialogTemplateIds.length} templates?`}
            </h2>
            <p>
              {deleteDialogTemplateIds.length === 1 ? (
                <>
                  This will permanently delete{" "}
                  <strong>
                    {templates.find(
                      (template) =>
                        template.id === deleteDialogTemplateIds[0],
                    )?.name ?? "this template"}
                  </strong>
                  . This action cannot be undone.
                </>
              ) : (
                <>
                  This will permanently delete{" "}
                  <strong>{deleteDialogTemplateIds.length} selected templates</strong>.
                  This action cannot be undone.
                </>
              )}
            </p>
            {deleteDialogError && (
              <p className="template-delete-dialog-error" role="alert">
                {deleteDialogError}
              </p>
            )}
            <div className="template-dialog-actions">
              <button
                className="button button-secondary"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  setDeleteDialogTemplateIds(null);
                  setDeleteDialogError(null);
                }}
                type="button"
              >
                Cancel
              </button>
              <button
                className="button button-danger"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteDialogTemplateIds)}
                type="button"
              >
                {deleteMutation.isPending
                  ? "Deleting…"
                  : deleteDialogError
                    ? "Retry delete"
                    : `Delete ${deleteDialogTemplateIds.length === 1 ? "template" : "templates"}`}
              </button>
            </div>
          </section>
        </div>
      )}

      {sendOptionsOpen && activeTemplate && (
        <div className="template-modal-backdrop">
          <section
            aria-labelledby="template-send-options-heading"
            aria-modal="true"
            className="template-confirm-dialog template-send-options-dialog"
            role="dialog"
          >
            <div className="template-send-options-heading">
              <div>
                <p className="eyebrow">SEND TEMPLATE</p>
                <h2 id="template-send-options-heading">Send email</h2>
                <p>{activeTemplate.name}</p>
              </div>
              <button
                aria-label="Close send email options"
                className="button button-secondary template-send-close"
                onClick={() => setSendOptionsOpen(false)}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>

            {websitesQuery.isError && (
              <div className="template-inline-error" role="alert">
                Could not load websites: {errorMessage(websitesQuery.error)}
              </div>
            )}
            {accountsQuery.isError && (
              <div className="template-inline-error" role="alert">
                Could not load your Gmail accounts:{" "}
                {errorMessage(accountsQuery.error)}
              </div>
            )}

            <div className="template-select-grid">
              <label className="template-field">
                Website
                <select
                  onChange={(event) => {
                    setWebsiteId(event.target.value);
                    setContactId("");
                    setPreview(null);
                    setSendResult(null);
                  }}
                  required
                  value={activeWebsiteId}
                >
                  <option value="">
                    {websitesQuery.isPending
                      ? "Loading websites…"
                      : websites.length
                        ? "Select a website"
                        : "No websites available"}
                  </option>
                  {websites.map((website) => (
                    <option key={website.id} value={website.id}>
                      {website.business_name || website.domain}
                    </option>
                  ))}
                </select>
              </label>
              <label className="template-field">
                Contact
                <select
                  disabled={!activeWebsiteId || contactsQuery.isPending}
                  onChange={(event) => {
                    setContactId(event.target.value);
                    setPreview(null);
                    setSendResult(null);
                  }}
                  required
                  value={contactId}
                >
                  <option value="">Select a contact</option>
                  {contacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name || contact.business_email || "Unnamed contact"}
                      {contact.business_email ? ` · ${contact.business_email}` : ""}
                    </option>
                  ))}
                </select>
                {contactsQuery.isError && (
                  <span className="template-field-hint" role="alert">
                    Could not load contacts: {errorMessage(contactsQuery.error)}
                  </span>
                )}
                {selectedContact && !selectedContact.business_email && (
                  <span className="template-field-hint" role="alert">
                    This contact has no business email.
                  </span>
                )}
              </label>
              <label className="template-field template-account-field">
                Send from
                <select
                  disabled={accounts.length === 0}
                  onChange={(event) => {
                    setGmailAccountId(event.target.value);
                    setPreview(null);
                    setSendResult(null);
                  }}
                  required
                  value={activeGmailAccountId}
                >
                  <option value="">
                    {accountsQuery.isPending
                      ? "Loading Gmail accounts…"
                      : accounts.length
                        ? "Select a Gmail account"
                        : "No assigned Gmail account"}
                  </option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.email_address}
                    </option>
                  ))}
                </select>
                {accounts.length === 0 && accountsQuery.isSuccess && (
                  <span className="template-field-hint">
                    Ask an admin to assign you a connected Gmail account.
                  </span>
                )}
              </label>
            </div>

            {previewMutation.isError && (
              <div className="template-inline-error" role="alert">
                Could not render personalized preview:{" "}
                {errorMessage(previewMutation.error)}
              </div>
            )}
            <div className="template-dialog-actions template-send-options-actions">
              <button
                className="button button-secondary"
                onClick={() => setSendOptionsOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="button button-secondary"
                disabled={
                  !activeWebsiteId ||
                  previewMutation.isPending ||
                  websitesQuery.isPending ||
                  contactsQuery.isPending
                }
                onClick={requestPreview}
                type="button"
              >
                {previewMutation.isPending
                  ? "Rendering…"
                  : "Render personalized preview"}
              </button>
              <button
                className="button button-primary"
                disabled={!canSend}
                onClick={() => {
                  setSendOptionsOpen(false);
                  setSendConfirmationOpen(true);
                }}
                type="button"
              >
                Review and send
              </button>
            </div>
          </section>
        </div>
      )}

      {sendConfirmationOpen && activeTemplate && selectedContact && (
        <div className="template-modal-backdrop">
          <section
            aria-labelledby="template-send-confirm-heading"
            aria-modal="true"
            className="template-confirm-dialog"
            role="alertdialog"
          >
            <span className="template-dialog-icon" aria-hidden="true">✉</span>
            <p className="eyebrow">CONFIRM SEND</p>
            <h2 id="template-send-confirm-heading">Send this email?</h2>
            <p>
              <strong>{activeTemplate.name}</strong> will be sent to{" "}
              <strong>{selectedContact.business_email}</strong> from{" "}
              <strong>{selectedAccount?.email_address ?? "your assigned account"}</strong>.
            </p>
            {sendMutation.isError && (
              <div className="template-inline-error" role="alert">
                Email was not sent: {errorMessage(sendMutation.error)}
              </div>
            )}
            <div className="template-dialog-actions">
              <button
                className="button button-secondary"
                onClick={() => setSendConfirmationOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="button button-primary"
                disabled={sendMutation.isPending}
                onClick={requestSend}
                type="button"
              >
                {sendMutation.isPending ? "Sending…" : "Send email"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function buildEmailPreviewDocument(bodyContent: string): string {
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\">",
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https: http: data:; style-src \'unsafe-inline\'; font-src data:">',
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "<style>body{margin:0;padding:24px;color:#23263a;font:14px/1.6 Arial,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>",
    `</head><body>${bodyContent}</body></html>`,
  ].join("");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected error occurred.";
}
