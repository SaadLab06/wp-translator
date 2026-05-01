'use strict';

const CF7_TAG_RE = /\[([^\]]+)\]/g;
const PLACEHOLDER_ATTR_RE = /placeholder\s*"([^"]*)"/;

// Keys in mail/mail_2 that must NOT be translated (emails, headers)
const MAIL_SKIP_KEYS = new Set(['recipient', 'sender', 'additional_headers', 'attachments']);

/**
 * Translate placeholder text inside a single CF7 tag string (the content between [ ]).
 * Returns the full tag with placeholder value replaced.
 */
async function translateTagPlaceholder(tagContent, translator) {
  const match = tagContent.match(PLACEHOLDER_ATTR_RE);
  if (!match) return `[${tagContent}]`;
  const original = match[1];
  if (!original.trim()) return `[${tagContent}]`;
  const translated = await translator.translateOne(original);
  return `[${tagContent.replace(PLACEHOLDER_ATTR_RE, `placeholder "${translated}"`)}]`;
}

/**
 * Translate the CF7 form template string.
 * Strategy:
 *   1. Split on CF7 tags. Even indices = text/HTML nodes; odd indices = tag contents.
 *   2. Translate non-empty text nodes in a single batch.
 *   3. Translate placeholder attributes in each tag individually.
 *   4. Reassemble.
 */
async function translateFormTemplate(form, translator) {
  if (!form) return form;

  const parts = form.split(CF7_TAG_RE);
  // parts alternates: [text, tag_content, text, tag_content, ...]
  // Because split with capture group includes the captured group in the result.
  // Actually split with a capturing regex: text[0], tag_content[1], text[2], ...

  // Collect text node indices and values for batch translation
  const textIndices = [];
  const textValues = [];
  for (let i = 0; i < parts.length; i += 2) {
    const chunk = parts[i];
    if (chunk && chunk.trim()) {
      textIndices.push(i);
      textValues.push(chunk);
    }
  }

  // Batch translate all text nodes
  let translatedTexts = [];
  if (textValues.length > 0) {
    translatedTexts = await translator.translateBatch(textValues);
  }

  // Apply translated text nodes back
  for (let k = 0; k < textIndices.length; k++) {
    parts[textIndices[k]] = translatedTexts[k];
  }

  // Translate placeholder in each tag (odd indices)
  for (let i = 1; i < parts.length; i += 2) {
    const tagContent = parts[i];
    if (!tagContent) continue;
    if (PLACEHOLDER_ATTR_RE.test(tagContent)) {
      const translated = await translateTagPlaceholder(tagContent, translator);
      // translateTagPlaceholder returns the full [tag] — extract inner content
      // Actually we reassemble below, so just store translated inner
      const inner = translated.slice(1, -1); // strip [ and ]
      parts[i] = inner;
    }
    // else leave tag content unchanged
  }

  // Reassemble: even=text, odd=tag (wrap in [])
  let result = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) {
      result += parts[i] || '';
    } else {
      result += `[${parts[i] || ''}]`;
    }
  }
  return result;
}

/**
 * Translate a CF7 mail object (subject and body only).
 */
async function translateMailObject(mail, translator) {
  if (!mail || typeof mail !== 'object') return mail;
  const result = Object.assign({}, mail);
  if (mail.subject) {
    result.subject = await translator.translateOne(mail.subject);
  }
  if (mail.body) {
    result.body = await translator.translateOne(mail.body);
  }
  return result;
}

/**
 * Translate all values in the CF7 messages object.
 */
async function translateMessages(messages, translator) {
  if (!messages || typeof messages !== 'object') return messages;
  const keys = Object.keys(messages);
  const values = keys.map(k => messages[k] || '');

  // Batch translate all non-empty values
  const nonEmpty = values.map((v, i) => ({ i, v })).filter(({ v }) => v.trim());
  const texts = nonEmpty.map(({ v }) => v);
  let translated = [];
  if (texts.length > 0) {
    translated = await translator.translateBatch(texts);
  }

  const result = Object.assign({}, messages);
  nonEmpty.forEach(({ i }, k) => {
    result[keys[i]] = translated[k];
  });
  return result;
}

/**
 * Translate a full CF7 form payload.
 * formPayload: { id, title, form, mail, mail_2, messages }
 * Returns same shape with translated values.
 */
async function translateForm(formPayload, translator) {
  if (!formPayload) return formPayload;

  const result = Object.assign({}, formPayload);

  if (formPayload.title) {
    result.title = await translator.translateOne(formPayload.title);
  }

  if (formPayload.form) {
    result.form = await translateFormTemplate(formPayload.form, translator);
  }

  if (formPayload.mail) {
    result.mail = await translateMailObject(formPayload.mail, translator);
  }

  if (formPayload.mail_2) {
    result.mail_2 = await translateMailObject(formPayload.mail_2, translator);
  }

  if (formPayload.messages) {
    result.messages = await translateMessages(formPayload.messages, translator);
  }

  return result;
}

module.exports = { translateForm, translateFormTemplate, translateMessages };
