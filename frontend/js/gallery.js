(function () {
  const cfg = window.GALLERIA_CONFIG;

  async function authedFetch(path, options = {}) {
    const token = await window.GalleriaAuth.getIdToken();
    const res = await fetch(cfg.apiBaseUrl + path, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: token,
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      const err = new Error(body.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  async function loadGallery() {
    const grid = document.getElementById('grid');
    const status = document.getElementById('status');
    status.textContent = 'Loading...';
    grid.innerHTML = '';
    try {
      const data = await authedFetch('/photos?limit=100');
      status.textContent = data.count === 0 ? 'No photos yet.' : '';
      data.items.forEach((p) => {
        const tile = document.createElement('div');
        tile.className = 'tile';
        tile.dataset.photoId = p.photoId;
        tile.innerHTML = `
          <img src="${escapeHtml(p.thumbnailUrl)}" alt="${escapeHtml(p.caption || 'Photo')}" loading="lazy" />
          <div class="meta">
            <p class="caption">${escapeHtml(p.caption || 'Untitled')}</p>
            <p class="labels">${escapeHtml((p.labels || []).slice(0, 3).join(' • '))}</p>
          </div>`;
        tile.addEventListener('click', () => openPhoto(p.photoId));
        grid.appendChild(tile);
      });
    } catch (err) {
      if (err.status === 403) {
        status.className = 'msg error';
        status.textContent =
          'Your account is awaiting administrator approval. Please check back later.';
      } else {
        status.className = 'msg error';
        status.textContent = err.message;
      }
    }
  }

  async function openPhoto(photoId) {
    const dlg = document.getElementById('photoDialog');
    const img = document.getElementById('dialogImg');
    const caption = document.getElementById('dialogCaption');
    const labels = document.getElementById('dialogLabels');
    const desc = document.getElementById('dialogDesc');
    const adminEdit = document.getElementById('adminEdit');

    try {
      const data = await authedFetch('/photos/' + encodeURIComponent(photoId));
      img.src = data.fullUrl;
      img.alt = data.caption || 'Photo';
      caption.textContent = data.caption || 'Untitled';
      labels.textContent = (data.labels || []).join(' • ');
      desc.textContent = data.description || '';

      const token = await window.GalleriaAuth.getIdToken();
      const groups = window.GalleriaAuth.getGroupsFromToken(token);
      const isAdmin = groups.includes('admins');
      adminEdit.hidden = !isAdmin;
      if (isAdmin) {
        document.getElementById('editCaption').value = data.caption || '';
        document.getElementById('editDescription').value = data.description || '';
        document.getElementById('captionForm').onsubmit = async (e) => {
          e.preventDefault();
          await authedFetch('/photos/' + encodeURIComponent(photoId) + '/caption', {
            method: 'PUT',
            body: JSON.stringify({
              caption: document.getElementById('editCaption').value,
              description: document.getElementById('editDescription').value,
            }),
          });
          dlg.close();
          loadGallery();
        };
      }
      dlg.showModal();
    } catch (err) {
      alert(err.message);
    }
  }

  document.getElementById('closeDialog').addEventListener('click', () => {
    document.getElementById('photoDialog').close();
  });

  window.GalleriaGallery = { loadGallery, authedFetch };
})();
