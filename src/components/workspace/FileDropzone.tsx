import { useRef, useState } from 'react';
import { FileUp, Lock, Plus } from 'lucide-react';

interface FileDropzoneProps {
  accept: string;
  multiple?: boolean;
  label: string;
  hint: string;
  buttonLabel?: string;
  compact?: boolean;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
}

export function FileDropzone({
  accept,
  multiple = false,
  label,
  hint,
  buttonLabel = multiple ? 'Select files' : 'Select file',
  compact = false,
  disabled = false,
  onFiles,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const emitFiles = (list: FileList | null) => {
    if (!list || list.length === 0 || disabled) return;
    const files = Array.from(list);
    onFiles(multiple ? files : [files[0]]);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  if (compact) {
    return (
      <>
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-navy-950 transition-colors hover:border-navy-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{buttonLabel}</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="sr-only"
          onChange={(event) => emitFiles(event.target.files)}
        />
      </>
    );
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        emitFiles(event.dataTransfer.files);
      }}
      className={`flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-5 py-10 text-center transition-colors ${
        disabled
          ? 'cursor-not-allowed border-slate-200 bg-slate-100 opacity-70'
          : isDragging
            ? 'border-accent-600 bg-accent-50'
            : 'border-slate-300 bg-white hover:border-navy-800 hover:bg-slate-50/70'
      }`}
    >
      <span
        className={`mb-3.5 inline-flex h-12 w-12 items-center justify-center rounded-md border transition-colors ${
          isDragging
            ? 'border-accent-200 bg-white text-accent-700'
            : 'border-slate-200 bg-slate-50 text-navy-900'
        }`}
      >
        <FileUp className="h-5.5 w-5.5" strokeWidth={1.75} aria-hidden="true" />
      </span>

      <p className="text-base font-semibold text-navy-950">
        {isDragging ? 'Release to load locally' : label}
      </p>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600">{hint}</p>

      <span className="mt-4 inline-flex h-9.5 items-center justify-center rounded-md bg-navy-950 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-800">
        {buttonLabel}
      </span>

      <span className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-slate-500">
        <Lock className="h-3.5 w-3.5 text-navy-800" aria-hidden="true" />
        Processed locally in your browser · 0 bytes uploaded
      </span>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        onChange={(event) => emitFiles(event.target.files)}
      />
    </div>
  );
}
