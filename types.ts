export interface DdsHeader {
  height: number;
  width: number;
  mipMapCount: number;
  pixelFormatFlags: number;
  fourCC: string;
  bitCount: number;
  rMask: number;
  gMask: number;
  bMask: number;
  aMask: number;
}

export enum ConversionStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR',
}

export interface FileItem {
  id: string;
  file: File;
  status: ConversionStatus;
  bmpBlob: Blob | null;
  bmpUrl: string | null;
  width: number;
  height: number;
  format: string;
  errorMessage?: string;
  analysis?: string;
  isAnalyzing?: boolean;
}

// --- File System Access API Types ---

export interface FileSystemWritableFileStream extends WritableStream {
  write(data: any): Promise<void>;
  close(): Promise<void>;
}

export interface FileSystemFileHandle {
  kind: 'file';
  name: string;
  createWritable(): Promise<FileSystemWritableFileStream>;
}

export interface FileSystemDirectoryHandle {
  kind: 'directory';
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle>;
}
