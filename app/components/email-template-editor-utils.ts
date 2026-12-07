import type {
  EmailTemplateInput,
  EmailTemplateVariableMetadata,
} from "@/lib/api";

export type EmailBuilderBlockType =
  | "heading"
  | "paragraph"
  | "button"
  | "image"
  | "divider";

export interface EmailBuilderBlock {
  id: string;
  type: EmailBuilderBlockType;
  text: string;
  url?: string;
  altText?: string;
}

export type SampleContactId = "priya" | "jordan" | "alex";

const sampleContacts: Record<
  SampleContactId,
  { firstName: string; lastName: string }
> = {
  priya: { firstName: "Priya", lastName: "Shah" },
  jordan: { firstName: "Jordan", lastName: "Lee" },
  alex: { firstName: "Alex", lastName: "Morgan" },
};

const sampleFieldValues: Record<string, string> = {
  "contact.id": "C-1048",
  "contact.role": "Marketing Director",
  "contact.phone": "555-0123",
  "contact.business_phone": "555-0123",
  "contact.is_publicly_listed": "Yes",
  "website.id": "W-204",
  "website.name": "Northstar Analytics",
  "website.normalized_name": "Northstar Analytics",
  "website.domain": "northstar.example",
  "website.website": "https://northstar.example",
  "website.industry": "Technology",
  "website.city": "San Francisco",
  "website.state": "California",
  "website.phone": "555-0100",
  "website.status": "Qualified",
  "website.lead_score": "82",
  "website.software_need": "Email marketing",
  "website.crawled_text": "Helping teams grow with simpler workflows.",
  "website.created_at": "June 7, 2026",
  "sender.name": "Alex Morgan",
  "sender.email": "alex@example.com",
  "sender.role": "Account Manager",
  "sender.organization": "Example Studio",
};

const companyVariablePaths = new Set([
  "website.name",
  "website.normalized_name",
  "website.industry",
  "website.city",
  "website.state",
  "website.phone",
  "website.lead_score",
  "website.software_need",
]);

export function createEmailBuilderBlock(
  type: EmailBuilderBlockType,
  text = "",
): EmailBuilderBlock {
  return {
    id: globalThis.crypto.randomUUID(),
    type,
    text,
    ...(type === "button" || type === "image" ? { url: "" } : {}),
    ...(type === "image" ? { altText: "" } : {}),
  };
}

export function getEmailVariableGroup(path: string): string {
  if (path.startsWith("contact.")) return "Contact";
  if (path.startsWith("sender.")) return "Sender";
  if (companyVariablePaths.has(path)) return "Company";
  return "Website";
}

export function groupEmailVariables(
  variables: EmailTemplateVariableMetadata[],
  search: string,
) {
  const query = search.trim().toLowerCase();
  return ["Contact", "Company", "Website", "Sender"]
    .map((group) => ({
      group,
      items: variables.filter((variable) => {
        const matchesGroup = getEmailVariableGroup(variable.path) === group;
        const matchesSearch =
          !query ||
          `${variable.path} ${variable.label} ${variable.description}`
            .toLowerCase()
            .includes(query);
        return matchesGroup && matchesSearch;
      }),
    }))
    .filter(({ items }) => items.length > 0);
}

export function isEmailDraftValid(draft: EmailTemplateInput): boolean {
  return Boolean(
    draft.name.trim() && draft.subject.trim() && draft.body_content.trim(),
  );
}

export function normalizeEmailMergeToken(token: string): string {
  const expression = token
    .replace(/^\s*{{\s*/, "")
    .replace(/\s*}}\s*$/, "")
    .split("|", 1)[0]
    .trim();
  const path = expression.includes(".") ? expression : `contact.${expression}`;
  const rawPath = path.startsWith("contact.") ? path.slice("contact.".length) : path;
  return `{{${rawPath}}}`;
}

export function getEmailSampleValue(
  tokenOrPath: string,
  sampleContactId: SampleContactId = "priya",
): string {
  const expression = tokenOrPath
    .replace(/^\s*{{\s*/, "")
    .replace(/\s*}}\s*$/, "")
    .split("|", 1)[0]
    .trim();
  const path = expression.includes(".") ? expression : `contact.${expression}`;
  const contact = sampleContacts[sampleContactId];
  if (path === "contact.first_name") return contact.firstName;
  if (path === "contact.last_name") return contact.lastName;
  if (path === "contact.name") return `${contact.firstName} ${contact.lastName}`;
  if (path === "contact.email" || path === "contact.business_email") {
    return `${contact.firstName.toLowerCase()}@northstar.example`;
  }
  return sampleFieldValues[path] ?? "Sample value";
}

export function canSaveEmailTemplate(
  draft: EmailTemplateInput,
  isAdmin: boolean,
  hasInvalidBlocks: boolean,
  isPending: boolean,
): boolean {
  return (
    isAdmin &&
    isEmailDraftValid(draft) &&
    !hasInvalidBlocks &&
    !isPending
  );
}

export function addEmailBuilderBlock(
  blocks: EmailBuilderBlock[],
  block: EmailBuilderBlock,
): EmailBuilderBlock[] {
  return [...blocks, block];
}

export function removeEmailBuilderBlock(
  blocks: EmailBuilderBlock[],
  blockId: string,
): EmailBuilderBlock[] {
  return blocks.filter((block) => block.id !== blockId);
}

export function moveEmailBuilderBlock(
  blocks: EmailBuilderBlock[],
  blockId: string,
  direction: -1 | 1,
): EmailBuilderBlock[] {
  const index = blocks.findIndex((block) => block.id === blockId);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= blocks.length) return blocks;
  const nextBlocks = [...blocks];
  [nextBlocks[index], nextBlocks[nextIndex]] = [
    nextBlocks[nextIndex],
    nextBlocks[index],
  ];
  return nextBlocks;
}

export function reorderEmailBuilderBlock(
  blocks: EmailBuilderBlock[],
  blockId: string,
  targetId: string,
): EmailBuilderBlock[] {
  const from = blocks.findIndex((block) => block.id === blockId);
  const to = blocks.findIndex((block) => block.id === targetId);
  if (from < 0 || to < 0 || from === to) return blocks;
  const nextBlocks = [...blocks];
  const [moved] = nextBlocks.splice(from, 1);
  nextBlocks.splice(to, 0, moved);
  return nextBlocks;
}

export function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeEmailAttribute(value: string): string {
  return escapeEmailHtml(value)
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeLink(value: string): string | null {
  try {
    const url = new URL(value);
    return ["https:", "http:", "mailto:"].includes(url.protocol) ? value : null;
  } catch {
    return null;
  }
}

function serializeSafeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeEmailHtml(node.nodeValue ?? "");
  }
  if (!(node instanceof Element)) return "";
  if (node.hasAttribute("data-merge-field")) {
    return escapeEmailHtml(node.getAttribute("data-merge-field") ?? "");
  }

  const children = Array.from(node.childNodes).map(serializeSafeNode).join("");
  const tag = node.tagName.toLowerCase();
  if (tag === "br") return "<br>";
  if (["strong", "b", "em", "i", "u", "ul", "ol", "li"].includes(tag)) {
    return `<${tag}>${children}</${tag}>`;
  }
  if (tag === "a") {
    const href = safeLink(node.getAttribute("href") ?? "");
    return href
      ? `<a href="${escapeEmailAttribute(href)}">${children}</a>`
      : children;
  }
  if (tag === "div" || tag === "p") {
    return `${children}<br>`;
  }
  return children;
}

export function sanitizeEmailEditorHtml(value: string): string {
  const document = new DOMParser().parseFromString(value, "text/html");
  return Array.from(document.body.childNodes)
    .map(serializeSafeNode)
    .join("")
    .replace(/(?:<br>)+$/, "");
}

export function renderEmailBuilderBlocks(blocks: EmailBuilderBlock[]): string {
  const content = blocks
    .map((block) => {
      const text = sanitizeEmailEditorHtml(block.text);
      if (block.type === "heading") {
        return `<tr data-template-builder-block="heading"><td style="padding:0 0 16px;font-family:Arial,sans-serif;color:#23263a;font-size:26px;line-height:1.25;font-weight:700;">${text}</td></tr>`;
      }
      if (block.type === "button") {
        const url = escapeEmailAttribute(block.url ?? "");
        return `<tr data-template-builder-block="button"><td style="padding:8px 0 20px;"><a href="${url}" style="display:inline-block;background:#5b4bdb;border-radius:6px;padding:12px 20px;color:#ffffff;font-family:Arial,sans-serif;font-size:14px;font-weight:700;text-decoration:none;">${text}</a></td></tr>`;
      }
      if (block.type === "image") {
        const url = escapeEmailAttribute(block.url ?? "");
        const alt = escapeEmailAttribute(block.altText ?? "");
        return `<tr data-template-builder-block="image"><td style="padding:0 0 16px;"><img src="${url}" alt="${alt}" style="display:block;width:100%;height:auto;border:0;"></td></tr>`;
      }
      if (block.type === "divider") {
        return '<tr data-template-builder-block="divider"><td style="padding:8px 0 20px;"><hr style="border:0;border-top:1px solid #dfe1e7;margin:0;"></td></tr>';
      }
      return `<tr data-template-builder-block="paragraph"><td style="padding:0 0 16px;font-family:Arial,sans-serif;color:#45485b;font-size:16px;font-weight:400;line-height:1.65;">${text}</td></tr>`;
    })
    .join("");

  if (!content) return "";
  return `<table data-template-builder="v1" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;margin:0 auto;background:#ffffff;"><tbody><tr><td style="padding:32px 28px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tbody>${content}</tbody></table></td></tr></tbody></table>`;
}

export function parseEmailBuilderBlocks(
  bodyContent: string,
): EmailBuilderBlock[] | null {
  const document = new DOMParser().parseFromString(bodyContent, "text/html");
  const builderTable = document.querySelector(
    'table[data-template-builder="v1"]',
  );
  if (!builderTable) return null;

  const blocks: EmailBuilderBlock[] = [];
  for (const row of builderTable.querySelectorAll(
    "tr[data-template-builder-block]",
  )) {
    const type = row.getAttribute("data-template-builder-block");
    const cell = row.querySelector("td");
    if (
      !cell ||
      (type !== "heading" &&
        type !== "paragraph" &&
        type !== "button" &&
        type !== "image" &&
        type !== "divider")
    ) {
      return null;
    }

    if (type === "button") {
      const link = cell.querySelector("a");
      if (!link) return null;
      blocks.push({
        ...createEmailBuilderBlock("button"),
        text: sanitizeEmailEditorHtml(link.innerHTML),
        url: link.getAttribute("href") ?? "",
      });
      continue;
    }

    if (type === "image") {
      const image = cell.querySelector("img");
      if (!image) return null;
      blocks.push({
        ...createEmailBuilderBlock("image"),
        url: image.getAttribute("src") ?? "",
        altText: image.getAttribute("alt") ?? "",
      });
      continue;
    }

    if (type === "divider") {
      blocks.push(createEmailBuilderBlock("divider"));
      continue;
    }

    blocks.push({
      ...createEmailBuilderBlock(type),
      text: sanitizeEmailEditorHtml(cell.innerHTML),
    });
  }

  return blocks;
}

export function renderEmailTemplateWithSampleData(
  bodyContent: string,
  sampleContactId: SampleContactId = "priya",
): string {
  return bodyContent.replace(
    /{{\s*([^{}]+?)\s*}}/g,
    (_token, expression: string) => {
      return escapeEmailHtml(getEmailSampleValue(expression, sampleContactId));
    },
  );
}

export function buildEmailEditorHtml(
  value: string,
  variables: EmailTemplateVariableMetadata[],
  sampleContactId: SampleContactId = "priya",
  showSampleData = true,
): string {
  const document = new DOMParser().parseFromString(
    sanitizeEmailEditorHtml(value),
    "text/html",
  );
  const tokenPattern = /{{\s*([^{}]+?)\s*}}/g;

  function decorateTextNode(node: Text) {
    const text = node.nodeValue ?? "";
    if (!text.includes("{{")) return;
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    for (const match of text.matchAll(tokenPattern)) {
      const index = match.index ?? 0;
      fragment.append(document.createTextNode(text.slice(lastIndex, index)));
      const token = match[0];
      const expression = match[1].split("|", 1)[0].trim();
      const path = expression.includes(".") ? expression : `contact.${expression}`;
      const variable = variables.find((item) => item.path === path);
      const sampleValue = getEmailSampleValue(path, sampleContactId);
      const chip = document.createElement("span");
      chip.className = "template-merge-chip";
      chip.contentEditable = "false";
      chip.dataset.mergeField = normalizeEmailMergeToken(token);
      chip.dataset.mergeLabel = variable?.label ?? path;
      chip.dataset.sampleValue = sampleValue;
      chip.dataset.showSampleData = String(showSampleData);
      chip.textContent = showSampleData ? sampleValue : normalizeEmailMergeToken(token);
      fragment.append(chip, document.createTextNode(" "));
      lastIndex = index + token.length;
    }
    fragment.append(document.createTextNode(text.slice(lastIndex)));
    node.replaceWith(fragment);
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode as Text);
  }
  textNodes.forEach(decorateTextNode);
  return document.body.innerHTML;
}

export function readEmailEditorHtml(root: HTMLElement): string {
  return Array.from(root.childNodes).map(serializeSafeNode).join("");
}
