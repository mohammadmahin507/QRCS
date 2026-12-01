import type { QrCategory } from '../types/scan';

export interface ParsedQrPayload {
  category: QrCategory;
  summary: string;
  suggestedLabel: string;
}

/**
 * Checks whether a string is a safe HTTP/HTTPS URL for rendering clickable links.
 * Explicitly rejects javascript:, data:, vbscript:, and file: URIs.
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Classifies raw QR code string content into a structured category and human-readable summary.
 */
export function classifyQrPayload(raw: string): ParsedQrPayload {
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      category: 'Text',
      summary: 'Empty payload',
      suggestedLabel: 'Empty Scan',
    };
  }

  // HTTP / HTTPS URLs
  if (isSafeHttpUrl(trimmed)) {
    try {
      const url = new URL(trimmed);
      const pathPart = url.pathname && url.pathname !== '/' ? url.pathname : '';
      const shortPath = pathPart.length > 28 ? `${pathPart.slice(0, 25)}...` : pathPart;
      return {
        category: 'URL',
        summary: `${url.hostname}${shortPath}`,
        suggestedLabel: url.hostname.replace(/^www\./, ''),
      };
    } catch {
      return {
        category: 'URL',
        summary: trimmed,
        suggestedLabel: 'Web Link',
      };
    }
  }

  // Wi-Fi QR format: WIFI:T:WPA;S:MyNetwork;P:secret;;
  if (/^WIFI:/i.test(trimmed)) {
    const ssidMatch = trimmed.match(/(?:^|;)S:([^;]*)/i);
    const authMatch = trimmed.match(/(?:^|;)T:([^;]*)/i);
    const ssid = ssidMatch?.[1]?.trim() || 'Hidden Network';
    const auth = authMatch?.[1]?.trim() || 'Open';
    return {
      category: 'Wi-Fi',
      summary: `Network "${ssid}" (${auth})`,
      suggestedLabel: `Wi-Fi: ${ssid}`,
    };
  }

  // vCard / MECARD contact
  if (/^BEGIN:VCARD/i.test(trimmed) || /^MECARD:/i.test(trimmed)) {
    const fnMatch =
      trimmed.match(/\bFN:([^\r\n]+)/i) ||
      trimmed.match(/\bN:([^;\r\n]+)/i) ||
      trimmed.match(/MECARD:[^;]*N:([^;]+)/i);
    const name = fnMatch?.[1]?.trim() || 'Contact Card';
    return {
      category: 'Contact',
      summary: name,
      suggestedLabel: name,
    };
  }

  // Email
  if (/^mailto:/i.test(trimmed) || /^MATMSG:/i.test(trimmed)) {
    const email = trimmed.replace(/^mailto:/i, '').split('?')[0].trim();
    return {
      category: 'Email',
      summary: email || trimmed,
      suggestedLabel: email || 'Email Contact',
    };
  }

  // Phone
  if (/^tel:/i.test(trimmed)) {
    const phone = trimmed.replace(/^tel:/i, '').trim();
    return {
      category: 'Phone',
      summary: phone || trimmed,
      suggestedLabel: phone || 'Phone Number',
    };
  }

  // JSON or structured inventory/SKU codes (e.g., SKU-1042, {"sku":...}, ASSET:...)
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const identifier =
        parsed.sku ?? parsed.id ?? parsed.assetId ?? parsed.code ?? parsed.name;
      if (typeof identifier === 'string' || typeof identifier === 'number') {
        return {
          category: 'Inventory',
          summary: `JSON record (${String(identifier)})`,
          suggestedLabel: String(identifier),
        };
      }
      return {
        category: 'Inventory',
        summary: 'Structured JSON payload',
        suggestedLabel: 'JSON Asset',
      };
    } catch {
      // Fall through to text/inventory check
    }
  }

  if (/^(SKU|ASSET|INV|LOT|BIN|SERIAL)[-_:#\s]/i.test(trimmed)) {
    return {
      category: 'Inventory',
      summary: trimmed.length > 48 ? `${trimmed.slice(0, 45)}...` : trimmed,
      suggestedLabel: trimmed.split(/[\s|]/)[0].slice(0, 32),
    };
  }

  // Fallback plain text
  return {
    category: 'Text',
    summary: trimmed.length > 56 ? `${trimmed.slice(0, 53)}...` : trimmed,
    suggestedLabel: trimmed.length > 26 ? `${trimmed.slice(0, 23)}...` : trimmed,
  };
}

/**
 * Extracts a Google Spreadsheet ID from either a full Google Sheets URL or a raw ID string.
 */
export function parseSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  // Raw spreadsheet IDs are alphanumeric with hyphens/underscores (typically 20-60 chars)
  if (/^[a-zA-Z0-9-_]{15,80}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}
