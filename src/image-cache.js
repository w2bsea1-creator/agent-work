let database;
const memory = new Map();

function openDatabase() {
  if (database) return database;
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  database = new Promise((resolve) => {
    try {
      const request = indexedDB.open("orbit-images-v1", 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("images"))
          request.result.createObjectStore("images");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return database;
}

export async function cachedImage(id) {
  if (memory.has(id)) return memory.get(id);
  try {
    const db = await openDatabase();
    if (!db) return null;
    return await new Promise((resolve) => {
      const request = db
        .transaction("images", "readonly")
        .objectStore("images")
        .get(id);
      request.onsuccess = () =>
        resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveImage(id, blob) {
  if (blob instanceof Blob) {
    memory.set(id, blob);
    if (memory.size > 12) memory.delete(memory.keys().next().value);
  }
  try {
    const db = await openDatabase();
    if (!db) return;
    await new Promise((resolve) => {
      const transaction = db.transaction("images", "readwrite");
      transaction.objectStore("images").put(blob, id);
      transaction.oncomplete = resolve;
      transaction.onerror = resolve;
      transaction.onabort = resolve;
    });
  } catch {
    /* Browser storage is optional. */
  }
}

export async function imageBlob(image, signal) {
  const cached = await cachedImage(image.id);
  if (cached) return cached;
  const response = await fetch(image.url, { signal });
  if (!response.ok) throw new Error("This image is no longer available.");
  const blob = await response.blob();
  if (!blob.type.startsWith("image/"))
    throw new Error("The image could not be loaded.");
  await saveImage(image.id, blob);
  return blob;
}
