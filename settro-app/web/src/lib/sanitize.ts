import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";

const SANITIZER_WINDOW =
  typeof window === "undefined" ? new JSDOM("").window : window;
const DOMPurify = createDOMPurify(SANITIZER_WINDOW);

const ALLOWED_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "a",
  "ul",
  "ol",
  "li",
  "br",
  "strong",
  "em",
  "img",
  "div",
  "span",
  "section",
  "header",
  "footer",
  "nav",
  "table",
  "tr",
  "td",
  "th",
  "thead",
  "tbody",
];

const ALLOWED_ATTR = [
  "href",
  "src",
  "alt",
  "class",
  "id",
  "style",
  "target",
  "rel",
];

const GENERATED_WEBSITE_ALLOWED_TAGS = [
  ...ALLOWED_TAGS,
  "html",
  "head",
  "body",
  "style",
  "link",
  "meta",
  "title",
  "form",
  "label",
  "input",
  "textarea",
  "select",
  "option",
  "button",
  "iframe",
];

function stripDocumentEnvelope(html: string): string {
  return String(html || "")
    .replace(/<!DOCTYPE[^>]*>/gi, "")
    .replace(/<\/?(?:html|head|body)[^>]*>/gi, "")
    .trim();
}

export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ALLOWED_TAGS,
    ALLOWED_ATTR: ALLOWED_ATTR,
  });
}

export function sanitizeGeneratedWebsiteHtml(html: string): string {
  const sanitized = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: GENERATED_WEBSITE_ALLOWED_TAGS,
    ALLOWED_ATTR: [
      ...ALLOWED_ATTR,
      "content",
      "name",
      "charset",
      "http-equiv",
      "media",
      "type",
      "action",
      "method",
      "for",
      "placeholder",
      "value",
      "required",
      "checked",
      "disabled",
      "autocomplete",
      "pattern",
      "min",
      "max",
      "minlength",
      "maxlength",
      "rows",
      "cols",
      "accept",
      "step",
      "loading",
      "allowfullscreen",
      "referrerpolicy",
      "frameborder",
    ],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["script"],
    FORBID_ATTR: [/^on/i] as unknown as string[],
    WHOLE_DOCUMENT: true,
    FORCE_BODY: true,
    ALLOWED_URI_REGEXP:
      /^(?:(?:https?|mailto|tel):|\/|#|\.{0,2}\/|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });
  return stripDocumentEnvelope(sanitized);
}
