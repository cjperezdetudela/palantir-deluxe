let currentCategory = 'estrenos';
let currentPage = 1;
let currentSearch = '';
let currentGenre = '';
let hlsPlayer = null;

document.addEventListener('DOMContentLoaded', () => {
  setupLoginForm();
  initAuth();
  initSettingsModal();
  const storedAdKey = localStorage.getItem('palantir_alldebrid_key');
  if (storedAdKey) {
    saveApiKey(storedAdKey, true);
  }
});

async function initAuth() {
  const token = localStorage.getItem('palantir_auth_token');
  const loginOverlay = document.getElementById('loginOverlay');
  const logoutBtn = document.getElementById('logoutBtn');

  if (token) {
    try {
      const resp = await fetch('/api/auth/check');
      const data = await resp.json();
      if (data.authenticated) {
        if (loginOverlay) loginOverlay.classList.remove('active');
        if (logoutBtn) logoutBtn.style.display = 'inline-block';
        window.openPalantirSection(currentCategory);
        return;
      }
    } catch (e) {
      console.error('Error checking auth:', e);
    }
  }

  if (loginOverlay) loginOverlay.classList.add('active');
  if (logoutBtn) logoutBtn.style.display = 'none';
}

function setupLoginForm() {
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');
  const togglePassBtn = document.getElementById('togglePassBtn');
  const loginPassword = document.getElementById('loginPassword');
  const logoutBtn = document.getElementById('logoutBtn');

  togglePassBtn?.addEventListener('click', () => {
    if (loginPassword.type === 'password') {
      loginPassword.type = 'text';
      togglePassBtn.textContent = '🙈';
    } else {
      loginPassword.type = 'password';
      togglePassBtn.textContent = '👁️';
    }
  });

  logoutBtn?.addEventListener('click', async () => {
    if (confirm('¿Deseas cerrar sesión en Palantir Deluxe?')) {
      localStorage.removeItem('palantir_auth_token');
      await fetch('/api/auth/logout', { method: 'POST' });
      location.reload();
    }
  });

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value.trim();

    if (loginError) loginError.style.display = 'none';

    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await resp.json();

      if (resp.ok && data.status === 'success') {
        localStorage.setItem('palantir_auth_token', data.token);
        document.getElementById('loginOverlay').classList.remove('active');
        if (logoutBtn) logoutBtn.style.display = 'inline-block';
        window.openPalantirSection(currentCategory);
      } else {
        if (loginError) {
          loginError.textContent = data.detail || 'Usuario o contraseña incorrectos';
          loginError.style.display = 'block';
        }
      }
    } catch (err) {
      if (loginError) {
        loginError.textContent = `Error conectando con el servidor: ${err.message}`;
        loginError.style.display = 'block';
      }
    }
  });
}

let pinCheckInterval = null;

function initSettingsModal() {
  const settingsBtn = document.getElementById('settingsBtn');
  const settingsModal = document.getElementById('settingsModal');
  const settingsClose = document.getElementById('settingsClose');
  const tabPinBtn = document.getElementById('tabPinBtn');
  const tabKeyBtn = document.getElementById('tabKeyBtn');
  const tabPinSection = document.getElementById('tabPinSection');
  const tabKeySection = document.getElementById('tabKeySection');
  const btnRefreshPin = document.getElementById('btnRefreshPin');
  const btnSaveApiKey = document.getElementById('btnSaveApiKey');
  const btnLogoutAd = document.getElementById('btnLogoutAd');

  settingsBtn?.addEventListener('click', () => {
    settingsModal.classList.add('active');
    checkAlldebridStatus();
  });

  settingsClose?.addEventListener('click', () => {
    settingsModal.classList.remove('active');
    clearInterval(pinCheckInterval);
  });

  tabPinBtn?.addEventListener('click', () => {
    tabPinBtn.classList.add('active');
    tabKeyBtn.classList.remove('active');
    tabPinSection.style.display = 'block';
    tabKeySection.style.display = 'none';
  });

  tabKeyBtn?.addEventListener('click', () => {
    tabKeyBtn.classList.add('active');
    tabPinBtn.classList.remove('active');
    tabKeySection.style.display = 'block';
    tabPinSection.style.display = 'none';
    clearInterval(pinCheckInterval);
  });

  btnRefreshPin?.addEventListener('click', () => {
    startAlldebridPinFlow();
  });

  btnSaveApiKey?.addEventListener('click', () => {
    const key = document.getElementById('inputApiKey').value.trim();
    if (!key) {
      alert('Por favor ingresa un API Key válido');
      return;
    }
    saveApiKey(key);
  });

  btnLogoutAd?.addEventListener('click', async () => {
    if (confirm('¿Deseas desconectar tu cuenta de AllDebrid?')) {
      localStorage.removeItem('palantir_alldebrid_key');
      await fetch('/api/settings/alldebrid', { method: 'DELETE' });
      document.getElementById('alldebridStatusCard').style.display = 'none';
      document.getElementById('inputApiKey').value = '';
      startAlldebridPinFlow();
    }
  });
}

async function checkAlldebridStatus() {
  try {
    const resp = await fetch('/api/settings/alldebrid');
    const data = await resp.json();

    if (data.has_key) {
      const userOk = await loadAlldebridUserInfo();
      if (!userOk) {
        document.getElementById('alldebridStatusCard').style.display = 'none';
        startAlldebridPinFlow();
      } else {
        clearInterval(pinCheckInterval);
      }
    } else {
      document.getElementById('alldebridStatusCard').style.display = 'none';
      startAlldebridPinFlow();
    }
  } catch (err) {
    console.error('Error comprobando estado de AllDebrid:', err);
  }
}

async function loadAlldebridUserInfo(customKey = null) {
  const card = document.getElementById('alldebridStatusCard');
  const usernameEl = document.getElementById('adUsername');
  const statusTextEl = document.getElementById('adStatusText');

  try {
    const url = "/api/alldebrid/user";
    const resp = await fetch(url);
    if (resp.ok) {
      const data = await resp.json();
      usernameEl.textContent = `👤 ${data.username || 'Usuario AllDebrid'}`;
      
      if (data.premiumUntil) {
        const date = new Date(data.premiumUntil * 1000);
        statusTextEl.textContent = `Suscripción Premium hasta: ${date.toLocaleDateString()}`;
      } else {
        statusTextEl.textContent = 'Cuenta Activa (Prueba/Gratis)';
      }
      card.style.display = 'block';
      return true;
    } else {
      card.style.display = 'none';
      return false;
    }
  } catch (err) {
    console.error('Error al cargar info de usuario AllDebrid:', err);
    card.style.display = 'none';
    return false;
  }
}

async function startAlldebridPinFlow() {
  clearInterval(pinCheckInterval);
  const pinCodeEl = document.getElementById('adPinCode');
  const pinStatusEl = document.getElementById('adPinStatus');
  const userUrlEl = document.getElementById('adUserUrl');

  pinCodeEl.textContent = '....';
  pinStatusEl.textContent = 'Generando nuevo PIN...';
  pinStatusEl.style.color = '#94a3b8';

  try {
    const resp = await fetch('/api/alldebrid/pin/start', { method: 'POST' });
    if (!resp.ok) throw new Error('Falló al obtener el PIN');
    
    const data = await resp.json();
    const pin = data.pin;
    const check = data.check;
    const userUrl = data.user_url || 'https://alldebrid.com/pin';

    pinCodeEl.textContent = pin;
    userUrlEl.href = userUrl;
    userUrlEl.textContent = userUrl;
    pinStatusEl.textContent = 'Esperando a que autorices el PIN en la web de AllDebrid...';

    // Poll status every 3 seconds
    pinCheckInterval = setInterval(async () => {
      try {
        const checkResp = await fetch('/api/alldebrid/pin/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin, check })
        });
        
        const checkData = await checkResp.json();
        if (checkData.status === 'success' && checkData.activated) {
          clearInterval(pinCheckInterval);
          if (checkData.apikey) {
            localStorage.setItem('palantir_alldebrid_key', checkData.apikey);
          }
          pinStatusEl.textContent = '✅ ¡Cuenta de AllDebrid vinculada correctamente!';
          pinStatusEl.style.color = '#10b981';
          await loadAlldebridUserInfo();
        } else if (checkData.status === 'error') {
          clearInterval(pinCheckInterval);
          pinStatusEl.textContent = `❌ ${checkData.message || 'PIN caducado'}`;
          pinStatusEl.style.color = '#ef4444';
        }
      } catch (e) {
        console.error('Error polling PIN status:', e);
      }
    }, 3000);

  } catch (err) {
    pinStatusEl.textContent = `Error: ${err.message}`;
    pinStatusEl.style.color = '#ef4444';
  }
}

async function saveApiKey(apiKey, silent = false) {
  try {
    const resp = await fetch('/api/settings/alldebrid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true, apikey: apiKey })
    });
    
    const data = await resp.json();
    if (resp.ok) {
      localStorage.setItem('palantir_alldebrid_key', apiKey);
      const userOk = await loadAlldebridUserInfo();
      if (!silent) {
        if (userOk) {
          alert('✅ API Key de AllDebrid validada y guardada correctamente');
          const inputEl = document.getElementById('inputApiKey');
          if (inputEl) inputEl.value = '';
        } else {
          alert('⚠️ La API Key ingresada fue guardada pero la verificación de usuario falló.');
        }
      }
    } else {
      const detail = data.detail || 'Error guardando la API Key';
      if (!silent) alert(`❌ ${detail}`);
    }
  } catch (err) {
    if (!silent) alert(`Error: ${err.message}`);
  }
}
