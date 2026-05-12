(function () {
  const authView = document.getElementById('authView');
  const galleryView = document.getElementById('galleryView');
  const uploadView = document.getElementById('uploadView');
  const authForm = document.getElementById('authForm');
  const authMsg = document.getElementById('authMsg');
  const authTitle = document.getElementById('authTitle');
  const authSubmit = document.getElementById('authSubmit');
  const toggleAuth = document.getElementById('toggleAuth');
  const mfaWrap = document.getElementById('mfaWrap');
  const logoutBtn = document.getElementById('logoutBtn');
  const uploadBtn = document.getElementById('uploadBtn');
  const userEmail = document.getElementById('userEmail');

  let mode = 'signin'; // or 'signup'
  let pendingMfaUser = null;

  function showAuth() {
    authView.hidden = false;
    galleryView.hidden = true;
    uploadView.hidden = true;
    logoutBtn.hidden = true;
    uploadBtn.hidden = true;
    userEmail.textContent = '';
  }

  async function showGallery() {
    authView.hidden = true;
    galleryView.hidden = false;
    uploadView.hidden = true;
    logoutBtn.hidden = false;

    try {
      const token = await window.GalleriaAuth.getIdToken();
      const payload = JSON.parse(atob(token.split('.')[1]));
      userEmail.textContent = payload.email || '';
      const groups = window.GalleriaAuth.getGroupsFromToken(token);
      uploadBtn.hidden = !groups.includes('admins');
    } catch {
      showAuth();
      return;
    }
    window.GalleriaGallery.loadGallery();
  }

  toggleAuth.addEventListener('click', () => {
    mode = mode === 'signin' ? 'signup' : 'signin';
    authTitle.textContent = mode === 'signin' ? 'Sign in' : 'Sign up';
    authSubmit.textContent = mode === 'signin' ? 'Sign in' : 'Create account';
    toggleAuth.textContent =
      mode === 'signin' ? 'Need an account? Sign up' : 'Have an account? Sign in';
    authMsg.textContent = '';
  });

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authMsg.className = 'msg';
    authMsg.textContent = '...';
    const email = document.getElementById('email').value.trim().toLowerCase();
    const password = document.getElementById('password').value;

    try {
      if (pendingMfaUser) {
        const code = document.getElementById('mfaCode').value.trim();
        await window.GalleriaAuth.completeMfa(pendingMfaUser, code);
        pendingMfaUser = null;
        mfaWrap.hidden = true;
        await showGallery();
        return;
      }

      if (mode === 'signup') {
        await window.GalleriaAuth.signUp(email, password);
        authMsg.className = 'msg ok';
        authMsg.textContent =
          'Account created. You can sign in now, but an administrator must approve your account before you can view the gallery.';
        mode = 'signin';
        authTitle.textContent = 'Sign in';
        authSubmit.textContent = 'Sign in';
        toggleAuth.textContent = 'Need an account? Sign up';
        return;
      }

      const result = await window.GalleriaAuth.signIn(email, password);
      if (result.mfaRequired) {
        pendingMfaUser = result.user;
        mfaWrap.hidden = false;
        authMsg.className = 'msg';
        authMsg.textContent = 'Enter the 6-digit code from your authenticator app.';
        return;
      }
      await showGallery();
    } catch (err) {
      authMsg.className = 'msg error';
      authMsg.textContent = err.message || String(err);
    }
  });

  logoutBtn.addEventListener('click', () => {
    window.GalleriaAuth.signOut();
    showAuth();
  });

  uploadBtn.addEventListener('click', () => {
    galleryView.hidden = true;
    uploadView.hidden = false;
  });

  // Boot
  (async () => {
    try {
      await window.GalleriaAuth.getSession();
      await showGallery();
    } catch {
      showAuth();
    }
  })();
})();
