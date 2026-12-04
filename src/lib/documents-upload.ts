/** Uploads straight to a Supabase signed upload URL so progress is real. */
export function putFileToSignedUrl(
  url: string,
  file: File,
  mimeType: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", mimeType);
    xhr.setRequestHeader("x-upsert", "false");

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !onProgress) return;
      onProgress(Math.round((event.loaded / event.total) * 100));
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }

      reject(new Error("Berkas gagal diunggah."));
    };

    xhr.onerror = () => reject(new Error("Berkas gagal diunggah."));
    xhr.onabort = () => reject(new Error("Unggahan dibatalkan."));

    xhr.send(file);
  });
}
