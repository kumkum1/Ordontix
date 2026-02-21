import { access, mkdir, readdir, stat } from 'fs/promises';
import { constants } from 'fs';
import { join, extname } from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const DICOM_EXTENSION = '.dcm';
const DEFAULT_SLICER_PATH = '/Applications/Slicer.app/Contents/MacOS/Slicer';
const DEFAULT_SCRIPT_PATH = join(process.cwd(), 'scripts/slicer/pipeline.py');

export interface SlicerOutputFile {
  name: string;
  relativePath: string;
  size: number;
  url: string;
}

export function getSlicerOutputDir(scanStoragePath: string): string {
  return join(process.cwd(), scanStoragePath, 'outputs', 'slicer');
}

function sortFilenames(a: string, b: string): number {
  const numA = parseInt(a.match(/\d+/)?.[0] || '0', 10);
  const numB = parseInt(b.match(/\d+/)?.[0] || '0', 10);

  if (numA !== numB) {
    return numA - numB;
  }

  return a.localeCompare(b);
}

export async function listDicomFiles(scanStoragePath: string): Promise<string[]> {
  const fullStoragePath = join(process.cwd(), scanStoragePath);
  const files = await readdir(fullStoragePath, { withFileTypes: true });

  return files
    .filter((entry) => {
      if (!entry.isFile()) {
        return false;
      }

      if (entry.name.startsWith('._') || entry.name === '.DS_Store') {
        return false;
      }

      return entry.name.toLowerCase().endsWith(DICOM_EXTENSION);
    })
    .map((entry) => entry.name)
    .sort(sortFilenames);
}

async function walkFiles(baseDir: string, currentDir: string): Promise<SlicerOutputFile[]> {
  const items = await readdir(currentDir, { withFileTypes: true });
  const files: SlicerOutputFile[] = [];

  for (const item of items) {
    const fullPath = join(currentDir, item.name);

    if (item.isDirectory()) {
      files.push(...(await walkFiles(baseDir, fullPath)));
      continue;
    }

    if (!item.isFile()) {
      continue;
    }

    const relativePath = fullPath.slice(baseDir.length + 1).replaceAll('\\', '/');
    const fileStat = await stat(fullPath);

    files.push({
      name: item.name,
      relativePath,
      size: fileStat.size,
      url: relativePath,
    });
  }

  return files;
}

export async function listSlicerOutputFiles(scanId: string, scanStoragePath: string): Promise<SlicerOutputFile[]> {
  const outputDir = getSlicerOutputDir(scanStoragePath);

  try {
    await access(outputDir, constants.R_OK);
  } catch {
    return [];
  }

  const files = await walkFiles(outputDir, outputDir);

  return files
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath))
    .map((file) => ({
      ...file,
      url: `/api/scans/${scanId}/outputs/${file.relativePath.split('/').map(encodeURIComponent).join('/')}`,
    }));
}

export interface SlicerRunResult {
  outputDir: string;
  stdout: string;
  stderr: string;
}

export async function runSlicerPipeline(scanStoragePath: string): Promise<SlicerRunResult> {
  const slicerExecutable = process.env.SLICER_EXECUTABLE || DEFAULT_SLICER_PATH;
  const scriptPath = process.env.SLICER_SCRIPT_PATH || DEFAULT_SCRIPT_PATH;
  const inputDir = join(process.cwd(), scanStoragePath);
  const outputDir = getSlicerOutputDir(scanStoragePath);

  await access(slicerExecutable, constants.X_OK).catch(() => {
    throw new Error(
      `3D Slicer executable not found or not executable at ${slicerExecutable}. Set SLICER_EXECUTABLE in .env.`
    );
  });

  await access(scriptPath, constants.R_OK).catch(() => {
    throw new Error(`Slicer pipeline script not found at ${scriptPath}.`);
  });

  await mkdir(outputDir, { recursive: true });
  const dicomFiles = await listDicomFiles(scanStoragePath);
  if (dicomFiles.length === 0) {
    throw new Error('No DICOM files found for this scan.');
  }

  const args = [
    '--no-splash',
    '--no-main-window',
    '--python-script',
    scriptPath,
    '--',
    '--input-dir',
    inputDir,
    '--output-dir',
    outputDir,
  ];

  const { stdout, stderr } = await execFileAsync(slicerExecutable, args, {
    timeout: 1000 * 60 * 20,
    maxBuffer: 1024 * 1024 * 10,
  });

  return {
    outputDir,
    stdout,
    stderr,
  };
}

export function getContentType(filename: string): string {
  if (filename.toLowerCase().endsWith('.nii.gz')) {
    return 'application/octet-stream';
  }

  const ext = extname(filename).toLowerCase();

  switch (ext) {
    case '.stl':
      return 'model/stl';
    case '.obj':
      return 'model/obj';
    case '.nrrd':
      return 'application/octet-stream';
    case '.nii':
      return 'application/octet-stream';
    case '.json':
      return 'application/json';
    case '.txt':
    case '.log':
      return 'text/plain; charset=utf-8';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    default:
      return 'application/octet-stream';
  }
}
