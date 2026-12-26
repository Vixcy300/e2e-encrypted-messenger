'use client';

import { useStore } from '@/lib/store';
import { motion } from 'framer-motion';
import { Download, Upload, FileIcon, CheckCircle, XCircle, Loader, Lock, ShieldCheck } from 'lucide-react';
import { formatFileSize, downloadBlob } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import toast from 'react-hot-toast';

export function FileTransfer() {
  const { files, p2pConnection } = useStore();

  const handleDownload = (fileItem: any) => {
    if (!fileItem.blob) {
      toast.error('File not available');
      return;
    }

    try {
      downloadBlob(fileItem.blob, fileItem.name);
      toast.success('File downloaded');
    } catch {
      toast.error('Failed to download file');
    }
  };

  const handleAcceptFile = (fileId: string) => {
    if (!p2pConnection) return;
    p2pConnection.acceptFileTransfer(fileId);
    toast('Receiving file...');
  };

  if (files.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-6">
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#111113] border border-white/[0.08] mb-3">
            <FileIcon className="w-5 h-5 text-zinc-500" />
          </div>
          <p className="text-sm font-medium text-zinc-200">No files transferred</p>
          <p className="text-xs text-zinc-500 mt-1">
            Drag &amp; drop or attach files to encrypt and send (max 50MB)
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto py-4 space-y-2.5 pr-1">
      {files.map((file, index) => (
        <motion.div
          key={file.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.03 }}
          className="bg-[#111113] border border-white/[0.08] rounded-xl p-3.5"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-zinc-900 border border-white/[0.08] flex items-center justify-center shrink-0">
              {file.direction === 'sending' ? (
                <Upload className="w-4 h-4 text-blue-400" />
              ) : (
                <Download className="w-4 h-4 text-emerald-400" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-zinc-100 font-medium truncate text-sm">{file.name}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-zinc-500">
                    <span>{formatFileSize(file.size)}</span>
                    <span>&middot;</span>
                    <span className="capitalize">{file.direction}</span>
                    {file.encrypted && (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Lock className="w-2.5 h-2.5" />
                        AES-256-GCM
                      </span>
                    )}
                    {file.verified && (
                      <span className="inline-flex items-center gap-1 text-blue-400">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        SHA-256 verified
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {file.status === 'completed' && (
                    <>
                      <CheckCircle className="w-4 h-4 text-emerald-400" />
                      {file.blob && file.direction === 'receiving' && (
                        <Button
                          onClick={() => handleDownload(file)}
                          size="sm"
                          className="bg-white hover:bg-zinc-200 text-zinc-950 h-7 px-2.5 text-xs"
                        >
                          <Download className="w-3.5 h-3.5 mr-1" />
                          Save
                        </Button>
                      )}
                    </>
                  )}
                  {file.status === 'failed' && <XCircle className="w-4 h-4 text-red-400" />}
                  {file.status === 'transferring' && (
                    <Loader className="w-4 h-4 text-blue-400 animate-spin" />
                  )}
                  {file.status === 'pending' && file.direction === 'receiving' && (
                    <Button
                      onClick={() => handleAcceptFile(file.id)}
                      size="sm"
                      className="bg-blue-600 hover:bg-blue-500 text-white h-7 px-2.5 text-xs"
                    >
                      Accept
                    </Button>
                  )}
                </div>
              </div>

              {(file.status === 'transferring' || file.status === 'pending') && (
                <div className="mt-2.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-500 mb-1">
                    <span className="capitalize">{file.status}</span>
                    <span className="font-mono">{Math.round(file.progress)}%</span>
                  </div>
                  <div className="w-full bg-zinc-950 border border-white/[0.06] rounded-full h-1.5 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${file.progress}%` }}
                      className="h-full bg-blue-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );
}
