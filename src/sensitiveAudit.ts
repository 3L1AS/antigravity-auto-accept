export interface SensitiveMatch {
  path: string;
  pattern: string;
}

export function normalizePath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

export function globToRegExp(pattern: string): RegExp {
  const normalized = normalizePath(pattern.trim());
  let regex = '^';

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;

    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          // "**/foo" matches both "foo" at root and "a/b/foo" in nested dirs.
          regex += '(?:.*/)?';
          i += 2;
        } else {
          regex += '.*';
          i += 1;
        }
      } else {
        regex += '[^/]*';
      }
      continue;
    }

    if (ch === '?') {
      regex += '[^/]';
      continue;
    }

    // Escape regex special characters.
    if (/[.+^${}()|[\]\\]/.test(ch)) {
      regex += '\\' + ch;
    } else {
      regex += ch;
    }
  }

  regex += '$';
  return new RegExp(regex, 'i');
}

export function findSensitiveMatches(
  relativePaths: readonly string[],
  patterns: readonly string[]
): SensitiveMatch[] {
  const compiled = patterns
    .map((raw) => raw.trim())
    .filter((raw) => raw.length > 0)
    .map((pattern) => ({ pattern, regex: globToRegExp(pattern) }));

  if (compiled.length === 0) {
    return [];
  }

  const matches: SensitiveMatch[] = [];
  for (const rawPath of relativePaths) {
    const normalized = normalizePath(rawPath);
    if (!normalized) {
      continue;
    }
    for (const entry of compiled) {
      if (entry.regex.test(normalized)) {
        matches.push({ path: normalized, pattern: entry.pattern });
        break;
      }
    }
  }

  return matches;
}
