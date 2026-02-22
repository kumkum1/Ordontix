import { NextRequest, NextResponse } from 'next/server';
import { readdir } from 'fs/promises';
import { prisma } from '@/lib/prisma';
import { resolveScanStorageDir } from '@/lib/storage-path';

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const scan = await prisma.scan.findUnique({
      where: { id: params.id },
    });

    if (!scan) {
      return NextResponse.json(
        { error: 'Scan not found' },
        { status: 404 }
      );
    }

    const fullStoragePath = resolveScanStorageDir(scan.storagePath);
    
    // Get list of DICOM files
    const files = await readdir(fullStoragePath);

    const dicomFiles = files
      .filter((f) => {
        // Skip macOS metadata files
        if (f.startsWith('._') || f === '.DS_Store') {
          return false;
        }
        return f.endsWith('.dcm') || f.toLowerCase().endsWith('.dcm');
      })
      .sort((a, b) => {
        // Try to extract numbers from filenames and sort numerically
        const numA = parseInt(a.match(/\d+/)?.[0] || '0');
        const numB = parseInt(b.match(/\d+/)?.[0] || '0');
        if (numA !== numB) return numA - numB;
        return a.localeCompare(b);
      })
      .map((filename) => ({
        filename,
        url: `/api/scans/${params.id}/files/${encodeURIComponent(filename)}`,
      }));

    return NextResponse.json({ files: dicomFiles });
  } catch (error) {
    console.error('Error listing files:', error);
    return NextResponse.json(
      { error: 'Failed to list files' },
      { status: 500 }
    );
  }
}
