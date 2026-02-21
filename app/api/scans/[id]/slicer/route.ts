import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { listSlicerOutputFiles, runSlicerPipeline } from '@/lib/slicer';

export async function POST(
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

    const result = await runSlicerPipeline(scan.storagePath);
    const outputs = await listSlicerOutputFiles(scan.id, scan.storagePath);

    return NextResponse.json({
      success: true,
      outputs,
      outputDir: result.outputDir,
      logs: {
        stdout: result.stdout,
        stderr: result.stderr,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to run Slicer pipeline';

    return NextResponse.json(
      {
        error: message,
      },
      { status: 500 }
    );
  }
}
