const { z } = require("zod");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.string().optional().default("5055"),
  MONGO_URI: z.string().min(10, "MONGO_URI must be configured"),
  JWT_ACCESS_SECRET: z
    .string()
    .refine((v) => Buffer.byteLength(v) >= 32, {
      message: "JWT_ACCESS_SECRET must contain at least 32 bytes",
    }),
  TWO_FACTOR_ENCRYPTION_KEY: z.string().optional(),
  FRONTEND_URL: z.string().optional().default("http://localhost:5173"),
  CORS_ORIGIN: z.string().optional(),
  REDIS_URL: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
});

const validateEnv = () => {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Environment validation failed: ${details}`);
  }
  return parsed.data;
};

module.exports = { validateEnv };
