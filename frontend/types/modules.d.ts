declare module 'cornerstone-wado-image-loader' {
  type LoaderConfig = {
    maxWebWorkers?: number;
    startWebWorkersOnDemand?: boolean;
    taskConfiguration?: {
      decodeTask?: {
        initializeCodecsOnStartup?: boolean;
        usePDFJS?: boolean;
        strict?: boolean;
      };
    };
  };

  const cornerstoneWADOImageLoader: {
    external: {
      cornerstone: any;
      dicomParser: any;
    };
    webWorkerManager: {
      initialize: (config: LoaderConfig) => void;
    };
  };

  export default cornerstoneWADOImageLoader;
}

declare module 'uuid' {
  export function v4(): string;
}
