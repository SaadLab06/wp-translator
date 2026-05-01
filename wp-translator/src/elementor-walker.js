'use strict';

const path = require('path');
const fs = require('fs');
const WIDGET_MAP = require('./widget-map');

/**
 * Resolve a dotted path with glob support (a.b.*.c) against an object.
 * Returns an array of { value, setter } pairs.
 */
function resolvePath(obj, fieldPath) {
  const segments = fieldPath.split('.');
  const results = [];

  function walk(current, segIdx, setterChain) {
    if (segIdx === segments.length) {
      if (typeof current === 'string' && current.trim() !== '') {
        results.push({ value: current, setter: setterChain });
      }
      return;
    }
    if (current === null || current === undefined || typeof current !== 'object') return;

    const seg = segments[segIdx];
    if (seg === '*') {
      if (!Array.isArray(current)) return;
      current.forEach((item, idx) => {
        const capturedIdx = idx;
        const capturedArr = current;
        walk(item, segIdx + 1, (newVal) => {
          // Build a setter that, given remaining segments, sets the leaf
          const subSetter = setterChain ? (v) => { setterChain(v); } : null;
          // We need to set on the array item — capture remaining path
          const remaining = segments.slice(segIdx + 1);
          setLeaf(capturedArr[capturedIdx], remaining, newVal);
        });
      });
    } else {
      if (!(seg in current)) return;
      const capturedParent = current;
      const capturedSeg = seg;
      walk(current[seg], segIdx + 1, (newVal) => {
        capturedParent[capturedSeg] = newVal;
      });
    }
  }

  walk(obj, 0, null);
  return results;
}

/**
 * Set a leaf value on obj following segments path.
 */
function setLeaf(obj, segments, value) {
  if (!segments.length || obj === null || obj === undefined || typeof obj !== 'object') return;
  if (segments.length === 1) {
    obj[segments[0]] = value;
    return;
  }
  const [head, ...rest] = segments;
  if (head === '*') {
    if (!Array.isArray(obj)) return;
    // Should not happen at this level — handled in walk
    return;
  }
  if (head in obj) {
    setLeaf(obj[head], rest, value);
  }
}

/**
 * Resolve field paths against settings, returning { value, key } pairs.
 * key = widgetId + '::' + fieldPath[.idx...]
 */
function extractFromSettings(settings, widgetId, fields) {
  const strings = [];
  for (const fieldPath of fields) {
    const segments = fieldPath.split('.');
    collectStrings(settings, segments, 0, widgetId, fieldPath, [], strings);
  }
  return strings;
}

function collectStrings(obj, segments, segIdx, widgetId, baseField, indexStack, out) {
  if (obj === null || obj === undefined) return;
  if (segIdx === segments.length) {
    if (typeof obj === 'string' && obj.trim() !== '') {
      // Build a unique fieldPath that encodes array indices
      let fp = baseField;
      if (indexStack.length) {
        // replace each * with the corresponding index
        let starPos = 0;
        fp = baseField.split('.').map(s => {
          if (s === '*') return String(indexStack[starPos++]);
          return s;
        }).join('.');
      }
      out.push({ widgetId, fieldPath: fp, text: obj });
    }
    return;
  }
  const seg = segments[segIdx];
  if (seg === '*') {
    if (!Array.isArray(obj)) return;
    obj.forEach((item, idx) => {
      collectStrings(item, segments, segIdx + 1, widgetId, baseField, [...indexStack, idx], out);
    });
  } else {
    if (typeof obj !== 'object' || !(seg in obj)) return;
    collectStrings(obj[seg], segments, segIdx + 1, widgetId, baseField, indexStack, out);
  }
}

/**
 * Walk all Elementor nodes recursively.
 */
function walkNodes(nodes, extractedStrings, unknownList, unknownWidgets) {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const elType = node.elType;
    const widgetType = node.widgetType;

    if (elType === 'widget' && widgetType) {
      const mapping = WIDGET_MAP[widgetType];
      if (mapping) {
        const settings = node.settings || {};
        const found = extractFromSettings(settings, node.id, mapping.fields);
        for (const s of found) extractedStrings.push(s);
      } else if (!WIDGET_MAP.NO_TRANSLATE.has(widgetType)) {
        unknownList.push({ widgetType, widgetId: node.id });
        if (unknownWidgets === 'dump') {
          // Dump handled in extract() after collecting all unknowns
        }
      }
    }

    if (Array.isArray(node.elements) && node.elements.length) {
      walkNodes(node.elements, extractedStrings, unknownList, unknownWidgets);
    }
  }
}

/**
 * extract(elementorData, opts) -> { strings, unknown }
 * opts.unknownWidgets: 'warn' | 'skip' | 'dump'
 * opts.logger: Logger instance (optional)
 * opts.siteName: string (for dump paths)
 */
function extract(elementorData, opts) {
  const { unknownWidgets = 'warn', logger, siteName } = opts || {};
  const strings = [];
  const unknownRaw = [];

  if (!Array.isArray(elementorData)) {
    if (logger) logger.warn('elementor-walker', { msg: 'elementorData is not an array', type: typeof elementorData });
    return { strings, unknown: [] };
  }

  walkNodes(elementorData, strings, unknownRaw, unknownWidgets);

  // Deduplicate unknown widget types for reporting
  const unknownByType = {};
  for (const u of unknownRaw) {
    if (!unknownByType[u.widgetType]) unknownByType[u.widgetType] = { widgetType: u.widgetType, count: 0, ids: [] };
    unknownByType[u.widgetType].count++;
    unknownByType[u.widgetType].ids.push(u.widgetId);
  }

  const unknown = Object.values(unknownByType);

  if (unknownWidgets === 'warn' && logger && unknown.length) {
    for (const u of unknown) {
      logger.warn('unknown-widget', { widgetType: u.widgetType, count: u.count });
    }
  }

  if (unknownWidgets === 'dump' && siteName && unknown.length) {
    const dumpBase = path.resolve(__dirname, '..', 'logs', 'unknown-widgets', siteName);
    try {
      fs.mkdirSync(dumpBase, { recursive: true });
    } catch (_) {}
    // Re-walk to get settings for dump
    for (const node of flattenNodes(elementorData)) {
      if (node.elType === 'widget' && node.widgetType && !WIDGET_MAP[node.widgetType] && !WIDGET_MAP.NO_TRANSLATE.has(node.widgetType)) {
        const dumpPath = path.join(dumpBase, `${node.widgetType}-${node.id}.json`);
        try {
          fs.writeFileSync(dumpPath, JSON.stringify(node.settings || {}, null, 2));
        } catch (_) {}
      }
    }
  }

  return { strings, unknown };
}

function flattenNodes(nodes) {
  const result = [];
  if (!Array.isArray(nodes)) return result;
  for (const node of nodes) {
    result.push(node);
    if (Array.isArray(node.elements)) result.push(...flattenNodes(node.elements));
  }
  return result;
}

/**
 * apply(elementorData, translations) -> new deep-cloned tree with translations applied.
 * translations: Map keyed by widgetId + '::' + fieldPath
 */
function apply(elementorData, translations) {
  const cloned = JSON.parse(JSON.stringify(elementorData));
  applyNodes(cloned, translations);
  return cloned;
}

function applyNodes(nodes, translations) {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;

    if (node.elType === 'widget' && node.widgetType) {
      const mapping = WIDGET_MAP[node.widgetType];
      if (mapping && node.settings) {
        for (const fieldPath of mapping.fields) {
          applyField(node.settings, fieldPath.split('.'), 0, node.id, fieldPath, [], translations);
        }
      }
    }

    if (Array.isArray(node.elements)) {
      applyNodes(node.elements, translations);
    }
  }
}

function applyField(obj, segments, segIdx, widgetId, baseField, indexStack, translations) {
  if (obj === null || obj === undefined || typeof obj !== 'object') return;
  if (segIdx === segments.length) return;

  const seg = segments[segIdx];
  if (seg === '*') {
    if (!Array.isArray(obj)) return;
    obj.forEach((item, idx) => {
      applyField(item, segments, segIdx + 1, widgetId, baseField, [...indexStack, idx], translations);
    });
  } else {
    if (segIdx === segments.length - 1) {
      // Leaf
      let fp = baseField;
      if (indexStack.length) {
        let starPos = 0;
        fp = baseField.split('.').map(s => s === '*' ? String(indexStack[starPos++]) : s).join('.');
      }
      const key = widgetId + '::' + fp;
      if (translations.has(key)) {
        obj[seg] = translations.get(key);
      }
    } else {
      if (!(seg in obj)) return;
      applyField(obj[seg], segments, segIdx + 1, widgetId, baseField, indexStack, translations);
    }
  }
}

module.exports = { extract, apply, resolvePath };
