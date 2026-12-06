import fs from "fs";
import path from "path";
import type {
  AlertRecord,
  ProcessedVideo,
  UnitRecord,
  UnitValueHistory,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

function readJsonFile<T>(filename: string): T {
  const filePath = path.join(DATA_DIR, filename);
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as T;
}

export function getUnits(): UnitRecord[] {
  return readJsonFile<UnitRecord[]>("units.json");
}

export function getValuesHistory(): UnitValueHistory[] {
  return readJsonFile<UnitValueHistory[]>("values_history.json");
}

export function getProcessedVideos(): ProcessedVideo[] {
  return readJsonFile<ProcessedVideo[]>("processed_videos.json");
}

export function getAlerts(): AlertRecord[] {
  return readJsonFile<AlertRecord[]>("alerts.json");
}
