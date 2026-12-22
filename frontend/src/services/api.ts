import type {
  LiveQuotesPayload,
  MarketPayload,
  OcrCapabilities,
  ParsedPaystubResult,
  PlanResponse,
  PlanState,
  PredictOutlookResponse,
} from "../types/planner";

const TESSERACT_CDN_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const TESSERACT_SRI = "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F";

interface TesseractApi {
  createWorker: (
    lang: string,
    oem: number,
    options?: { logger?: (msg: { status?: string; progress?: number }) => void }
  ) => Promise<{
    setParameters: (params: Record<string, string>) => Promise<void>;
    recognize: (img: HTMLCanvasElement) => Promise<{ data?: { text?: string; lines?: Array<{ text: string }> } }>;
    terminate: () => Promise<void>;
  }>;
}

declare global {
  interface Window {
    Tesseract?: TesseractApi;
  }
}

let tesseractPromise: Promise<TesseractApi> | null = null;

export async function calculatePlan(payload: PlanState, signal?: AbortSignal): Promise<PlanResponse> {
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Unable to calculate plan (HTTP ${res.status}).`);
  }
  return res.json();
}

export async function fetchMarketData(forceRefresh = false): Promise<MarketPayload> {
  const res = await fetch(`/api/market${forceRefresh ? "?refresh=1" : ""}`);
  if (!res.ok) {
    throw new Error(`Market server returned HTTP ${res.status}. Click Refresh to retry.`);
  }
  return res.json();
}

export async function fetchLiveQuotes(forceRefresh = false): Promise<LiveQuotesPayload> {
  const res = await fetch(`/api/quotes${forceRefresh ? "?refresh=1" : ""}`);
  if (!res.ok) {
    throw new Error(`Live quote server returned HTTP ${res.status}.`);
  }
  return res.json();
}

export async function runPredictiveModel(
  symbol: string,
  horizonWeeks: number,
  amount: number
): Promise<PredictOutlookResponse> {
  const res = await fetch("/api/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ symbol, horizon_weeks: horizonWeeks, amount }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Prediction request failed (HTTP ${res.status}).`);
  }
  return res.json();
}

export async function prepareImageForScan(
  file: File
): Promise<{ canvas: HTMLCanvasElement; compressedFile: File }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("UNSUPPORTED_HEIC");
  }

  try {
    const maxEdge = 2000;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const jpegBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!jpegBlob) throw new Error("Unable to encode JPEG preview");
    const uploadName = (file.name || "paystub.jpg").replace(/\.[^.]+$/, "") + ".jpg";
    const compressedFile = new File([jpegBlob], uploadName, { type: "image/jpeg" });
    return { canvas, compressedFile };
  } finally {
    bitmap.close();
  }
}

function loadTesseractLibrary(): Promise<TesseractApi> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractPromise) return tesseractPromise;

  tesseractPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TESSERACT_CDN_URL;
    script.integrity = TESSERACT_SRI;
    script.crossOrigin = "anonymous";
    script.onload = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else reject(new Error("OCR failed to initialize"));
    };
    script.onerror = () => {
      tesseractPromise = null;
      reject(new Error("Unable to load browser OCR engine"));
    };
    document.head.appendChild(script);
  });

  return tesseractPromise;
}

async function runClientTesseractOcr(
  canvas: HTMLCanvasElement,
  onProgress: (message: string) => void
): Promise<ParsedPaystubResult> {
  onProgress("Loading browser photo OCR engine (first time only)...");
  const Tesseract = await loadTesseractLibrary();
  const worker = await Tesseract.createWorker("eng", 1, {
    logger: (m) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress(`Reading paystub text (${Math.round(m.progress * 100)}%)...`);
      }
    },
  });

  try {
    await worker.setParameters({ preserve_interword_spaces: "1" });
    const res = await worker.recognize(canvas);
    const lines = res?.data?.lines?.length
      ? res.data.lines.map((l) => l.text.trim()).filter(Boolean)
      : (res?.data?.text || "").split(/\r?\n/);
    const extracted = lines.join("\n").trim();
    if (!extracted) {
      return {
        employer: null,
        net_pay: null,
        gross_pay: null,
        frequency: null,
        confidence: "low",
        engine: "tesseract_js",
        warning: "Could not read clear text from that photo — try brighter lighting or enter manually below.",
      };
    }

    const apiRes = await fetch("/api/parse-paystub-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: extracted, engine: "tesseract_js" }),
    });
    if (!apiRes.ok) throw new Error(`HTTP ${apiRes.status}`);
    return apiRes.json();
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

export async function scanPaystubUpload(
  file: File,
  caps: OcrCapabilities,
  onStatus: (msg: string) => void
): Promise<{ parsed: ParsedPaystubResult; uploadFile: File }> {
  const isImage =
    (file.type || "").startsWith("image/") || /\.(png|jpe?g|webp|heic|heif)$/i.test(file.name || "");

  let uploadFile = file;
  let prepCanvas: HTMLCanvasElement | null = null;

  if (isImage) {
    onStatus("Optimizing paystub photo...");
    try {
      const prepped = await prepareImageForScan(file);
      prepCanvas = prepped.canvas;
      uploadFile = prepped.compressedFile;
    } catch (err) {
      if (err instanceof Error && err.message === "UNSUPPORTED_HEIC") {
        throw new Error(
          "HEIC photos aren't decodable in this browser — snap a photo with Use Camera or convert to JPG/PNG/PDF."
        );
      }
    }
  }

  let parsed: ParsedPaystubResult | null = null;
  const canServerOcrImage = caps.macosVision || caps.gemini;

  if (!isImage || canServerOcrImage) {
    const limitBytes = caps.maxUploadBytes || 4 * 1024 * 1024;
    if (uploadFile.size > limitBytes) {
      const limitMb = (limitBytes / (1024 * 1024)).toFixed(1);
      throw new Error(`File is too large for upload (${limitMb} MB max). Try a smaller PDF or photo.`);
    }

    const res = await fetch("/api/parse-paystub", {
      method: "POST",
      headers: {
        "Content-Type": uploadFile.type || "application/octet-stream",
        "X-Filename": encodeURIComponent(uploadFile.name || "paystub"),
      },
      body: uploadFile,
    });

    if (res.status === 413) {
      throw new Error("Paystub file exceeded server upload limit. Try a smaller file or screenshot.");
    }
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Upload failed (HTTP ${res.status})`);
    }
    parsed = await res.json();
  }

  if (isImage && prepCanvas && (!parsed || parsed.engine === "none" || parsed.net_pay == null)) {
    const browserParsed = await runClientTesseractOcr(prepCanvas, onStatus);
    if (!parsed || browserParsed.net_pay != null || parsed.engine === "none") {
      parsed = browserParsed;
    }
  }

  if (!parsed) throw new Error("Unable to parse file");
  return { parsed, uploadFile };
}
