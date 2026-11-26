'use client';

import { useState } from 'react';
import { ImagePlus } from 'lucide-react';

export default function ImageUploadButton({
  label,
  hasImage,
  accept = 'image/png,image/jpeg,image/webp',
  disabled = false,
  selectedFileName,
  onFile,
}: {
  label: string;
  hasImage: boolean;
  accept?: string;
  disabled?: boolean;
  selectedFileName?: string;
  onFile: (file?: File) => void;
}) {
  const [localFileName, setLocalFileName] = useState('');
  const fileName = selectedFileName ?? localFileName;
  return <div className="flex min-w-0 flex-col gap-2">
    <label className={`inline-flex min-h-11 w-fit cursor-pointer items-center justify-center gap-2 rounded-lg border border-blue-700 bg-white px-4 py-2 text-sm font-bold text-blue-800 shadow-sm transition hover:bg-blue-50 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-700 ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
      <ImagePlus aria-hidden="true" className="h-4 w-4" />
      <span>{hasImage ? 'Replace Image' : 'Upload Image'}</span>
      <input
        aria-label={`${hasImage ? 'Replace' : 'Upload'} image for ${label}`}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          setLocalFileName(file?.name || '');
          onFile(file);
          event.currentTarget.value = '';
        }}
      />
    </label>
    {fileName && <span className="max-w-full break-all text-xs text-slate-600" aria-live="polite">Selected: {fileName}</span>}
  </div>;
}
