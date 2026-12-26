'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import toast from 'react-hot-toast';

interface QRCodeGeneratorProps {
  value: string;
  size?: number;
}

export function QRCodeGenerator({ value, size = 180 }: QRCodeGeneratorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (canvasRef.current && value) {
      QRCode.toCanvas(
        canvasRef.current,
        value,
        {
          width: size,
          margin: 2,
          color: {
            dark: '#09090b',
            light: '#ffffff',
          },
        },
        (error) => {
          if (error) {
            console.error('QR Code generation error:', error);
            toast.error('Failed to generate QR code');
          }
        }
      );
    }
  }, [value, size]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success('Room code copied to clipboard!');
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      toast.error('Failed to copy code');
    }
  };

  const handleDownloadQR = () => {
    if (canvasRef.current) {
      const url = canvasRef.current.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `room-${value}.png`;
      link.href = url;
      link.click();
      toast.success('QR code downloaded!');
    }
  };

  if (!value) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      <div className="flex justify-center p-3 bg-white rounded-xl border border-white/10">
        <canvas ref={canvasRef} className="rounded-md" />
      </div>

      <Button
        onClick={handleDownloadQR}
        variant="outline"
        size="sm"
        className="w-full h-8 bg-zinc-900 border-white/[0.1] hover:bg-zinc-800 text-zinc-200 text-xs"
      >
        <Download className="w-3.5 h-3.5 mr-1.5" />
        Download QR
      </Button>
    </div>
  );
}
