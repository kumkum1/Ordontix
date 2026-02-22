'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Viewer from '@/components/Viewer';

interface Scan {
  id: string;
  name: string;
  format: string;
  sliceCount: number | null;
  createdAt: string;
}

export default function ViewerPage() {
  const params = useParams();
  const scanId = params.scanId as string;

  const [scan, setScan] = useState<Scan | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchScan = useCallback(async () => {
    try {
      const response = await fetch(`/api/scans/${scanId}`);
      if (!response.ok) {
        throw new Error('Scan not found');
      }
      const data = await response.json();
      setScan(data);
    } catch (error) {
      console.error('Error fetching scan:', error);
    } finally {
      setLoading(false);
    }
  }, [scanId]);

  useEffect(() => {
    fetchScan();
  }, [fetchScan]);


  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <p className="text-gray-600">Loading scan...</p>
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 mb-4">Scan not found</p>
          <Link
            href="/library"
            className="text-blue-600 hover:underline"
          >
            Back to Library
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-full px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <Link
                href="/library"
                className="text-blue-600 hover:underline text-sm mb-1 inline-block"
              >
                ← Back to Library
              </Link>
              <h1 className="text-xl font-bold text-gray-900">{scan.name}</h1>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel - Scan Info */}
        <div className="w-64 bg-white border-r shadow-sm p-4 overflow-y-auto">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Scan Info</h2>
          <div className="space-y-3 text-sm">
            <div>
              <span className="font-medium text-gray-700">Name:</span>
              <p className="text-gray-900">{scan.name}</p>
            </div>
            <div>
              <span className="font-medium text-gray-700">Format:</span>
              <p className="text-gray-900">{scan.format}</p>
            </div>
            {scan.sliceCount !== null && (
              <div>
                <span className="font-medium text-gray-700">Slices:</span>
                <p className="text-gray-900">{scan.sliceCount}</p>
              </div>
            )}
            <div>
              <span className="font-medium text-gray-700">Uploaded:</span>
              <p className="text-gray-900">{formatDate(scan.createdAt)}</p>
            </div>
          </div>
          
        </div>

        {/* Center - Viewer */}
        <div className="flex-1 bg-gray-900 relative">
          <Viewer
            scanId={scanId}
            sliceCount={scan.sliceCount}
          />
        </div>
      </div>
    </div>
  );
}
