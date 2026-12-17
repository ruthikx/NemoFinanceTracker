import { Platform } from "react-native";
import { useSession } from "../store/session";

const configuredUrl = process.env.EXPO_PUBLIC_API_URL;
const defaultUrl = Platform.OS === "android" ? "http://10.0.2.2:4000" : "http://localhost:4000";

export const apiBaseUrl = configuredUrl ?? defaultUrl;

const DEFAULT_TIMEOUT_MS = 30_000;
const HEALTH_TIMEOUT_MS = 8_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Request timed out (${apiBaseUrl})`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function getHealth() {
  const response = await fetchWithTimeout(`${apiBaseUrl}/health`, {}, HEALTH_TIMEOUT_MS);
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`);
  }
  return response.json() as Promise<{ status: string; service: string; database: string }>;
}

export type RequestOptions = { method?: string; body?: unknown; token?: string; timeoutMs?: number };

export type UploadFileAsset = {
  uri: string;
  name: string;
  mimeType?: string | null;
  file?: File;
};

async function refreshAccessToken(): Promise<string | null> {
  const session = useSession.getState();
  if (!session.refreshToken || !session.user) return null;
  const refreshResponse = await fetchWithTimeout(`${apiBaseUrl}/api/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  });
  if (!refreshResponse.ok) {
    await session.clearSession();
    return null;
  }
  const refreshed = (await refreshResponse.json()) as { accessToken: string; refreshToken: string };
  await session.setSession(refreshed.accessToken, refreshed.refreshToken, session.user);
  return refreshed.accessToken;
}

async function fetchWithRefresh(
  path: string,
  buildInit: (token?: string) => RequestInit | Promise<RequestInit>,
  token?: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const url = `${apiBaseUrl}/api/v1${path}`;
  let response = await fetchWithTimeout(url, await buildInit(token), timeoutMs);
  if (response.status === 401 && token) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      response = await fetchWithTimeout(url, await buildInit(nextToken), timeoutMs);
    }
  }
  return response;
}

export async function apiRequest<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await fetchWithRefresh(
    path,
    (activeToken) => ({
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    }),
    options.token,
    options.timeoutMs,
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message ?? `Request failed (${response.status})`);
  }
  return payload as T;
}

async function appendUploadFile(form: FormData, fieldName: string, file: UploadFileAsset) {
  const fileName = file.name || "statement.pdf";
  const mimeType = file.mimeType || "application/pdf";
  if (Platform.OS === "web") {
    if (file.file) {
      form.append(fieldName, file.file, fileName);
      return;
    }
    const blob = await (await fetch(file.uri)).blob();
    form.append(fieldName, new File([blob], fileName, { type: mimeType }));
    return;
  }
  form.append(fieldName, { uri: file.uri, name: fileName, type: mimeType } as unknown as Blob);
}

function sendMultipartXhr(
  url: string,
  form: FormData,
  token?: string,
): Promise<{ status: number; payload: unknown }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }
    xhr.onload = () => {
      let payload: unknown = null;
      if (xhr.responseText) {
        try {
          payload = JSON.parse(xhr.responseText);
        } catch {
          payload = null;
        }
      }
      resolve({ status: xhr.status, payload });
    };
    xhr.onerror = () => reject(new Error("Network error while uploading file."));
    xhr.ontimeout = () => reject(new Error("Upload timed out."));
    xhr.send(form);
  });
}

export async function apiUpload<T = unknown>(
  path: string,
  file: UploadFileAsset,
  options: { token?: string; fieldName?: string } = {},
): Promise<T> {
  const fieldName = options.fieldName ?? "file";
  const url = `${apiBaseUrl}/api/v1${path}`;

  async function attempt(activeToken?: string) {
    const form = new FormData();
    await appendUploadFile(form, fieldName, file);
    return sendMultipartXhr(url, form, activeToken);
  }

  let result = await attempt(options.token);
  if (result.status === 401 && options.token) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      result = await attempt(nextToken);
    }
  }
  if (result.status < 200 || result.status >= 300) {
    const errPayload = result.payload as { error?: { message?: string } } | null;
    throw new Error(errPayload?.error?.message ?? `Upload failed (${result.status})`);
  }
  return result.payload as T;
}
