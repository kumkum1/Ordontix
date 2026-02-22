import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { prisma } from '@/lib/prisma';
import { join } from 'path';
import { resolveScanStorageDir } from '@/lib/storage-path';

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string; filename: string } }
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

    // Decode filename to handle special characters
    const decodedFilename = decodeURIComponent(params.filename);
    
    // Security: prevent directory traversal
    if (decodedFilename.includes('..') || decodedFilename.includes('/')) {
      return NextResponse.json(
        { error: 'Invalid filename' },
        { status: 400 }
      );
    }

    const fullStoragePath = join(resolveScanStorageDir(scan.storagePath), decodedFilename);
    
    // Read the DICOM file
    const fileBuffer = await readFile(fullStoragePath);

    // Return as binary with appropriate headers for DICOM
    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': 'application/dicom',
        'Content-Length': fileBuffer.length.toString(),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (error) {
    console.error('Error serving file:', error);
    return NextResponse.json(
      { error: 'Failed to serve file' },
      { status: 500 }
    );
  }
}
