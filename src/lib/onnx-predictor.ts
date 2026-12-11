import { calculateATR, calculateEMA, calculateRSI } from "./indicators";
import {
  HORIZON_MS,
  type Candle,
  type CryptoSymbol,
  type Direction,
  type Horizon,
  type PredictionRecord,
} from "./schemas";

export interface OnnxInferenceResult {
  ok: true;
  prediction: PredictionRecord;
}

export interface OnnxInferenceError {
  ok: false;
  code: "MODEL_NOT_CONFIGURED" | "BROWSER_ONLY" | "INSUFFICIENT_DATA" | "INFERENCE_FAILED";
  message: string;
}

/**
 * Extracts a 6-feature normalized vector from recent OHLCV candles for ONNX inference.
 */
export function buildOnnxFeatureVector(candles: Candle[]): Float32Array | null {
  if (candles.length < 25) return null;
  const closes = candles.map((c) => c.close);
  const last = closes[closes.length - 1];
  const prev1 = closes[closes.length - 2];
  const prev3 = closes[closes.length - 4];
  const prev6 = closes[closes.length - 7];

  const ret1 = (last - prev1) / Math.max(prev1, 1e-8);
  const ret3 = (last - prev3) / Math.max(prev3, 1e-8);
  const ret6 = (last - prev6) / Math.max(prev6, 1e-8);
  const rsi = calculateRSI(closes, 14) ?? 50;
  const rsiNorm = (rsi - 50) / 50;
  const ema20 = calculateEMA(closes, 20) ?? last;
  const emaDiff = (last - ema20) / Math.max(ema20, 1e-8);
  const atr = calculateATR(candles, 14) ?? last * 0.01;
  const atrPct = atr / Math.max(last, 1e-8);

  return new Float32Array([ret1, ret3, ret6, rsiNorm, emaDiff, atrPct]);
}

/**
 * Runs browser-side ONNX Runtime Web inference against either a model URL or an uploaded ArrayBuffer.
 */
export async function runOnnxPrediction(params: {
  symbol: CryptoSymbol;
  horizon: Horizon;
  candles: Candle[];
  modelUrl?: string | null;
  modelBuffer?: ArrayBuffer | null;
  modelLabel?: string;
}): Promise<OnnxInferenceResult | OnnxInferenceError> {
  if (typeof window === "undefined") {
    return {
      ok: false,
      code: "BROWSER_ONLY",
      message: "ONNX Runtime Web inference can only run in the browser.",
    };
  }

  const { symbol, horizon, candles, modelUrl, modelBuffer, modelLabel } = params;
  if (!modelBuffer && !modelUrl) {
    return {
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
      message:
        "No ONNX model is configured. Provide NEXT_PUBLIC_ONNX_MODEL_URL or upload a local .onnx model file.",
    };
  }

  const features = buildOnnxFeatureVector(candles);
  if (!features) {
    return {
      ok: false,
      code: "INSUFFICIENT_DATA",
      message: "At least 25 candles are required to build ONNX input features.",
    };
  }

  try {
    const ort = await import("onnxruntime-web");
    // Single-threaded WASM avoids requiring COOP/COEP headers on mobile PWAs
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = "/onnx/";

    const session = modelBuffer
      ? await ort.InferenceSession.create(new Uint8Array(modelBuffer), {
          executionProviders: ["wasm"],
        })
      : await ort.InferenceSession.create(modelUrl!, {
          executionProviders: ["wasm"],
        });

    const inputName = session.inputNames[0];
    if (!inputName) {
      return {
        ok: false,
        code: "INFERENCE_FAILED",
        message: "ONNX model has no input tensor.",
      };
    }

    const tensor = new ort.Tensor("float32", features, [1, features.length]);
    const outputs = await session.run({ [inputName]: tensor });
    const outputName = session.outputNames[0];
    const outputTensor = outputName ? outputs[outputName] : undefined;

    if (!outputTensor || !outputTensor.data || outputTensor.data.length === 0) {
      return {
        ok: false,
        code: "INFERENCE_FAILED",
        message: "ONNX model returned an empty output tensor.",
      };
    }

    const values = Array.from(outputTensor.data as Float32Array | number[]).map(Number);
    const entryPrice = candles[candles.length - 1].close;

    // Interpret either scalar return (%) or [bearish, neutral, bullish] / [down, up] logits
    let predictedChangePct = 0;
    let confidence = 0.5;

    if (values.length === 1) {
      // Scalar output treated as bounded fractional return (-0.1..0.1) or percentage
      const raw = values[0];
      predictedChangePct = Math.abs(raw) <= 0.2 ? raw * 100 : Math.max(-15, Math.min(15, raw));
      confidence = Math.min(0.85, Math.max(0.35, 0.5 + Math.abs(predictedChangePct) * 0.05));
    } else if (values.length === 2) {
      const [down, up] = values;
      const diff = up - down;
      predictedChangePct = Math.tanh(diff) * 2.5;
      confidence = Math.min(0.85, Math.max(0.4, 0.5 + Math.abs(Math.tanh(diff)) * 0.3));
    } else {
      const [bear, neut, bull] = values;
      const maxVal = Math.max(bear, neut, bull);
      const exp = [Math.exp(bear - maxVal), Math.exp(neut - maxVal), Math.exp(bull - maxVal)];
      const sum = exp[0] + exp[1] + exp[2];
      const probs = exp.map((e) => e / sum);
      const net = probs[2] - probs[0];
      predictedChangePct = net * 3.0;
      confidence = Math.max(...probs);
    }

    predictedChangePct = Number(predictedChangePct.toFixed(2));
    const predictedPrice = Number(
      (entryPrice * (1 + predictedChangePct / 100)).toFixed(2)
    );
    let direction: Direction = "neutral";
    if (predictedChangePct > 0.15) direction = "bullish";
    else if (predictedChangePct < -0.15) direction = "bearish";

    const now = Date.now();
    return {
      ok: true,
      prediction: {
        id: `onnx_${now}_${Math.random().toString(36).slice(2, 8)}`,
        symbol,
        horizon,
        createdAt: now,
        targetAt: now + HORIZON_MS[horizon],
        entryPrice,
        predictedPrice,
        predictedChangePct,
        direction,
        confidence: Number(confidence.toFixed(2)),
        modelType: "onnx",
        modelLabel: modelLabel ?? "ONNX Runtime Web Model",
        outcomeStatus: "pending",
      },
    };
  } catch (err) {
    return {
      ok: false,
      code: "INFERENCE_FAILED",
      message:
        err instanceof Error
          ? `ONNX inference failed: ${err.message}`
          : "ONNX inference failed due to an unknown error.",
    };
  }
}
