import "dotenv/config";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { apiRouter } from "./routes";
import { startNotificationScheduler } from "./services/notifications";

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") ?? true }));
app.use(express.json({ limit: "1mb" }));
app.use("/api/v1", apiRouter);

app.get("/health", (_request, response) => {
  response.json({
    status: "ok",
    service: "nemo-api",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

app.get("/api/v1/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  const status =
    typeof (error as { status?: number })?.status === "number"
      ? (error as { status: number }).status
      : 500;
  const message = error instanceof Error ? error.message : "Internal server error";
  response.status(status).json({ error: { code: "SERVER_ERROR", message } });
});

async function start() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");
  if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) throw new Error("JWT secrets are required");
  await mongoose.connect(process.env.MONGODB_URI);
  startNotificationScheduler();

  app.listen(port, "0.0.0.0", () => {
    console.log(`Nemo API listening on port ${port}`);
  });
}

void start().catch((error) => {
  console.error("Nemo API failed to start", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
