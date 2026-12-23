import dotenv from "dotenv";
dotenv.config();
import express, { Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import { initDb } from "./data/store";
import { getPostgresStatus } from "./data/postgres";
import deradianceRouter from "./routers/deradiance";

const app = express();
const PORT = process.env.PORT || 8000;

const allowedOrigins = (
  process.env.FRONTEND_URL || "http://localhost:5173"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "Accept", "X-Client-Id"],
  })
);
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(express.static(path.resolve(__dirname, "public")));

app.use(async (_req: Request, _res: Response, next) => {
  await initDb();
  next();
});

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "deradiance-scans-api",
    port: PORT,
    database: getPostgresStatus(),
  });
});

// DeRadiance.Scans & Shinigami.id backend API
app.use("/api", deradianceRouter);

app.use("/api", (_req: Request, res: Response) => {
  res.send({
    status: true,
    message: "DeRadiance.Scans & Manga API",
  });
});

app.use("*", (_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: "api path not found",
  });
});

if (!process.env.VERCEL) {
  initDb()
    .then((db) => {
      const pg = getPostgresStatus();
      console.log(
        `[DB] Ready (${pg.connected ? `PostgreSQL ${pg.host}:${pg.port}/${pg.database}` : "JSON fallback"}) — ${db.works.length} works`
      );
      app.listen(PORT, () => {
        console.log(`DeRadiance.Scans API listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error("Failed to initialize database:", err);
      process.exit(1);
    });
}

export default app;
