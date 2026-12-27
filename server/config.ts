import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 3000),
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  geminiFallbackModels: (
    process.env.GEMINI_FALLBACK_MODELS ?? 'gemini-3.5-flash-lite,gemini-4-hydrogen,gemini-helium'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET ?? 'twiggy-genie-dev-secret',
  mongodbUri: process.env.MONGODB_URI?.trim() ?? '',
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  confirmationTtlMs: Number(process.env.CONFIRMATION_TTL_MS ?? 10 * 60 * 1000),
  highValueConfirmThresholdInr: 2000,
};
