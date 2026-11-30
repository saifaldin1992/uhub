// Photos are shrunk in the browser before upload: at most 600 × 800 pixels, JPEG — small, and enough for a card print.

/** File (from an <input type=file>) → JPEG Blob, keeping the proportions. Rejects anything that is not an image. */
export function shrinkImage(file, maxW = 600, maxH = 800, quality = 0.85) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('choose an image file')); return; }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, maxW / img.width, maxH / img.height);
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('the image could not be read'))), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('the image could not be read')); };
    img.src = url;
  });
}
