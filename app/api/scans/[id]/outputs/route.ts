import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { listSlicerOutputFiles } from '@/lib/slicer';

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scan = await prisma.scan.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        storagePath: true,
      },
    });

    if (!scan) {
      return NextResponse.json({ error: 'Scan not found' }, { status: 404 });
    }

    const outputs = await listSlicerOutputFiles(scan.id, scan.storagePath);
    return NextResponse.json({ outputs });
  } catch (error) {
    console.error('Failed to list Slicer outputs', error);
    return NextResponse.json({ error: 'Failed to list outputs' }, { status: 500 });
  }
}
