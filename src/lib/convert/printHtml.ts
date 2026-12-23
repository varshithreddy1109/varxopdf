/**
 * Safely prints sanitized HTML from a preview iframe, falling back to a new
 * browser tab without falsely reporting a popup block due to `noopener`
 * causing `window.open()` to return `null`.
 */
export interface PrintResult {
  mode: 'iframe' | 'tab' | 'blocked';
  message: string;
}

export function printSanitizedHtml(
  iframe: HTMLIFrameElement | null,
  fullHtmlDocument: string,
): PrintResult {
  if (iframe?.contentWindow) {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      return {
        mode: 'iframe',
        message: 'Print dialog opened. Choose “Save as PDF” as the destination to save a crisp vector PDF.',
      };
    } catch {
      // Fall through to opening a dedicated tab below
    }
  }

  const blobUrl = URL.createObjectURL(
    new Blob([fullHtmlDocument], { type: 'text/html;charset=utf-8' }),
  );
  // Intentionally omit `noopener` from features so we can inspect the returned
  // handle reliably, then immediately sever `opener` to prevent reverse-tabnabbing.
  const printWindow = window.open(blobUrl, '_blank');

  if (!printWindow) {
    URL.revokeObjectURL(blobUrl);
    return {
      mode: 'blocked',
      message:
        'Popup blocked by your browser. Allow popups for this site or click inside the preview and press Ctrl/Cmd + P.',
    };
  }

  try {
    printWindow.opener = null;
  } catch {
    // Some browsers disallow assigning opener on cross-context handles
  }

  let revoked = false;
  const revokeLater = () => {
    if (revoked) return;
    revoked = true;
    URL.revokeObjectURL(blobUrl);
  };

  // Allow generous time for loading, rendering, and print-dialog interaction
  const fallbackTimer = window.setTimeout(revokeLater, 60000);

  try {
    printWindow.addEventListener(
      'afterprint',
      () => {
        window.clearTimeout(fallbackTimer);
        window.setTimeout(revokeLater, 1500);
      },
      { once: true },
    );
    printWindow.addEventListener(
      'load',
      () => {
        try {
          printWindow.focus();
          printWindow.print();
        } catch {
          // User can trigger print manually inside the opened tab
        }
      },
      { once: true },
    );
  } catch {
    // Tab still holds the blob document until the fallback timer runs
  }

  return {
    mode: 'tab',
    message: 'Print preview opened in a new tab. Choose “Save as PDF” as your printer destination.',
  };
}
