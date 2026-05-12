(function () {
  const form = document.getElementById('uploadForm');
  const msg = document.getElementById('uploadMsg');

  async function uploadFile(file) {
    msg.className = 'msg';
    msg.textContent = 'Requesting upload URL...';
    const presigned = await window.GalleriaGallery.authedFetch('/uploads', {
      method: 'POST',
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type,
        contentLength: file.size,
      }),
    });

    msg.textContent = 'Uploading...';
    const res = await fetch(presigned.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    if (!res.ok) throw new Error('S3 upload failed: ' + res.status);

    msg.className = 'msg ok';
    msg.textContent = 'Uploaded. Caption is generated automatically; gallery will refresh shortly.';
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = document.getElementById('file').files[0];
    if (!file) return;
    try {
      await uploadFile(file);
      setTimeout(() => window.GalleriaGallery.loadGallery(), 4000);
    } catch (err) {
      msg.className = 'msg error';
      msg.textContent = err.message;
    }
  });

  document.getElementById('uploadCancel').addEventListener('click', () => {
    document.getElementById('uploadView').hidden = true;
    document.getElementById('galleryView').hidden = false;
  });
})();
