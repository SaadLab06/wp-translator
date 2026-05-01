'use strict';

const slugify = require('slugify');

/**
 * Convert text to a Polish-friendly URL slug.
 * Uses slugify's pl locale for transliteration (ł→l, ą→a, etc.).
 * Hard cap 200 chars.
 */
function slugifyPL(text) {
  if (!text) return '';

  let slug = slugify(text, {
    lower: true,
    strict: true,
    locale: 'pl',
  });

  // Collapse multiple consecutive hyphens
  slug = slug.replace(/-{2,}/g, '-');

  // Trim leading/trailing hyphens
  slug = slug.replace(/^-+|-+$/g, '');

  // Hard cap
  if (slug.length > 200) {
    slug = slug.slice(0, 200).replace(/-+$/, '');
  }

  return slug;
}

/**
 * Ensure slug is unique against existingSlugs Set.
 * Appends -2, -3, etc. until unique. Does NOT mutate the Set.
 * Returns original slug unchanged if not in Set.
 */
function disambiguate(slug, existingSlugs) {
  if (!existingSlugs.has(slug)) return slug;
  let counter = 2;
  let candidate = `${slug}-${counter}`;
  while (existingSlugs.has(candidate)) {
    counter++;
    candidate = `${slug}-${counter}`;
  }
  return candidate;
}

module.exports = { slugifyPL, disambiguate };
