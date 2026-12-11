export const htmlTags = [
  "div",
  "span",
  "p",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "nav",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "label",
  "button",
  "input",
  "select",
  "option",
  "textarea",
  "img",
  "figure",
  "figcaption",
  "hr",
  "br",
  "strong",
  "em",
  "small",
  "code",
  "pre",
  "blockquote",
  "details",
  "summary",
] as const;

export type HtmlTag = (typeof htmlTags)[number];

/** HTML elements that cannot contain child elements because they are void. */
export const voidHtmlTags = new Set<string>([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

/** Non-void HTML elements whose content model is text only. */
export const textOnlyHtmlTags = new Set<string>(["textarea", "option"]);

/** HTML elements that cannot contain element children. */
export const htmlTagsWithoutChildren = new Set<string>([
  ...voidHtmlTags,
  ...textOnlyHtmlTags,
]);
