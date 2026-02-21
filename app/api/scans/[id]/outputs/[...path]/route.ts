import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { prisma } from '@/lib/prisma';
import { getContentType, getSlicerOutputDir } from '@/lib/slicer';

export async function GET(
  request: Request,
  { params }: { params: { id: string; path: string[] } }
) {
  try {
    const scan = await prisma.scan.findUnique({
      where: { id: params.id },
      select: {
        storagePath: true,
      },
    });

    if (!scan) {
      return NextResponse.json({ error: 'Scan not found' }, { status: 404 });
    }

    const pathSegments = params.path || [];
    if (pathSegments.length === 0) {
      return NextResponse.json({ error: 'Missing output file path' }, { status: 400 });
    }

    const decodedSegments = pathSegments.map((segment) => decodeURIComponent(segment));

    if (decodedSegments.some((segment) => segment.includes('..') || segment.includes('/'))) {
      return NextResponse.json({ error: 'Invalid output file path' }, { status: 400 });
    }

    const baseOutputDir = getSlicerOutputDir(scan.storagePath);
    const fullPath = join(baseOutputDir, ...decodedSegments);
    const buffer = await readFile(fullPath);

    const filename = decodedSegments[decodedSegments.length - 1];
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': getContentType(filename),
        'Content-Length': buffer.length.toString(),
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error('Failed to read output file', error);
    return NextResponse.json({ error: 'Failed to read output file' }, { status: 500 });
  }
}
