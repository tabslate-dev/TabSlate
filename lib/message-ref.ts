/** The translation function `useTranslation()` returns. */
export type Translate = (key: string, substitutions?: string | string[]) => string;

/** A message key with its substitutions, produced where there is no translation function at hand. */
export interface MessageRef {
  key: string;
  args: string[];
}

/** Translates a message reference. A message without substitutions is requested without an empty list. */
export function translateMessage(t: Translate, message: MessageRef): string {
  return message.args.length > 0 ? t(message.key, message.args) : t(message.key);
}
