export type ModelProfile = "mobilenetv2" | "cnn_baseline";

export type AnalysisStatus = "healthy" | "diseased" | "uncertain" | "off_topic";

export type ViewportLayer = "original" | "gradcam" | "masked_leaf";

export type ColormapType = "jet" | "viridis" | "botanical";

export interface AttentionRegion {
  x: number;
  y: number;
  radius: number;
  intensity: number;
  note: string;
}

export interface CandidatePrediction {
  className: string;
  labelFr: string;
  score: number;
}

export interface AnalysisResult {
  isLeaf: boolean;
  offTopicReason: string;
  predictedClass: string;
  plantName: string;
  plantInfo: string;
  diseaseName: string;
  diseaseSummary: string;
  healthCategory: "healthy" | "diseased" | "off_topic";
  status: AnalysisStatus;
  confidenceScore: number;
  uncertaintyThreshold: number;
  isUncertain: boolean;
  modelProfile: ModelProfile;
  topPredictions: CandidatePrediction[];
  attentionRegions: AttentionRegion[];
  focusOnLeafRatio: number;
  visualObservations: string[];
  careAdvice: string[];
  agronomicNote: string;
  fileSizeBytes: number;
  inferenceTimeMs: number;
}

export interface SessionHistoryItem {
  id: string;
  timestamp: string;
  fileName: string;
  thumbnailUrl: string;
  result: AnalysisResult;
}

export interface DeliverableFile {
  id: string;
  path: string;
  category: string;
  content: string;
  lines: number;
}
