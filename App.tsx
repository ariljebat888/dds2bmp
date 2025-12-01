import React, { useState, useCallback, useRef } from 'react';
import { DropZone } from './components/DropZone';
import { decodeDDS } from './utils/dds';
import { encodeBMP } from './utils/bmp';
import { FileItem, ConversionStatus, FileSystemDirectoryHandle } from './types';
import { FileCode, Loader2, CheckCircle2, AlertCircle, Download, Sparkles, X, BrainCircuit, FolderOpen, Save, HardDrive, Archive } from 'lucide-react';
import { analyzeTexture } from './services/geminiService';
// @ts-ignore
import JSZip from 'jszip';

const App: React.FC = () => {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [outputDirHandle, setOutputDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleFilesDropped = (newFiles: File[]) => {
    const fileItems: FileItem[] = newFiles.map(f => ({
      id: Math.random().toString(36).substring(7),
      file: f,
      status: ConversionStatus.PENDING,
      bmpBlob: null,
      bmpUrl: null,
      width: 0,
      height: 0,
      format: ''
    }));
    setFiles(prev => [...prev, ...fileItems]);
    
    // Auto start processing
    fileItems.forEach(item => processFile(item));
  };

  const processFile = async (item: FileItem) => {
    // 1. Set status to PROCESSING
    setFiles(prev => prev.map(f => f.id === item.id ? { ...f, status: ConversionStatus.PROCESSING } : f));

    // 2. Yield to main thread to allow UI to render the "Processing" state/bar
    await new Promise(resolve => setTimeout(resolve, 100));

    try {
      const buffer = await item.file.arrayBuffer();
      
      // Decode DDS
      const { width, height, data, format } = decodeDDS(buffer);
      
      // Encode BMP
      const bmpBlob = encodeBMP(width, height, data);
      const bmpUrl = URL.createObjectURL(bmpBlob);

      setFiles(prev => prev.map(f => f.id === item.id ? { 
        ...f, 
        status: ConversionStatus.COMPLETED,
        bmpBlob,
        bmpUrl,
        width,
        height,
        format
      } : f));
    } catch (err: any) {
      console.error(err);
      setFiles(prev => prev.map(f => f.id === item.id ? { 
        ...f, 
        status: ConversionStatus.ERROR,
        errorMessage: err.message || "Failed to parse DDS" 
      } : f));
    }
  };

  const handleAnalyze = async (item: FileItem) => {
    if (!item.bmpBlob || item.isAnalyzing) return;

    setFiles(prev => prev.map(f => f.id === item.id ? { ...f, isAnalyzing: true } : f));
    setSelectedFileId(item.id);
    setIsSidebarOpen(true);

    try {
        // Need to convert blob to base64 for Gemini
        const reader = new FileReader();
        reader.readAsDataURL(item.bmpBlob);
        reader.onloadend = async () => {
            const base64data = reader.result as string;
            const base64Content = base64data.split(',')[1];
            const mimeType = 'image/bmp';
            
            try {
                const analysis = await analyzeTexture(base64Content, mimeType);
                setFiles(prev => prev.map(f => f.id === item.id ? { ...f, analysis, isAnalyzing: false } : f));
            } catch (error) {
                 setFiles(prev => prev.map(f => f.id === item.id ? { ...f, isAnalyzing: false, analysis: "Error analyzing texture. Please check your API key." } : f));
            }
        };
    } catch (e) {
        setFiles(prev => prev.map(f => f.id === item.id ? { ...f, isAnalyzing: false } : f));
    }
  };

  const selectDestination = async () => {
    try {
      // Check if API is supported
      if (!('showDirectoryPicker' in window)) {
        alert("Your browser does not support folder selection. Files will be saved to your default Downloads folder.");
        return;
      }
      // @ts-ignore - Window interface augmentation
      const handle = await window.showDirectoryPicker();
      setOutputDirHandle(handle);
    } catch (err) {
      console.log("Folder selection cancelled or failed", err);
    }
  };

  const saveAll = async () => {
    setIsSaving(true);
    const completedFiles = files.filter(f => f.status === ConversionStatus.COMPLETED && f.bmpBlob);

    if (completedFiles.length === 0) {
        setIsSaving(false);
        return;
    }

    // SCENARIO 1: No Folder Selected -> Zip Download
    if (!outputDirHandle) {
      try {
        const zip = new JSZip();
        
        completedFiles.forEach(f => {
          if (f.bmpBlob) {
            const name = f.file.name.replace(/\.dds$/i, '.bmp');
            zip.file(name, f.bmpBlob);
          }
        });

        const zipBlob = await zip.generateAsync({ type: "blob" });
        const zipUrl = URL.createObjectURL(zipBlob);
        
        const a = document.createElement('a');
        a.href = zipUrl;
        a.download = `converted_textures_${new Date().toISOString().slice(0,10)}.zip`;
        a.click();
        
        URL.revokeObjectURL(zipUrl);
      } catch (err) {
        console.error("Zip creation failed", err);
        alert("Failed to create zip archive.");
      }
      setIsSaving(false);
      return;
    }

    // SCENARIO 2: Folder Selected -> Write to disk via File System Access API
    try {
        let savedCount = 0;
        for (const f of completedFiles) {
            try {
                const newName = f.file.name.replace(/\.dds$/i, '.bmp');
                const fileHandle = await outputDirHandle.getFileHandle(newName, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(f.bmpBlob);
                await writable.close();
                savedCount++;
            } catch (err) {
                console.error(`Failed to write ${f.file.name}`, err);
            }
        }
    } catch (err) {
        console.error("Batch save failed", err);
        alert("An error occurred while saving files to the selected folder.");
    } finally {
        setIsSaving(false);
    }
  };

  const selectedFile = files.find(f => f.id === selectedFileId);

  // Helper to determine progress bar appearance
  const getProgressBar = (file: FileItem) => {
    let width = 'w-0';
    let color = 'bg-slate-700';
    let animate = false;

    if (file.status === ConversionStatus.PROCESSING) {
      width = 'w-1/2'; // Indeterminate state look
      color = 'bg-indigo-500';
      animate = true;
    } else if (file.status === ConversionStatus.COMPLETED) {
      width = 'w-full';
      if (file.isAnalyzing) {
        color = 'bg-purple-500';
        animate = true;
      } else if (file.analysis) {
        color = 'bg-purple-600'; // Analyzed
      } else {
        color = 'bg-emerald-500'; // Just converted
      }
    } else if (file.status === ConversionStatus.ERROR) {
      width = 'w-full';
      color = 'bg-red-500';
    }

    return { width, color, animate };
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden">
        {/* Background Gradients */}
        <div className="absolute top-0 left-0 w-full h-96 bg-indigo-900/20 blur-3xl pointer-events-none -z-10" />
        <div className="absolute bottom-0 right-0 w-96 h-96 bg-purple-900/10 blur-3xl pointer-events-none -z-10" />

      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-500 rounded-lg flex items-center justify-center">
                <FileCode className="text-white w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
              DDS2BMP <span className="text-indigo-400 font-mono text-sm px-1.5 py-0.5 bg-indigo-500/10 rounded ml-1">PRO</span>
            </h1>
          </div>
          <div className="flex items-center gap-4">
              <span className="text-xs font-medium text-emerald-400 px-3 py-1 bg-emerald-500/10 rounded-full border border-emerald-500/20">
                  Client-side Processing
              </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto w-full p-6 flex gap-6">
        
        <div className="flex-1 flex flex-col gap-6">
            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-sm">
                <h2 className="text-lg font-semibold mb-4 text-slate-200">Upload DDS Textures</h2>
                <DropZone onFilesDropped={handleFilesDropped} />
            </div>

            {files.length > 0 && (
                <div className="flex flex-col gap-4">
                    {/* Control Toolbar */}
                    <div className="flex flex-wrap items-center justify-between bg-slate-900 border border-slate-800 rounded-xl p-3 gap-4">
                        <div className="flex items-center gap-3">
                            <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wide px-2">
                                Queue ({files.length})
                            </h2>
                            <div className="h-6 w-px bg-slate-800" />
                            <div className="flex items-center gap-2 text-sm text-slate-400">
                                <HardDrive className="w-4 h-4" />
                                <span>Output:</span>
                                {outputDirHandle ? (
                                    <button 
                                        onClick={selectDestination}
                                        className="flex items-center gap-2 text-emerald-400 hover:text-emerald-300 font-medium transition-colors bg-emerald-500/10 px-2 py-1 rounded hover:bg-emerald-500/20"
                                    >
                                        <FolderOpen className="w-3.5 h-3.5" />
                                        {outputDirHandle.name}
                                    </button>
                                ) : (
                                    <button 
                                        onClick={selectDestination}
                                        className="flex items-center gap-2 text-slate-300 hover:text-white font-medium transition-colors hover:bg-slate-800 px-2 py-1 rounded"
                                    >
                                        <FolderOpen className="w-3.5 h-3.5" />
                                        Default (Downloads)
                                    </button>
                                )}
                            </div>
                        </div>

                        <button 
                            onClick={saveAll}
                            disabled={isSaving}
                            className={`flex items-center gap-2 text-sm font-medium text-white px-4 py-2 rounded-lg transition-all shadow-lg shadow-indigo-500/20 ${
                                isSaving 
                                ? 'bg-indigo-500/50 cursor-wait' 
                                : 'bg-indigo-600 hover:bg-indigo-500'
                            }`}
                        >
                            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : outputDirHandle ? <Save className="w-4 h-4" /> : <Archive className="w-4 h-4" />} 
                            {outputDirHandle ? 'Save Batch' : 'Download Zip'}
                        </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3">
                        {files.map(file => {
                            const { width: pWidth, color: pColor, animate } = getProgressBar(file);
                            
                            return (
                                <div key={file.id} className="relative overflow-hidden bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center gap-4 group hover:border-slate-700 transition-colors">
                                    
                                    {/* Preview / Icon */}
                                    <div className="w-16 h-16 shrink-0 bg-slate-950 rounded-lg border border-slate-800 overflow-hidden flex items-center justify-center relative z-10">
                                        {file.bmpUrl ? (
                                            <img src={file.bmpUrl} alt="Preview" className="w-full h-full object-cover" />
                                        ) : (
                                            <FileCode className="text-slate-600" />
                                        )}
                                        {file.status === ConversionStatus.PROCESSING && (
                                            <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center">
                                                <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
                                            </div>
                                        )}
                                    </div>

                                    {/* Info */}
                                    <div className="flex-1 min-w-0 z-10">
                                        <div className="flex justify-between items-start">
                                            <h3 className="font-medium text-slate-200 truncate pr-2" title={file.file.name}>{file.file.name}</h3>
                                            <span className="text-xs text-slate-500 whitespace-nowrap">{(file.file.size / 1024).toFixed(1)} KB</span>
                                        </div>
                                        
                                        <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                                            {file.width > 0 && <span>{file.width}x{file.height}</span>}
                                            {file.format && <span>• {file.format}</span>}
                                            {file.analysis && <span className="text-purple-400 font-medium">• Analyzed</span>}
                                        </div>

                                        {/* Progress Bar Container */}
                                        <div className="w-full h-1.5 bg-slate-800 rounded-full mt-3 overflow-hidden">
                                            <div 
                                                className={`h-full rounded-full transition-all duration-500 ease-out ${pColor} ${pWidth} ${animate ? 'animate-pulse' : ''}`}
                                            />
                                        </div>
                                        
                                        {file.status === ConversionStatus.ERROR && (
                                            <p className="text-red-400 text-xs mt-1 flex items-center gap-1">
                                                <AlertCircle className="w-3 h-3" /> {file.errorMessage}
                                            </p>
                                        )}
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-2 z-10 pl-2">
                                        {file.status === ConversionStatus.COMPLETED && (
                                            <>
                                                <button 
                                                    onClick={() => handleAnalyze(file)}
                                                    disabled={file.isAnalyzing}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 rounded-lg transition-colors disabled:opacity-50"
                                                >
                                                    <BrainCircuit className={`w-3.5 h-3.5 ${file.isAnalyzing ? 'animate-spin' : ''}`} />
                                                    {file.isAnalyzing ? 'AI...' : 'Analyze'}
                                                </button>
                                                <a 
                                                    href={file.bmpUrl!} 
                                                    download={file.file.name.replace(/\.dds$/i, '.bmp')}
                                                    className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                                                    title="Download single file"
                                                >
                                                    <Download className="w-5 h-5" />
                                                </a>
                                            </>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>

        {/* AI Sidebar */}
        <div className={`fixed inset-y-0 right-0 w-96 bg-slate-900 border-l border-slate-800 shadow-2xl transform transition-transform duration-300 z-50 flex flex-col ${isSidebarOpen ? 'translate-x-0' : 'translate-x-full'}`}>
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-400" /> Texture Intelligence
                </h3>
                <button onClick={() => setIsSidebarOpen(false)} className="text-slate-500 hover:text-white">
                    <X className="w-5 h-5" />
                </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6">
                {!selectedFile ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-slate-500">
                        <BrainCircuit className="w-12 h-12 mb-4 opacity-20" />
                        <p>Select a converted file to analyze its properties with Gemini AI.</p>
                    </div>
                ) : (
                    <div className="space-y-6">
                        <div className="rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                            <img src={selectedFile.bmpUrl!} alt="Inspection" className="w-full h-auto" />
                        </div>
                        
                        <div>
                            <h4 className="text-sm font-medium text-slate-400 uppercase tracking-wider mb-2">Analysis Result</h4>
                            {selectedFile.isAnalyzing ? (
                                <div className="flex items-center gap-3 text-indigo-400 animate-pulse">
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    <span>Gemini is analyzing texture data...</span>
                                </div>
                            ) : selectedFile.analysis ? (
                                <div className="prose prose-invert prose-sm max-w-none">
                                    {/* Simple markdown rendering for the demo */}
                                    {selectedFile.analysis.split('\n').map((line, i) => {
                                        if (line.startsWith('**')) return <strong key={i} className="block mt-4 mb-1 text-indigo-200">{line.replace(/\*\*/g, '')}</strong>;
                                        if (line.startsWith('* ')) return <li key={i} className="ml-4 text-slate-300">{line.substring(2)}</li>;
                                        if (line.startsWith('1. ')) return <div key={i} className="font-semibold mt-4 text-indigo-200">{line}</div>;
                                        return <p key={i} className="text-slate-300 leading-relaxed">{line}</p>;
                                    })}
                                </div>
                            ) : (
                                <p className="text-slate-500 italic">Analysis pending...</p>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>

      </main>
    </div>
  );
};

export default App;