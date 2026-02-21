'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

interface Scan {
  id: string;
  name: string;
  format: string;
  sliceCount: number | null;
  createdAt: string;
}

export default function LibraryPage() {
  const router = useRouter();
  const [scans, setScans] = useState<Scan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    fetchScans();
  }, [search]);

  const fetchScans = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.append('search', search);

      const response = await fetch(`/api/scans?${params.toString()}`);
      const data = await response.json();
      
      // Ensure data is an array, not an error object
      if (Array.isArray(data)) {
        setScans(data);
      } else if (data.error) {
        console.error('API Error:', data.error);
        setScans([]);
      } else {
        setScans([]);
      }
    } catch (error) {
      console.error('Error fetching scans:', error);
      setScans([]);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/"
            className="text-blue-600 hover:underline text-sm mb-2 inline-block"
          >
            ← Back to Home
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">DICOM Library</h1>
          <p className="text-gray-600">Browse your uploaded CBCT scans</p>
        </div>

        {/* Search */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by scan name..."
            className="w-full px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Scan Grid */}
        {loading ? (
          <div className="text-center py-12">
            <p className="text-gray-500">Loading scans...</p>
          </div>
        ) : scans.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-lg shadow-sm">
            <p className="text-gray-500 mb-4">No scans found</p>
            <Link
              href="/upload"
              className="text-blue-600 hover:underline"
            >
              Upload your first scan
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {scans.map((scan) => (
              <Link
                key={scan.id}
                href={`/viewer/${scan.id}`}
                className="bg-white rounded-lg shadow-sm hover:shadow-md transition-shadow p-6 cursor-pointer"
              >
                <div className="flex items-start justify-between mb-3">
                  <h3 className="text-lg font-semibold text-gray-900 truncate flex-1">
                    {scan.name}
                  </h3>
                  <span className="ml-2 px-2 py-1 text-xs font-medium rounded bg-blue-100 text-blue-800">
                    {scan.format}
                  </span>
                </div>
                <div className="space-y-1 text-sm text-gray-600">
                  {scan.sliceCount !== null && (
                    <p>
                      <span className="font-medium">Slices:</span> {scan.sliceCount}
                    </p>
                  )}
                  <p>
                    <span className="font-medium">Uploaded:</span>{' '}
                    {formatDate(scan.createdAt)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}


