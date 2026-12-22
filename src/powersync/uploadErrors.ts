// A tiny store for changes the server refused. The sync banner shows the latest one.

export type UploadError = {
  table: string;
  message: string;
  at: Date;
};

type Listener = (error: UploadError | null) => void;

let latest: UploadError | null = null;
const listeners = new Set<Listener>();

export function reportUploadError(error: UploadError) {
  latest = error;
  listeners.forEach((l) => l(latest));
}

export function clearUploadError() {
  latest = null;
  listeners.forEach((l) => l(latest));
}

export function getUploadError() {
  return latest;
}

export function subscribeUploadErrors(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
