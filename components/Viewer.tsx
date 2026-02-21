'use client';

import { useEffect, useRef, useState } from 'react';

// Dynamically import cornerstone libraries only on client side
let cornerstoneModule: any;
let cornerstoneWADOImageLoaderModule: any;
let dicomParserModule: any;

// Configure WADO Image Loader
let loaderInitialized = false;

const initializeLoaders = async () => {
  if (loaderInitialized || typeof window === 'undefined') return;
  
  try {
    // Dynamic imports for client-side only
    const cornerstone = await import('cornerstone-core');
    const cornerstoneWADOImageLoader = await import('cornerstone-wado-image-loader');
    const dicomParser = await import('dicom-parser');
    
    cornerstoneModule = cornerstone;
    cornerstoneWADOImageLoaderModule = cornerstoneWADOImageLoader;
    dicomParserModule = dicomParser;
    
    cornerstoneWADOImageLoader.default.external.cornerstone = cornerstone.default;
    cornerstoneWADOImageLoader.default.external.dicomParser = dicomParser.default;
    
    // Configure web worker
    const config = {
      maxWebWorkers: navigator.hardwareConcurrency || 4,
      startWebWorkersOnDemand: true,
      taskConfiguration: {
        decodeTask: {
          initializeCodecsOnStartup: false,
          usePDFJS: false,
          strict: false,
        },
      },
    };
    cornerstoneWADOImageLoader.default.webWorkerManager.initialize(config);
    
    loaderInitialized = true;
    console.log('WADO Image Loader initialized');
  } catch (err) {
    console.error('Error initializing WADO Image Loader:', err);
  }
};

interface ViewerProps {
  scanId: string;
  sliceCount: number | null;
}

interface AnnotationPoint {
  id: string;
  type: 'point' | 'box' | 'highlighter';
  label: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  points?: Array<{ x: number; y: number }>;
  sourceSlice: number;
}

export default function Viewer({
  scanId,
  sliceCount,
}: ViewerProps) {
  const LABEL_OPTIONS = ['teeth', 'root', 'maracdilar nerve', 'jaw', 'sinus'] as const;
  const canvasRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [currentSlice, setCurrentSlice] = useState(0);
  const [totalSlices, setTotalSlices] = useState(sliceCount || 0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [annotationMode, setAnnotationMode] = useState(false);
  const [annotationType, setAnnotationType] = useState<'point' | 'box' | 'highlighter'>('point');
  const [selectedLabel, setSelectedLabel] = useState<(typeof LABEL_OPTIONS)[number]>('teeth');
  const [propagateAcrossSlices, setPropagateAcrossSlices] = useState(true);
  const [sliceAnnotations, setSliceAnnotations] = useState<Record<number, AnnotationPoint[]>>({});
  const [globalAnnotations, setGlobalAnnotations] = useState<AnnotationPoint[]>([]);
  const [cinePlaying, setCinePlaying] = useState(false);
  const [isDrawingBox, setIsDrawingBox] = useState(false);
  const [boxStart, setBoxStart] = useState<{ x: number; y: number } | null>(null);
  const [boxDraft, setBoxDraft] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [isDrawingHighlighter, setIsDrawingHighlighter] = useState(false);
  const [highlightDraftPoints, setHighlightDraftPoints] = useState<Array<{ x: number; y: number }>>([]);

  // Fetch DICOM file list
  useEffect(() => {
    // Initialize loaders on first mount
    initializeLoaders();
    
    const fetchFiles = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`/api/scans/${scanId}/files`);
        if (!response.ok) {
          throw new Error(`Failed to fetch files: ${response.status}`);
        }
        const data = await response.json();
        console.log('Fetched files:', data);
        
        if (!data.files || data.files.length === 0) {
          setError('No DICOM files found for this scan');
          setLoading(false);
          return;
        }
        
        // Convert URLs to wadouri format for CornerstoneJS
        const urls = data.files.map((f: { url: string }) => {
          // Use full URL with protocol and host for wadouri
          const fullUrl = f.url.startsWith('http') ? f.url : `${window.location.origin}${f.url}`;
          console.log('Loading image:', fullUrl);
          return `wadouri:${fullUrl}`;
        });
        
        console.log('Image IDs:', urls);
        setImageIds(urls);
        setTotalSlices(urls.length);
        setLoading(false);
      } catch (err: any) {
        console.error('Error fetching files:', err);
        setError(`Failed to load DICOM files: ${err.message || 'Unknown error'}`);
        setLoading(false);
      }
    };

    if (scanId) {
      fetchFiles();
    }
  }, [scanId]);

  // Load and display current slice
  useEffect(() => {
    const element = canvasRef.current;
    if (!element || imageIds.length === 0 || currentSlice >= imageIds.length || !cornerstoneModule) {
      return;
    }

    const loadImage = async () => {
      try {
        const cornerstone = cornerstoneModule.default;
        
        // Ensure element is enabled
        if (!cornerstone.getEnabledElement(element)) {
          cornerstone.enable(element);
        }
        
        const imageId = imageIds[currentSlice];
        console.log('Loading image with ID:', imageId);
        
        // First, verify the file is accessible
        const url = imageId.replace('wadouri:', '');
        try {
          const testResponse = await fetch(url, { method: 'HEAD' });
          console.log('File accessibility check:', testResponse.status, testResponse.statusText);
          if (!testResponse.ok) {
            throw new Error(`File not accessible: ${testResponse.status} ${testResponse.statusText}`);
          }
        } catch (fetchErr) {
          console.error('File fetch test failed:', fetchErr);
          throw new Error(`Cannot access DICOM file: ${fetchErr}`);
        }
        
        // Load the image using Cornerstone
        console.log('Calling cornerstone.loadImage...');
        const image = await cornerstone.loadImage(imageId);
        console.log('Image loaded successfully:', image);
        
        // Display the image
        const viewport = cornerstone.getDefaultViewportForImage(element, image);
        cornerstone.displayImage(element, image, viewport);
        
        // Clear any previous errors
        setError(null);
      } catch (err: any) {
        console.error('Error loading image:', err);
        console.error('Error details:', {
          message: err.message,
          stack: err.stack,
          imageId: imageIds[currentSlice],
          name: err.name,
        });
        setError(`Failed to load slice ${currentSlice + 1}: ${err.message || err.toString() || 'Unknown error'}`);
      }
    };

    try {
      const cornerstone = cornerstoneModule.default;
      cornerstone.enable(element);
      loadImage();
    } catch (err) {
      console.error('Error initializing viewer:', err);
    }

    return () => {
      if (element && cornerstoneModule) {
        try {
          const cornerstone = cornerstoneModule.default;
          cornerstone.disable(element);
        } catch (e) {
          // Ignore cleanup errors
        }
      }
    };
  }, [scanId, imageIds, currentSlice]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentSlice > 0) {
          setCurrentSlice(currentSlice - 1);
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        if (currentSlice < totalSlices - 1) {
          setCurrentSlice(currentSlice + 1);
        }
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [currentSlice, totalSlices]);

  // Handle mouse wheel for slice navigation
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        // Zoom with Ctrl/Cmd + wheel
        e.preventDefault();
        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        setZoom((prev) => Math.max(0.5, Math.min(3, prev * delta)));
      } else {
        // Navigate slices with wheel
        e.preventDefault();
        if (e.deltaY > 0 && currentSlice < totalSlices - 1) {
          setCurrentSlice(currentSlice + 1);
        } else if (e.deltaY < 0 && currentSlice > 0) {
          setCurrentSlice(currentSlice - 1);
        }
      }
    };

    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [currentSlice, totalSlices]);

  useEffect(() => {
    if (!cinePlaying || totalSlices <= 1) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setCurrentSlice((prev) => (prev + 1) % totalSlices);
    }, 120);

    return () => window.clearInterval(intervalId);
  }, [cinePlaying, totalSlices]);

  const saveAnnotation = (annotation: AnnotationPoint) => {
    if (propagateAcrossSlices) {
      setGlobalAnnotations((prev) => [...prev, annotation]);
      return;
    }

    setSliceAnnotations((prev) => {
      const current = prev[currentSlice] || [];
      return {
        ...prev,
        [currentSlice]: [...current, annotation],
      };
    });
  };

  const toNormalized = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;

    return {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
    };
  };

  const handleViewerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!annotationMode) return;
    if (annotationType !== 'point') return;

    const pos = toNormalized(e);
    if (!pos) return;

    saveAnnotation({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: 'point',
      label: selectedLabel,
      x: pos.x,
      y: pos.y,
      sourceSlice: currentSlice,
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!annotationMode) return;
    const pos = toNormalized(e);
    if (!pos) return;

    if (annotationType === 'box') {
      setIsDrawingBox(true);
      setBoxStart(pos);
      setBoxDraft({ x: pos.x, y: pos.y, width: 0, height: 0 });
      return;
    }

    if (annotationType === 'highlighter') {
      setIsDrawingHighlighter(true);
      setHighlightDraftPoints([pos]);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const pos = toNormalized(e);
    if (!pos) return;

    if (isDrawingBox && boxStart && annotationType === 'box') {
      const x = Math.min(boxStart.x, pos.x);
      const y = Math.min(boxStart.y, pos.y);
      const width = Math.abs(pos.x - boxStart.x);
      const height = Math.abs(pos.y - boxStart.y);
      setBoxDraft({ x, y, width, height });
      return;
    }

    if (isDrawingHighlighter && annotationType === 'highlighter') {
      setHighlightDraftPoints((prev) => {
        const last = prev[prev.length - 1];
        if (!last) return [pos];

        const dx = pos.x - last.x;
        const dy = pos.y - last.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance < 0.003) return prev;

        return [...prev, pos];
      });
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const pos = toNormalized(e);
    if (isDrawingBox && boxStart && annotationType === 'box') {
      setIsDrawingBox(false);
      setBoxStart(null);

      if (!pos) {
        setBoxDraft(null);
        return;
      }

      const x = Math.min(boxStart.x, pos.x);
      const y = Math.min(boxStart.y, pos.y);
      const width = Math.abs(pos.x - boxStart.x);
      const height = Math.abs(pos.y - boxStart.y);
      setBoxDraft(null);

      if (width < 0.005 || height < 0.005) {
        return;
      }

      saveAnnotation({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: 'box',
        label: selectedLabel,
        x,
        y,
        width,
        height,
        sourceSlice: currentSlice,
      });
      return;
    }

    if (isDrawingHighlighter && annotationType === 'highlighter') {
      setIsDrawingHighlighter(false);
      const points = pos ? [...highlightDraftPoints, pos] : highlightDraftPoints;
      setHighlightDraftPoints([]);

      if (points.length < 2) return;

      const first = points[0];
      saveAnnotation({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: 'highlighter',
        label: selectedLabel,
        x: first.x,
        y: first.y,
        points,
        sourceSlice: currentSlice,
      });
    }
  };

  const clearCurrentSliceAnnotations = () => {
    setSliceAnnotations((prev) => {
      const next = { ...prev };
      delete next[currentSlice];
      return next;
    });
  };

  const clearAllAnnotations = () => {
    setSliceAnnotations({});
    setGlobalAnnotations([]);
  };

  const currentSliceAnnotations = sliceAnnotations[currentSlice] || [];
  const totalSliceAnnotations = Object.values(sliceAnnotations).reduce((sum, points) => sum + points.length, 0);
  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-gray-100">
        <p className="text-gray-600">Loading viewer...</p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-black flex flex-col">
      {/* Viewer Canvas */}
      <div
        className={`flex-1 relative overflow-hidden ${annotationMode ? 'cursor-crosshair' : ''}`}
        ref={overlayRef}
        onClick={handleViewerClick}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          if (isDrawingBox) {
            setIsDrawingBox(false);
            setBoxStart(null);
            setBoxDraft(null);
          }
          if (isDrawingHighlighter) {
            setIsDrawingHighlighter(false);
            setHighlightDraftPoints([]);
          }
        }}
      >
        <div
          ref={canvasRef}
          className="w-full h-full"
          style={{ 
            width: '100%', 
            height: '100%',
            transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
            transformOrigin: 'center center',
          }}
        />

        {/* Annotation Layer */}
        {globalAnnotations
          .filter((point) => point.type !== 'highlighter')
          .map((point, index) => (
          <div
            key={point.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{
              left: point.type === 'point' ? `${point.x * 100}%` : undefined,
              top: point.type === 'point' ? `${point.y * 100}%` : undefined,
              width: point.type === 'box' ? `${(point.width || 0) * 100}%` : undefined,
              height: point.type === 'box' ? `${(point.height || 0) * 100}%` : undefined,
              transform: point.type === 'box' ? 'none' : undefined,
              right: point.type === 'box' ? 'auto' : undefined,
              bottom: point.type === 'box' ? 'auto' : undefined,
              ...(point.type === 'box'
                ? { left: `${point.x * 100}%`, top: `${point.y * 100}%` }
                : {}),
            }}
          >
            {point.type === 'point' ? (
              <>
                <div className="w-3 h-3 rounded-full bg-cyan-400 border border-black" />
                <div className="text-[10px] bg-black/80 text-cyan-200 px-1 rounded mt-1 whitespace-nowrap">
                  G{index + 1} • {point.label}
                </div>
              </>
            ) : point.type === 'box' ? (
              <div className="w-full h-full border-2 border-cyan-400 bg-cyan-400/10 relative">
                <div className="absolute -top-5 left-0 text-[10px] bg-black/80 text-cyan-200 px-1 rounded whitespace-nowrap">
                  G{index + 1} • {point.label}
                </div>
              </div>
            ) : null}
          </div>
        ))}

        {currentSliceAnnotations
          .filter((point) => point.type !== 'highlighter')
          .map((point, index) => (
          <div
            key={point.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            style={{
              left: point.type === 'point' ? `${point.x * 100}%` : undefined,
              top: point.type === 'point' ? `${point.y * 100}%` : undefined,
              width: point.type === 'box' ? `${(point.width || 0) * 100}%` : undefined,
              height: point.type === 'box' ? `${(point.height || 0) * 100}%` : undefined,
              transform: point.type === 'box' ? 'none' : undefined,
              right: point.type === 'box' ? 'auto' : undefined,
              bottom: point.type === 'box' ? 'auto' : undefined,
              ...(point.type === 'box'
                ? { left: `${point.x * 100}%`, top: `${point.y * 100}%` }
                : {}),
            }}
          >
            {point.type === 'point' ? (
              <>
                <div className="w-3 h-3 rounded-full bg-yellow-400 border border-black" />
                <div className="text-[10px] bg-black/80 text-yellow-200 px-1 rounded mt-1 whitespace-nowrap">
                  A{index + 1} • {point.label}
                </div>
              </>
            ) : point.type === 'box' ? (
              <div className="w-full h-full border-2 border-yellow-400 bg-yellow-400/10 relative">
                <div className="absolute -top-5 left-0 text-[10px] bg-black/80 text-yellow-200 px-1 rounded whitespace-nowrap">
                  A{index + 1} • {point.label}
                </div>
              </div>
            ) : null}
          </div>
        ))}

        <svg className="absolute inset-0 w-full h-full pointer-events-none">
          {globalAnnotations
            .filter((item) => item.type === 'highlighter' && item.points && item.points.length > 1)
            .map((item, index) => (
              <g key={item.id}>
                <polyline
                  points={(item.points || []).map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                  fill="none"
                  stroke="rgba(34, 211, 238, 0.55)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                <text x={`${item.x * 100}%`} y={`${item.y * 100 - 1}%`} fill="rgb(165, 243, 252)" fontSize="10">
                  {`G${index + 1} • ${item.label}`}
                </text>
              </g>
            ))}
          {currentSliceAnnotations
            .filter((item) => item.type === 'highlighter' && item.points && item.points.length > 1)
            .map((item, index) => (
              <g key={item.id}>
                <polyline
                  points={(item.points || []).map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                  fill="none"
                  stroke="rgba(250, 204, 21, 0.55)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                <text x={`${item.x * 100}%`} y={`${item.y * 100 - 1}%`} fill="rgb(254, 240, 138)" fontSize="10">
                  {`A${index + 1} • ${item.label}`}
                </text>
              </g>
            ))}
          {highlightDraftPoints.length > 1 && (
            <polyline
              points={highlightDraftPoints.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              fill="none"
              stroke="rgba(163, 230, 53, 0.7)"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {boxDraft && (
          <div
            className="absolute pointer-events-none border-2 border-lime-400 bg-lime-400/10"
            style={{
              left: `${boxDraft.x * 100}%`,
              top: `${boxDraft.y * 100}%`,
              width: `${boxDraft.width * 100}%`,
              height: `${boxDraft.height * 100}%`,
            }}
          />
        )}
        
        {/* Error Message */}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-900 bg-opacity-90">
            <div className="text-center text-white p-8">
              <p className="text-red-400 mb-2 text-lg">{error}</p>
              <p className="text-sm text-gray-400 mb-4">
                DICOM file loading requires an HTTP endpoint to serve files.
              </p>
              <div className="text-xs text-gray-500">
                <p>Use arrow keys or mouse wheel to navigate slices</p>
              </div>
            </div>
          </div>
        )}

        {/* Slice Info Overlay */}
        <div className="absolute top-4 left-4 bg-black bg-opacity-70 text-white px-4 py-2 rounded">
          <div className="text-sm">
            <div>Slice: {currentSlice + 1} / {totalSlices}</div>
            <div className="text-xs text-gray-300 mt-1">
              Zoom: {Math.round(zoom * 100)}%
            </div>
          </div>
        </div>

        {/* Controls Overlay */}
        <div className="absolute top-4 right-4 flex gap-2">
          <button
            onClick={() => setAnnotationMode((prev) => !prev)}
            className={`px-4 py-2 rounded text-sm ${
              annotationMode
                ? 'bg-yellow-500 text-black font-medium'
                : 'bg-black bg-opacity-70 text-white hover:bg-opacity-90'
            }`}
            title="Toggle annotation mode"
          >
            {annotationMode ? 'Annotating' : 'Add Marks'}
          </button>
          <select
            value={annotationType}
            onChange={(e) => setAnnotationType(e.target.value as 'point' | 'box' | 'highlighter')}
            className="bg-black bg-opacity-70 text-white px-3 py-2 rounded text-sm border border-gray-600"
            title="Annotation type"
          >
            <option value="point">Point</option>
            <option value="box">Box</option>
            <option value="highlighter">Highlighter</option>
          </select>
          <select
            value={selectedLabel}
            onChange={(e) => setSelectedLabel(e.target.value as (typeof LABEL_OPTIONS)[number])}
            className="bg-black bg-opacity-70 text-white px-3 py-2 rounded text-sm border border-gray-600"
            title="Label set"
          >
            {LABEL_OPTIONS.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
          <button
            onClick={() => setPropagateAcrossSlices((prev) => !prev)}
            className={`px-4 py-2 rounded text-sm ${
              propagateAcrossSlices
                ? 'bg-cyan-500 text-black font-medium'
                : 'bg-black bg-opacity-70 text-white hover:bg-opacity-90'
            }`}
            title="Toggle annotation scope"
          >
            {propagateAcrossSlices ? 'All Slices' : 'This Slice'}
          </button>
          <button
            onClick={() => setCinePlaying((prev) => !prev)}
            className="bg-black bg-opacity-70 text-white px-4 py-2 rounded hover:bg-opacity-90 text-sm"
            title="Toggle cine playback"
          >
            {cinePlaying ? 'Stop Cine' : 'Play Cine'}
          </button>
          <button
            onClick={clearCurrentSliceAnnotations}
            className="bg-black bg-opacity-70 text-white px-4 py-2 rounded hover:bg-opacity-90 text-sm"
            title="Clear markers on this slice"
          >
            Clear Slice
          </button>
          <button
            onClick={clearAllAnnotations}
            className="bg-black bg-opacity-70 text-white px-4 py-2 rounded hover:bg-opacity-90 text-sm"
            title="Clear all markers"
          >
            Clear All
          </button>
        </div>
      </div>

      {/* Slice Navigation Controls */}
      <div className="bg-gray-800 p-4 border-t border-gray-700">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setCurrentSlice(Math.max(0, currentSlice - 1))}
            disabled={currentSlice === 0}
            className="px-4 py-2 bg-gray-700 text-white rounded hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            ← Prev
          </button>
          
          <div className="flex-1">
            <input
              type="range"
              min="0"
              max={Math.max(0, totalSlices - 1)}
              value={currentSlice}
              onChange={(e) => setCurrentSlice(parseInt(e.target.value))}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>0</span>
              <span>{currentSlice + 1} / {totalSlices}</span>
              <span>{totalSlices - 1}</span>
            </div>
          </div>
          
          <button
            onClick={() => setCurrentSlice(Math.min(totalSlices - 1, currentSlice + 1))}
            disabled={currentSlice >= totalSlices - 1}
            className="px-4 py-2 bg-gray-700 text-white rounded hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next →
          </button>
        </div>
        
      </div>
    </div>
  );
}
