import { NextRequest, NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { prisma } from '@/lib/prisma';
import { v4 as uuidv4 } from 'uuid';
import { unzip } from 'unzipit';
import { getScanStoragePathForDb, resolveScanStorageDir } from '@/lib/storage-path';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const files = formData.getAll('files') as File[];

    if (files.length === 0) {
      return NextResponse.json(
        { error: 'No files provided' },
        { status: 400 }
      );
    }

    console.log('Upload received:', files.map(f => f.name));

    // Create scan record
    const scanId = uuidv4();
    const scanName = files[0].name.replace(/\.[^/.]+$/, '') || `Scan_${Date.now()}`;
    const storagePath = getScanStoragePathForDb(scanId);
    const fullStoragePath = resolveScanStorageDir(storagePath);

    console.log('Storage path:', fullStoragePath);

    // Create storage directory
    await mkdir(fullStoragePath, { recursive: true });

    let sliceCount = 0;

    // Handle zip files or individual DICOM files
    for (const file of files) {
      console.log('Processing file:', file.name);
      
      if (file.name.endsWith('.zip')) {
        console.log('Detected ZIP file');
        // Extract zip file
        try {
          const arrayBuffer = await file.arrayBuffer();
          const { entries } = await unzip(arrayBuffer);
          
          for (const [name, entry] of Object.entries(entries)) {
            // Skip macOS metadata files and directories
            if (name.includes('__MACOSX') || name.endsWith('.DS_Store') || name.startsWith('._')) {
              console.log('Skipped metadata file:', name);
              continue;
            }
            
            if (name.endsWith('.dcm') || name.toLowerCase().endsWith('.dcm')) {
              const fileData = await entry.arrayBuffer();
              // Use only filename, not full path to avoid directory traversal
              const fileName = name.split('/').pop() || name;
              const filePath = join(fullStoragePath, fileName);
              await writeFile(filePath, Buffer.from(fileData));
              sliceCount++;
              console.log('Extracted DICOM:', fileName);
            }
          }
        } catch (zipError) {
          console.error('Error extracting zip:', zipError);
          return NextResponse.json(
            { error: 'Failed to extract zip file: ' + (zipError instanceof Error ? zipError.message : String(zipError)) },
            { status: 400 }
          );
        }
      } else if (file.name.endsWith('.dcm') || file.name.toLowerCase().endsWith('.dcm')) {
        console.log('Detected DICOM file');
        // Save individual DICOM file
        const arrayBuffer = await file.arrayBuffer();
        const filePath = join(fullStoragePath, file.name);
        await writeFile(filePath, Buffer.from(arrayBuffer));
        sliceCount++;
        console.log('Saved DICOM:', file.name);
      } else {
        console.log('File skipped (not .dcm or .zip):', file.name);
      }
    }

    console.log('Total slices:', sliceCount);

    if (sliceCount === 0) {
      return NextResponse.json(
        { error: 'No DICOM files found in upload. Please upload .dcm files or a .zip containing DICOM files.' },
        { status: 400 }
      );
    }

    // Create scan record in database
    const scan = await prisma.scan.create({
      data: {
        id: scanId,
        name: scanName,
        format: 'DICOM',
        storagePath,
        sliceCount,
      },
    });

    console.log('Scan created:', scan.id);

    return NextResponse.json({
      success: true,
      scanId: scan.id,
      name: scan.name,
      sliceCount: scan.sliceCount,
    });
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload files: ' + (error instanceof Error ? error.message : String(error)) },
      { status: 500 }
    );
  }
}
