import React, { useCallback } from 'react';
import { UploadCloud } from 'lucide-react';

interface DropZoneProps {
  onFilesDropped: (files: File[]) => void;
}

export const DropZone: React.FC<DropZoneProps> = ({ onFilesDropped }) => {
  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const files = Array.from(e.dataTransfer.files).filter((f: File) => 
        f.name.toLowerCase().endsWith('.dds')
      );
      if (files.length > 0) onFilesDropped(files);
    },
    [onFilesDropped]
  );

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files).filter((f: File) => 
        f.name.toLowerCase().endsWith('.dds')
      );
      if (files.length > 0) onFilesDropped(files);
    }
  };

  return (
    <div
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      className="group relative flex flex-col items-center justify-center w-full h-64 border-2 border-slate-700 border-dashed rounded-xl bg-slate-900/50 hover:bg-slate-800/50 hover:border-indigo-500 transition-all cursor-pointer overflow-hidden"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/5 to-purple-500/5 opacity-0 group-hover:opacity-100 transition-opacity" />
      
      <div className="flex flex-col items-center justify-center pt-5 pb-6 z-10">
        <UploadCloud className="w-12 h-12 mb-4 text-slate-400 group-hover:text-indigo-400 transition-colors" />
        <p className="mb-2 text-lg font-medium text-slate-300">
          <span className="font-semibold text-indigo-400">Click to upload</span> or drag and drop
        </p>
        <p className="text-sm text-slate-500">DDS files only (DXT1, DXT3, DXT5, Uncompressed)</p>
      </div>
      <input 
        id="dropzone-file" 
        type="file" 
        multiple 
        accept=".dds" 
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" 
        onChange={handleChange}
      />
    </div>
  );
};