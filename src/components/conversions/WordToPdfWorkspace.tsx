import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { convertDocxToSemanticHtml } from '@/lib/convert';
import { stripFileExtension } from '@/lib/pdf';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { PrintableHtmlPreview } from '@/components/workspace/PrintableHtmlPreview';

export function WordToPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{ name: string; size: number } | null>(null);
  const [htmlBody, setHtmlBody] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setWarnings([]);
    setHtmlBody('');

    if (file.size === 0) {
      setError(`“${file.name}” is empty (0 bytes).`);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.docx')) {
      setError(
        `“${file.name}” is not a .docx file. Legacy binary .doc files are not supported in-browser—save as .docx first.`,
      );
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('Files over 50 MB exceed safe browser conversion limits.');
      return;
    }

    setIsLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const result = await convertDocxToSemanticHtml(buffer);
      if (!result.html.trim()) {
        setError('This DOCX document appears to contain no renderable content.');
        return;
      }
      setSourceFile({ name: file.name, size: file.size });
      setHtmlBody(result.html);
      setWarnings(result.warnings);
    } catch {
      setError(`Could not parse “${file.name}”. Verify it is a valid, unencrypted .docx file.`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setHtmlBody('');
    setWarnings([]);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {!sourceFile ? (
        <FileDropzone
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={isLoading}
          label={isLoading ? 'Reading DOCX document…' : 'Drop a Word (.docx) file here'}
          hint="Converts headings, paragraphs, bold/italic styles, lists, tables, and embedded images into a sanitized printable PDF preview."
          buttonLabel={isLoading ? 'Converting…' : 'Select DOCX file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>
                {sourceFile.name}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                DOCX · {formatBytes(sourceFile.size)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Change DOCX
            </button>
          </div>

          {warnings.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-900">
              <strong className="font-semibold">Conversion notes:</strong>{' '}
              {warnings.slice(0, 3).join(' · ')}
            </div>
          )}

          <PrintableHtmlPreview
            htmlBody={htmlBody}
            title={stripFileExtension(sourceFile.name)}
            limitationNote="Parsed locally with mammoth into semantic HTML and printed via your browser’s vector PDF engine (select “Save as PDF”). Headings, paragraphs, tables, lists, and embedded images are preserved; complex Word headers/footers, SmartArt, and custom page fonts may differ."
          />
        </div>
      )}
    </div>
  );
}
