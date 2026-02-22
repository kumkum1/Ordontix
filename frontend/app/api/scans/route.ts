import { NextResponse } from 'next/server';
import { readdir } from 'fs/promises';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { resolveScanStorageDir } from '@/lib/storage-path';

function isDicomFile(filename: string): boolean {
  if (filename.startsWith('._') || filename === '.DS_Store') {
    return false;
  }
  return filename.toLowerCase().endsWith('.dcm');
}

async function syncScansWithStorage(): Promise<void> {
  const scans = await prisma.scan.findMany({
    select: {
      id: true,
      storagePath: true,
      sliceCount: true,
    },
  });

  const idsToDelete: string[] = [];
  const countsToUpdate: Array<{ id: string; sliceCount: number }> = [];

  for (const scan of scans) {
    const storageDir = resolveScanStorageDir(scan.storagePath);

    try {
      const files = await readdir(storageDir);
      const dicomCount = files.filter(isDicomFile).length;

      if (dicomCount === 0) {
        idsToDelete.push(scan.id);
        continue;
      }

      if (scan.sliceCount !== dicomCount) {
        countsToUpdate.push({ id: scan.id, sliceCount: dicomCount });
      }
    } catch {
      // If directory is missing/unreadable, treat as stale record.
      idsToDelete.push(scan.id);
    }
  }

  const operations: Prisma.PrismaPromise<unknown>[] = [];

  if (idsToDelete.length > 0) {
    operations.push(
      prisma.scan.deleteMany({
        where: {
          id: { in: idsToDelete },
        },
      })
    );
  }

  for (const update of countsToUpdate) {
    operations.push(
      prisma.scan.update({
        where: { id: update.id },
        data: { sliceCount: update.sliceCount },
      })
    );
  }

  if (operations.length > 0) {
    await prisma.$transaction(operations);
  }
}

export async function GET(request: Request) {
  try {
    await syncScansWithStorage();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';

    const where: Prisma.ScanWhereInput = {};
    
    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }

    const scans = await prisma.scan.findMany({
      where,
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        id: true,
        name: true,
        format: true,
        sliceCount: true,
        createdAt: true,
      },
    });

    return NextResponse.json(scans);
  } catch (error) {
    console.error('Error fetching scans:', error);
    return NextResponse.json(
      { error: 'Failed to fetch scans' },
      { status: 500 }
    );
  }
}
