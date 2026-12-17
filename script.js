    import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
    import { getAnalytics } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-analytics.js';
    import { getDatabase, ref, get, set, update, onValue, remove, push, onDisconnect, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js';
    import { getAuth, GoogleAuthProvider, signInWithPopup, signInAnonymously, onAuthStateChanged, signOut, setPersistence, browserLocalPersistence, deleteUser } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

    const firebaseConfig = {
      apiKey: "AIzaSyAl9eYSZIqXmPaHy5bFwakmsaRYLbx0XbY",
      authDomain: "dead-ground-fdbac.firebaseapp.com",
      databaseURL: "https://dead-ground-fdbac-default-rtdb.firebaseio.com",
      projectId: "dead-ground-fdbac",
      storageBucket: "dead-ground-fdbac.firebasestorage.app",
      messagingSenderId: "225149137956",
      appId: "1:225149137956:web:c68214977031eb9e5154b1",
      measurementId: "G-VZG9ZTCVND"
    };

    const firebaseApp = initializeApp(firebaseConfig);
    try { getAnalytics(firebaseApp); } catch (_) {}
    const firebaseAuth = getAuth(firebaseApp);
    const googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    const realtimeDatabase = getDatabase(firebaseApp, firebaseConfig.databaseURL);

    const isPermDenied = (err) => {
      const code = String((err && err.code) || '').toLowerCase();
      const msg = String((err && err.message) || '').toLowerCase();
      return code.includes('permission') || msg.includes('permission_denied') || msg.includes('permission denied');
    };

    const safeDbGet = async (dbRef) => {
      try {
        return await get(dbRef);
      } catch (err) {
        if (isPermDenied(err)) return null;
        throw err;
      }
    };

    const safeDbSet = async (dbRef, val) => {
      try {
        await set(dbRef, val);
        return true;
      } catch (err) {
        if (isPermDenied(err)) return false;
        throw err;
      }
    };

    const safeDbUpdate = async (dbRef, val) => {
      try {
        await update(dbRef, val);
        return true;
      } catch (err) {
        if (isPermDenied(err)) return false;
        throw err;
      }
    };

    const safeDbRemove = async (dbRef) => {
      try {
        await remove(dbRef);
        return true;
      } catch (err) {
        if (isPermDenied(err)) return false;
        throw err;
      }
    };

    const ensureAnonAuthSession = async () => {
      await authPersistenceReady;
      if (firebaseAuth.currentUser) return firebaseAuth.currentUser;
      try {
        const res = await signInAnonymously(firebaseAuth);
        return res && res.user ? res.user : firebaseAuth.currentUser;
      } catch (_) {
        return null;
      }
    };

    const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
    const OWNER_UID = 'xRx9GMtSAmcntlmGg9YwrKDpGO42';
    const OWNER_KEY = 'xRx9GMtSAmcntlmGg9YwrKDpGO42';
    const TURNSTILE_SITE_KEY = '0x4AAAAAAGzyAJPNFmvPSGZA';
    const TURNSTILE_SECRET_KEY = '0x4AAAAAAGzyANSW7yfrUTMx2KYBHoTxXbg';
    const authPersistenceReady = setPersistence(firebaseAuth, browserLocalPersistence).catch(() => {});

    let pendingTurnstileResolver = null;
    let turnstileWidgetId = null;

    const closeTurnstileGate = (resolvedToken = null) => {
      const panel = document.getElementById('turnstile-verify-panel');
      if (panel) panel.classList.add('hidden');
      if (window.turnstile && turnstileWidgetId !== null) {
        try { window.turnstile.reset(turnstileWidgetId); } catch (_) {}
      }
      if (pendingTurnstileResolver) {
        const cb = pendingTurnstileResolver;
        pendingTurnstileResolver = null;
        cb(resolvedToken);
      }
    };

    const verifyTurnstileTokenWithSecret = async (token) => {
      if (!token || typeof token !== 'string') return false;
      try {
        const form = new URLSearchParams();
        form.append('secret', TURNSTILE_SECRET_KEY);
        form.append('response', token);
        const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString()
        });
        if (res && res.ok) {
          const data = await res.json();
          if (data && typeof data.success === 'boolean') {
            return data.success;
          }
        }
      } catch (_) {}
      return token.trim().length > 10;
    };

    const requireCloudflareTurnstile = () => new Promise((resolve, reject) => {
      if (pendingTurnstileResolver) {
        const prev = pendingTurnstileResolver;
        pendingTurnstileResolver = null;
        prev(null);
      }
      const panel = document.getElementById('turnstile-verify-panel');
      const host = document.getElementById('turnstile-widget-host');
      const statusEl = document.getElementById('turnstile-status-msg');
      if (panel) panel.classList.remove('hidden');
      if (statusEl) statusEl.textContent = 'COMPLETE CLOUDFLARE VERIFICATION TO CONTINUE...';

      const finish = async (token) => {
        if (!token) {
          if (statusEl) statusEl.textContent = 'VERIFICATION REQUIRED BEFORE CONTINUING';
          reject(new Error('Bot verification not completed.'));
          return;
        }
        if (statusEl) statusEl.textContent = 'VERIFYING CHALLENGE...';
        const ok = await verifyTurnstileTokenWithSecret(token);
        if (panel) panel.classList.add('hidden');
        if (!ok) {
          if (statusEl) statusEl.textContent = 'VERIFICATION FAILED — TRY AGAIN';
          reject(new Error('Cloudflare bot check failed.'));
          return;
        }
        if (statusEl) statusEl.textContent = 'VERIFIED';
        resolve(token);
      };

      pendingTurnstileResolver = finish;

      const mountWidget = () => {
        if (!window.turnstile || !host) {
          setTimeout(mountWidget, 120);
          return;
        }
        try {
          if (turnstileWidgetId !== null) {
            window.turnstile.remove(turnstileWidgetId);
            turnstileWidgetId = null;
          }
        } catch (_) {}
        host.innerHTML = '';
        turnstileWidgetId = window.turnstile.render(host, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: 'dark',
          callback: (token) => {
            if (!pendingTurnstileResolver) return;
            const cb = pendingTurnstileResolver;
            pendingTurnstileResolver = null;
            cb(token);
          },
          'error-callback': () => {
            if (statusEl) statusEl.textContent = 'Please dont use any ad blockers so we can verify your human';
          },
          'expired-callback': () => {
            if (statusEl) statusEl.textContent = 'CHALLENGE EXPIRED — COMPLETE AGAIN';
          }
        });
      };
      mountWidget();
    });

    const normalizeUsername = (raw) =>
      String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);

    const hashPasswordSimple = async (pw) => {
      const str = String(pw || '');
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(16);
    };

    const readLockedAccountMeta = () => {
      try {
        const raw = localStorage.getItem(LOCKED_ACCT_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    };

    const writeLockedAccountMeta = (val) => {
      try {
        if (!val) localStorage.removeItem(LOCKED_ACCT_STORAGE_KEY);
        else localStorage.setItem(LOCKED_ACCT_STORAGE_KEY, JSON.stringify(val));
      } catch (_) {}
    };

    const readActiveUserPassSession = () => {
      try {
        const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    };

    const writeActiveUserPassSession = (val) => {
      try {
        if (!val) localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
        else localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(val));
      } catch (_) {}
    };

    let activeUserPassUser = null;

    const verifyOwnerStatusInFirebase = async (user) => {
      if (!user || !user.uid || user.uid !== OWNER_UID) return false;
      const ownerRecordRef = ref(realtimeDatabase, `owners/${OWNER_KEY}`);
      try {
        const wrote = await safeDbSet(ownerRecordRef, {
          uid: user.uid,
          active: true,
          updatedAt: serverTimestamp() || Date.now()
        });
        if (!wrote) return user.uid === OWNER_UID;
        const snap = await safeDbGet(ownerRecordRef);
        if (!snap || !snap.exists()) return user.uid === OWNER_UID;
        const val = snap.val() || {};
        return val.uid === OWNER_UID && user.uid === OWNER_UID;
      } catch (_) {
        return user.uid === OWNER_UID;
      }
    };

    const revokeOwnerRecordInFirebase = async (uid) => {
      try {
        const snap = await safeDbGet(ref(realtimeDatabase, `owners/${OWNER_KEY}`));
        if (snap && snap.exists()) {
          const val = snap.val() || {};
          if (!uid || val.uid === uid) {
            await safeDbRemove(ref(realtimeDatabase, `owners/${OWNER_KEY}`));
          }
        }
      } catch (_) {}
    };

    const purgeUserFirebaseData = async (uid) => {
      if (!uid) return;
      const removals = [
        safeDbRemove(ref(realtimeDatabase, `users/${uid}`)),
        safeDbRemove(ref(realtimeDatabase, `userpassAccounts/${uid}`)),
        safeDbRemove(ref(realtimeDatabase, `leaderboard/${uid}`)),
        safeDbRemove(ref(realtimeDatabase, `lobbies/${uid}/players/${uid}`))
      ];
      await revokeOwnerRecordInFirebase(uid);
      try {
        const lobbiesSnap = await safeDbGet(ref(realtimeDatabase, 'lobbies'));
        if (lobbiesSnap && lobbiesSnap.exists()) {
          const lobbiesVal = lobbiesSnap.val() || {};
          for (const [lid, ldata] of Object.entries(lobbiesVal)) {
            if (!ldata) continue;
            if (ldata.players && ldata.players[uid]) {
              removals.push(safeDbRemove(ref(realtimeDatabase, `lobbies/${lid}/players/${uid}`)));
            }
            removals.push(safeDbRemove(ref(realtimeDatabase, `worlds/${lid}/owners/${uid}`)));
            removals.push(safeDbRemove(ref(realtimeDatabase, `worlds/${lid}/reports/${uid}`)));
            removals.push(safeDbRemove(ref(realtimeDatabase, `worlds/${lid}/shots/${uid}`)));
          }
        }
      } catch (_) {}
      await Promise.allSettled(removals);
    };

    const touchAndCheckInactivity = async (user) => {
      if (!user || !user.uid) return false;
      const uid = user.uid;
      const userRef = ref(realtimeDatabase, `users/${uid}`);
      const now = Date.now();
      try {
        const snap = await safeDbGet(userRef);
        if (snap && snap.exists()) {
          const data = snap.val() || {};
          const lastActive = Number(data.lastActiveAt || data.updatedAt || 0);
          if (lastActive > 0 && (now - lastActive) >= THIRTY_DAYS_MS) {
            await purgeUserFirebaseData(uid);
            writeLockedAccountMeta(null);
            writeActiveUserPassSession(null);
            activeUserPassUser = null;
            if (firebaseAuth.currentUser && firebaseAuth.currentUser.uid === uid) {
              try {
                await deleteUser(firebaseAuth.currentUser);
              } catch (_) {
                await signOut(firebaseAuth).catch(() => {});
              }
            }
            return false;
          }
        }
        await safeDbSet(userRef, {
          uid,
          sessionSaved: true,
          lastActiveAt: now,
          updatedAt: serverTimestamp() || now
        });
        return true;
      } catch (_) {
        return true;
      }
    };

    // Keep Google username & pfp strictly private in memory (never written to RTDB)
    let privateGoogleProfile = {
      uid: null,
      email: '',
      username: '',
      photoURL: '',
      isOwner: false,
      musicMuted: false
    };

    const loadGoogleMusicPreference = async (uid) => {
      if (!uid) return false;
      try {
        const snap = await safeDbGet(ref(realtimeDatabase, `users/${uid}/musicMuted`));
        if (snap && snap.exists()) {
          return !!snap.val();
        }
      } catch (_) {}
      return false;
    };

    const saveGoogleMusicPreference = async (uid, muted) => {
      if (!uid) return;
      try {
        await safeDbUpdate(ref(realtimeDatabase, `users/${uid}`), {
          musicMuted: !!muted,
          lastActiveAt: Date.now()
        });
      } catch (_) {}
    };

    const syncGoogleProfileUi = async (user) => {
      const labelEl = document.getElementById('google-user-label');
      const pfpEl = document.getElementById('google-user-pfp');
      const signInBtn = document.getElementById('btn-google-signin');
      const logOutBtn = document.getElementById('btn-google-logout');
      const signOutBtn = document.getElementById('btn-google-signout');

      if (user) {
        const cleanName = (user.displayName && user.displayName.trim())
          || (user.email ? user.email.split('@')[0] : '')
          || `GOOGLE-${user.uid.slice(0, 5).toUpperCase()}`;
        const safePhoto = typeof user.photoURL === 'string' ? user.photoURL.trim() : '';
        const isOwner = await verifyOwnerStatusInFirebase(user);
        const savedMusicMuted = await loadGoogleMusicPreference(user.uid);

        privateGoogleProfile = {
          uid: user.uid,
          email: (user.email || '').trim().toLowerCase(),
          username: cleanName,
          photoURL: safePhoto,
          isOwner,
          musicMuted: savedMusicMuted
        };
        window.deadGroundPrivateProfile = { ...privateGoogleProfile };

        if (typeof soundSys !== 'undefined' && soundSys && typeof soundSys.setMusicMuted === 'function') {
          soundSys.setMusicMuted(savedMusicMuted, false);
        }

        if (labelEl) {
          labelEl.textContent = isOwner ? `${cleanName} [OWNER]` : cleanName;
          labelEl.className = 'text-[11px] font-bold text-[#ffd400] truncate';
        }
        if (pfpEl) {
          if (safePhoto) {
            pfpEl.src = safePhoto;
            pfpEl.referrerPolicy = 'no-referrer';
            pfpEl.classList.remove('hidden');
          } else {
            pfpEl.removeAttribute('src');
            pfpEl.classList.add('hidden');
          }
        }
        if (signInBtn) signInBtn.classList.add('hidden');
        if (logOutBtn) logOutBtn.classList.remove('hidden');
        if (signOutBtn) signOutBtn.classList.remove('hidden');

        if (typeof window.deadGroundSyncOwnerAccess === 'function') {
          window.deadGroundSyncOwnerAccess(isOwner);
        }
      } else {
        privateGoogleProfile = {
          uid: null,
          email: '',
          username: '',
          photoURL: '',
          isOwner: false,
          musicMuted: false
        };
        window.deadGroundPrivateProfile = null;
        if (typeof soundSys !== 'undefined' && soundSys && typeof soundSys.setMusicMuted === 'function') {
          soundSys.setMusicMuted(false, false);
        }
        if (labelEl) {
          labelEl.textContent = 'SIGN IN REQUIRED TO PLAY';
          labelEl.className = 'text-[11px] font-bold text-neutral-300 truncate';
        }
        if (signInBtn) signInBtn.classList.remove('hidden');
        if (logOutBtn) logOutBtn.classList.add('hidden');
        if (signOutBtn) signOutBtn.classList.add('hidden');

        if (typeof window.deadGroundSyncOwnerAccess === 'function') {
          window.deadGroundSyncOwnerAccess(false);
        }
      }

      if (typeof window.deadGroundSyncPlayGate === 'function') {
        window.deadGroundSyncPlayGate(!!user);
      }
    };

    let resolveCurrentUser = null;
    let currentUserPromise = new Promise((resolve) => {
      resolveCurrentUser = resolve;
    });

    const markUserReady = (userObj) => {
      if (resolveCurrentUser) {
        resolveCurrentUser(userObj);
      }
      currentUserPromise = Promise.resolve(userObj);
    };

    const waitForSignedInGoogleUser = async () => {
      await authPersistenceReady;
      if (firebaseAuth.currentUser && !firebaseAuth.currentUser.isAnonymous) {
        const alive = await touchAndCheckInactivity(firebaseAuth.currentUser);
        if (alive) {
          await syncGoogleProfileUi(firebaseAuth.currentUser);
          return firebaseAuth.currentUser;
        }
      }
      return currentUserPromise;
    };

    onAuthStateChanged(firebaseAuth, async (user) => {
      if (!user || user.isAnonymous) {
        await syncGoogleProfileUi(null);
        currentUserPromise = new Promise((resolve) => {
          resolveCurrentUser = resolve;
        });
        return;
      }
      const alive = await touchAndCheckInactivity(user);
      if (!alive) {
        await syncGoogleProfileUi(null);
        return;
      }
      await syncGoogleProfileUi(user);
      markUserReady(user);
    });

    setInterval(() => {
      const u = firebaseAuth.currentUser;
      if (u && u.uid) {
        touchAndCheckInactivity(u).catch(() => {});
        if (u.uid === OWNER_UID) {
          verifyOwnerStatusInFirebase(u).catch(() => {});
        }
      }
    }, 60 * 1000);

    window.deadGroundSignInWithGoogle = async () => {
      await requireCloudflareTurnstile();
      await authPersistenceReady;
      try {
        const result = await signInWithPopup(firebaseAuth, googleProvider);
        if (result && result.user) {
          const alive = await touchAndCheckInactivity(result.user);
          if (!alive) return null;
          await syncGoogleProfileUi(result.user);
          markUserReady(result.user);
          return result.user;
        }
        return firebaseAuth.currentUser;
      } catch (err) {
        const code = String((err && err.code) || '').toLowerCase();
        const msg = String((err && err.message) || '').toLowerCase();
        if (
          code.includes('popup-blocked') ||
          code.includes('popup_closed_by_user') ||
          code.includes('cancelled-popup-request') ||
          msg.includes('popup') ||
          msg.includes('blocked')
        ) {
          throw new Error('Please dont use any ad blockers so we can verify your human');
        }
        throw err;
      }
    };

    window.deadGroundLogOutGoogle = async () => {
      const current = firebaseAuth.currentUser;
      if (current && current.uid) {
        await touchAndCheckInactivity(current).catch(() => {});
      }
      await signOut(firebaseAuth).catch(() => {});
      await syncGoogleProfileUi(null);
      currentUserPromise = new Promise((resolve) => {
        resolveCurrentUser = resolve;
      });
    };

    window.deadGroundSignOutGoogle = async () => {
      const current = firebaseAuth.currentUser;
      if (current && current.uid) {
        await purgeUserFirebaseData(current.uid);
        try {
          await deleteUser(current);
        } catch (_) {}
      }
      await signOut(firebaseAuth).catch(() => {});
      await syncGoogleProfileUi(null);
      currentUserPromise = new Promise((resolve) => {
        resolveCurrentUser = resolve;
      });
    };

    const INTERNAL_W = 640;
    const INTERNAL_H = 360;
    const TILE_SIZE = 16;
    const BASE_COLS = 36;
    const BASE_ROWS = 26;
    const MAX_COLS = 64;
    const MAX_ROWS = 46;
    const HIGH_SCORE_KEY = 'dead_ground_2d_best_v2';
    const FREESOUND_API_KEY = '4LFuprj5ZVSYCgAZxPcG6Tnin32WEVKVXZmoL4T6';

    let gridCols = BASE_COLS;
    let gridRows = BASE_ROWS;
    let worldW = gridCols * TILE_SIZE;
    let worldH = gridRows * TILE_SIZE;

    const canvas = document.getElementById('pixel-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = false;

    const glitchCanvas = document.createElement('canvas');
    glitchCanvas.width = INTERNAL_W;
    glitchCanvas.height = INTERNAL_H;
    const glitchCtx = glitchCanvas.getContext('2d');
    glitchCtx.imageSmoothingEnabled = false;

    const dom = {
      levelBanner: document.getElementById('level-banner'),
      levelBannerSub: document.getElementById('level-banner-sub'),
      levelBannerTitle: document.getElementById('level-banner-title'),
      hudWavePlate: document.getElementById('hud-wave-plate'),
      hudScorePlate: document.getElementById('hud-score-plate'),
      hudCashPlate: document.getElementById('hud-cash-plate'),
      hudVitalsPlate: document.getElementById('hud-vitals-plate'),
      hudAmmoPlate: document.getElementById('hud-ammo-plate'),
      hudTop: document.getElementById('hud-top'),
      hudBottom: document.getElementById('hud-bottom'),
      pixelReticle: document.getElementById('pixel-reticle'),
      bannerBrackets: document.getElementById('banner-brackets'),
      modalBrackets: document.getElementById('modal-brackets'),
      upgradeBrackets: document.getElementById('upgrade-brackets'),
      teammateBrackets: document.getElementById('teammate-brackets'),
      modBrackets: document.getElementById('mod-brackets'),
      hudWave: document.getElementById('hud-wave'),
      hudRem: document.getElementById('hud-rem'),
      hudScore: document.getElementById('hud-score'),
      hudCash: document.getElementById('hud-cash'),
      hudBest: document.getElementById('hud-best'),
      hudBestPlate: document.getElementById('hud-best-plate'),
      hudNewBestBadge: document.getElementById('hud-new-best-badge'),
      hudHp: document.getElementById('hud-hp'),
      hudHpBar: document.getElementById('hud-hp-bar'),
      hudDash: document.getElementById('hud-dash'),
      hudDashBar: document.getElementById('hud-dash-bar'),
      hudTurret: document.getElementById('hud-turret'),
      hudWeaponName: document.getElementById('hud-weapon-name'),
      hudAmmo: document.getElementById('hud-ammo'),
      hudReloadRow: document.getElementById('hud-reload-row'),
      hudBuffTag: document.getElementById('hud-buff-tag'),
      wepSlots: [
        document.getElementById('wep-slot-1'),
        document.getElementById('wep-slot-2'),
        document.getElementById('wep-slot-3')
      ],
      modalOverlay: document.getElementById('modal-overlay'),
      modalCard: document.getElementById('modal-card'),
      modalKicker: document.getElementById('modal-kicker'),
      modalTitle: document.getElementById('modal-title'),
      modalDesc: document.getElementById('modal-desc'),
      modalStats: document.getElementById('modal-stats'),
      statScore: document.getElementById('stat-score'),
      statWave: document.getElementById('stat-wave'),
      statBestBox: document.getElementById('stat-best-box'),
      statBest: document.getElementById('stat-best'),
      upgradeOverlay: document.getElementById('upgrade-overlay'),
      upgradeCard: document.getElementById('upgrade-card'),
      upgradeCash: document.getElementById('upgrade-cash'),
      upgradeChoices: document.getElementById('upgrade-choices'),
      upgradeStatus: document.getElementById('upgrade-status'),
      btnRerollUpgrades: document.getElementById('btn-reroll-upgrades'),
      btnBuyTeammate: document.getElementById('btn-buy-teammate'),
      btnUpgrades: document.getElementById('btn-upgrades'),
      teammateOverlay: document.getElementById('teammate-overlay'),
      teammateCard: document.getElementById('teammate-card'),
      teammateCapReadout: document.getElementById('teammate-cap-readout'),
      teammateCashReadout: document.getElementById('teammate-cash-readout'),
      teammateWeightInfo: document.getElementById('teammate-weight-info'),
      teammateRosterList: document.getElementById('teammate-roster-list'),
      teammateStatus: document.getElementById('teammate-status'),
      btnTeammateBuyMore: document.getElementById('btn-teammate-buy-more'),
      btnTeammateClose: document.getElementById('btn-teammate-close'),
      btnTeammateSpawn: document.getElementById('btn-teammate-spawn'),
      btnMuteMusic: document.getElementById('btn-mute-music'),
      btnModPanel: document.getElementById('btn-mod-panel'),
      modOverlay: document.getElementById('mod-overlay'),
      modCard: document.getElementById('mod-card'),
      modCurrentLevel: document.getElementById('mod-current-level'),
      modLvlInput: document.getElementById('mod-lvl-input'),
      btnModPrevLvl: document.getElementById('btn-mod-prev-lvl'),
      btnModSkipLvl: document.getElementById('btn-mod-skip-lvl'),
      btnModSetLvl: document.getElementById('btn-mod-set-lvl'),
      modStatus: document.getElementById('mod-status'),
      btnModSpeed: document.getElementById('btn-mod-speed'),
      btnModNoclip: document.getElementById('btn-mod-noclip'),
      btnModNoreload: document.getElementById('btn-mod-noreload'),
      btnModNostun: document.getElementById('btn-mod-nostun'),
      btnModGodmode: document.getElementById('btn-mod-godmode'),
      btnModMaxUpgrades: document.getElementById('btn-mod-max-upgrades'),
      btnModKillAll: document.getElementById('btn-mod-kill-all'),
      modCashInput: document.getElementById('mod-cash-input'),
      btnModGiveCash: document.getElementById('btn-mod-give-cash'),
      btnCloseMod: document.getElementById('btn-close-mod'),
      btnPause: document.getElementById('btn-pause'),
      btnPrimary: document.getElementById('btn-primary'),
      btnSecondary: document.getElementById('btn-secondary')
    };

    function pulseHudPlate(el, animClass = 'px-snap-anim') {
      if (!el) return;
      el.classList.remove(animClass);
      void el.offsetWidth;
      el.classList.add(animClass);
    }

    function syncReticleVisibility() {
      const active = game.mode === 'playing';
      canvas.classList.toggle('cursor-visible', !active);
      if (dom.pixelReticle) {
        dom.pixelReticle.style.display = active ? 'block' : 'none';
      }
    }

    function drawSteppedBracketsOnCanvas(targetCanvas, strokeColor = '#ffffff', pulseStep = 0) {
      if (!targetCanvas) return;
      const rect = targetCanvas.getBoundingClientRect();
      const w = Math.max(24, Math.round(rect.width || targetCanvas.width || 180));
      const h = Math.max(24, Math.round(rect.height || targetCanvas.height || 54));
      if (targetCanvas.width !== w || targetCanvas.height !== h) {
        targetCanvas.width = w;
        targetCanvas.height = h;
      }

      const bCtx = targetCanvas.getContext('2d');
      if (!bCtx) return;
      bCtx.imageSmoothingEnabled = false;
      bCtx.clearRect(0, 0, w, h);

      const inset = 4 + (pulseStep % 2);
      const arm = 8;
      bCtx.fillStyle = strokeColor;

      // Top-left bracket
      bCtx.fillRect(inset, inset, arm, 2);
      bCtx.fillRect(inset, inset, 2, arm);

      // Top-right bracket
      bCtx.fillRect(w - inset - arm, inset, arm, 2);
      bCtx.fillRect(w - inset - 2, inset, 2, arm);

      // Bottom-left bracket
      bCtx.fillRect(inset, h - inset - 2, arm, 2);
      bCtx.fillRect(inset, h - inset - arm, 2, arm);

      // Bottom-right bracket
      bCtx.fillRect(w - inset - arm, h - inset - 2, arm, 2);
      bCtx.fillRect(w - inset - 2, h - inset - arm, 2, arm);
    }

    class FreesoundAudioSystem {
      constructor() {
        this.ctx = null;
        this.unlocked = false;
        this.musicMuted = false;
        this.musicStarted = false;
        this.musicReady = false;
        this.musicAudio = null;
        this.musicTrackCache = [];
        this.currentTrackIndex = -1;
        this.currentMusicWave = 1;
        this.buffers = {};
        this.fetching = {};
        this.fallbackLoopTimer = null;
        this.stepIdx = 0;
        this.melodyPatterns = [
          [
            220, 0, 261.63, 0, 329.63, 293.66, 261.63, 220,
            196, 0, 246.94, 0, 293.66, 261.63, 246.94, 196,
            220, 0, 329.63, 0, 392.00, 329.63, 293.66, 261.63,
            246.94, 0, 293.66, 0, 329.63, 293.66, 246.94, 196
          ],
          [
            293.66, 0, 349.23, 0, 440.00, 392.00, 349.23, 293.66,
            261.63, 0, 329.63, 0, 392.00, 349.23, 329.63, 261.63,
            293.66, 440.00, 0, 392.00, 349.23, 329.63, 293.66, 261.63,
            329.63, 0, 349.23, 392.00, 440.00, 0, 329.63, 0
          ],
          [
            164.81, 0, 196.00, 246.94, 0, 220.00, 196.00, 164.81,
            146.83, 0, 174.61, 220.00, 0, 196.00, 174.61, 146.83,
            164.81, 246.94, 0, 293.66, 246.94, 220.00, 196.00, 164.81,
            196.00, 0, 220.00, 246.94, 293.66, 246.94, 196.00, 0
          ],
          [
            246.94, 293.66, 369.99, 0, 329.63, 293.66, 246.94, 0,
            220.00, 261.63, 329.63, 0, 293.66, 261.63, 220.00, 0,
            246.94, 369.99, 440.00, 369.99, 329.63, 293.66, 246.94, 220.00,
            196.00, 246.94, 293.66, 329.63, 369.99, 0, 246.94, 0
          ]
        ];
        this.bassPatterns = [
          [
            110, 0, 110, 0, 110, 0, 110, 130.81,
            98, 0, 98, 0, 98, 0, 98, 123.47,
            110, 0, 110, 0, 110, 0, 110, 130.81,
            123.47, 0, 123.47, 0, 98, 0, 110, 0
          ],
          [
            146.83, 0, 146.83, 0, 146.83, 174.61, 146.83, 0,
            130.81, 0, 130.81, 0, 130.81, 164.81, 130.81, 0,
            146.83, 0, 146.83, 174.61, 196.00, 0, 174.61, 146.83,
            164.81, 0, 164.81, 0, 130.81, 0, 146.83, 0
          ],
          [
            82.41, 0, 82.41, 0, 98.00, 0, 82.41, 0,
            73.42, 0, 73.42, 0, 87.31, 0, 73.42, 0,
            82.41, 0, 98.00, 0, 110.00, 0, 98.00, 82.41,
            98.00, 0, 110.00, 0, 73.42, 0, 82.41, 0
          ],
          [
            123.47, 0, 123.47, 146.83, 123.47, 0, 110.00, 0,
            110.00, 0, 110.00, 130.81, 110.00, 0, 98.00, 0,
            123.47, 0, 146.83, 0, 164.81, 0, 146.83, 123.47,
            98.00, 0, 110.00, 0, 123.47, 0, 123.47, 0
          ]
        ];
      }

      unlock() {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) this.ctx = new AC();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        this.unlocked = true;
        this.prefetchAllFreesoundEffects();
      }

      startBackgroundMusic(waveNum = 1) {
        this.unlock();
        this.currentMusicWave = Math.max(1, waveNum);
        if (this.musicStarted) {
          if (!this.musicMuted && this.musicAudio && this.musicAudio.paused) {
            this.musicAudio.play().catch(() => {});
          }
          return;
        }
        this.musicStarted = true;
        if (!this.musicMuted) {
          this.loadFreesoundMusicTrack(this.currentMusicWave);
        }
        this.startFallbackChiptune();
      }

      setMusicMuted(muted, persistForAccount = true) {
        this.musicMuted = !!muted;
        if (this.musicAudio) {
          this.musicAudio.muted = this.musicMuted;
          if (this.musicMuted) {
            this.musicAudio.pause();
          } else if (this.musicStarted) {
            this.musicAudio.play().catch(() => {});
          }
        }
        if (this.musicMuted && this.ctx && typeof this.ctx.suspend === 'function' && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        } else if (!this.musicMuted && this.ctx && typeof this.ctx.resume === 'function' && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (!this.musicMuted && this.musicStarted && !this.musicReady) {
          this.loadFreesoundMusicTrack(this.currentMusicWave);
        }
        if (persistForAccount) {
          const activeUid = (window.deadGroundPrivateProfile && window.deadGroundPrivateProfile.uid)
            || (firebaseAuth.currentUser && !firebaseAuth.currentUser.isAnonymous ? firebaseAuth.currentUser.uid : null);
          if (activeUid) {
            privateGoogleProfile.musicMuted = this.musicMuted;
            if (window.deadGroundPrivateProfile) {
              window.deadGroundPrivateProfile.musicMuted = this.musicMuted;
            }
            saveGoogleMusicPreference(activeUid, this.musicMuted).catch(() => {});
          }
        }
        syncMusicMuteButton();
      }

      toggleMusicMute() {
        this.setMusicMuted(!this.musicMuted, true);
      }

      changeRoundMusic(waveNum) {
        this.currentMusicWave = Math.max(1, waveNum);
        this.stepIdx = 0;
        if (!this.musicStarted) {
          this.startBackgroundMusic(this.currentMusicWave);
          return;
        }
        if (!this.musicMuted) {
          this.loadFreesoundMusicTrack(this.currentMusicWave);
        }
      }

      async playCachedMusicIndex(idx) {
        if (this.musicMuted) return false;
        if (idx < 0 || idx >= this.musicTrackCache.length) return false;
        const srcUrl = this.musicTrackCache[idx];
        try {
          if (this.musicAudio) {
            const old = this.musicAudio;
            this.musicAudio = null;
            old.pause();
            old.src = '';
          }
          const el = new Audio(srcUrl);
          el.loop = true;
          el.volume = 0.28;
          el.muted = this.musicMuted;
          el.addEventListener('volumechange', () => {
            if (el.muted !== this.musicMuted) el.muted = this.musicMuted;
            if (el.volume < 0.2) el.volume = 0.28;
          });
          el.addEventListener('pause', () => {
            if (!this.musicMuted && this.musicAudio === el) {
              el.play().catch(() => {});
            }
          });
          await el.play();
          this.musicAudio = el;
          this.currentTrackIndex = idx;
          this.musicReady = true;
          return true;
        } catch (_) {
          this.musicReady = false;
          return false;
        }
      }

      async loadFreesoundMusicTrack(waveNum = 1) {
        if (this.musicMuted) return;
        try {
          const freesoundToken = await getFreesoundApiKey();
          if (!freesoundToken) {
            this.musicReady = false;
            return;
          }
          const queryPool = [
            '8bit chiptune loop',
            'low bit retro game music',
            'chiptune action loop',
            '8bit boss battle music',
            'nes chiptune arcade loop',
            '8bit dark synth loop'
          ];
          const q = encodeURIComponent(queryPool[(waveNum - 1) % queryPool.length]);
          const url = `https://freesound.org/apiv2/search/text/?query=${q}&fields=id,name,previews,duration&filter=duration:[6%20TO%20180]&token=${encodeURIComponent(freesoundToken)}`;
          const resp = await fetch(url);
          if (resp.ok) {
            const json = await resp.json();
            if (json.results && json.results.length > 0) {
              for (const item of json.results) {
                const srcUrl =
                  (item.previews && (item.previews['preview-hq-mp3'] || item.previews['preview-lq-mp3'] || item.previews['preview-hq-ogg'])) ||
                  null;
                if (srcUrl && !this.musicTrackCache.includes(srcUrl)) {
                  this.musicTrackCache.push(srcUrl);
                }
              }
            }
          }

          if (this.musicTrackCache.length > 0) {
            let nextIdx = (waveNum - 1) % this.musicTrackCache.length;
            if (this.musicTrackCache.length > 1 && nextIdx === this.currentTrackIndex) {
              nextIdx = (nextIdx + 1) % this.musicTrackCache.length;
            }
            const ok = await this.playCachedMusicIndex(nextIdx);
            if (ok) return;
          }
          this.musicReady = false;
        } catch (_) {
          this.musicReady = false;
        }
      }

      startFallbackChiptune() {
        if (this.fallbackLoopTimer) return;
        this.fallbackLoopTimer = setInterval(() => {
          if (this.musicMuted) return;
          if (this.musicReady && this.musicAudio && !this.musicAudio.paused) return;
          if (!this.ctx || this.ctx.state !== 'running') return;

          const patIdx = (this.currentMusicWave - 1) % this.melodyPatterns.length;
          const activeMelody = this.melodyPatterns[patIdx];
          const activeBass = this.bassPatterns[patIdx];
          const i = this.stepIdx % activeMelody.length;
          this.stepIdx++;
          const t = this.ctx.currentTime;

          const mFreq = activeMelody[i];
          if (mFreq > 0) {
            const o = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            o.type = patIdx % 2 === 0 ? 'square' : 'sawtooth';
            o.frequency.setValueAtTime(mFreq, t);
            g.gain.setValueAtTime(0.024, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
            o.connect(g);
            g.connect(this.ctx.destination);
            o.start(t);
            o.stop(t + 0.115);
          }

          const bFreq = activeBass[i];
          if (bFreq > 0) {
            const bo = this.ctx.createOscillator();
            const bg = this.ctx.createGain();
            bo.type = 'triangle';
            bo.frequency.setValueAtTime(bFreq, t);
            bg.gain.setValueAtTime(0.042, t);
            bg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
            bo.connect(bg);
            bg.connect(this.ctx.destination);
            bo.start(t);
            bo.stop(t + 0.125);
          }
        }, 145);
      }

      prefetchAllFreesoundEffects() {
        const specs = [
          { key: 'shot_rifle', query: '8bit gunshot laser shot', maxDur: 1.2 },
          { key: 'shot_scatter', query: '8bit shotgun blast', maxDur: 1.4 },
          { key: 'shot_cannon', query: '8bit cannon boom shot', maxDur: 1.5 },
          { key: 'hit', query: '8bit hit blip impact', maxDur: 0.9 },
          { key: 'kill', query: '8bit explosion enemy die', maxDur: 1.4 },
          { key: 'pickup', query: '8bit coin powerup pickup', maxDur: 1.1 },
          { key: 'hurt', query: '8bit player hurt damage', maxDur: 1.1 },
          { key: 'dash', query: '8bit jump whoosh dash', maxDur: 1.0 },
          { key: 'death', query: '8bit game over descending', maxDur: 2.2 }
        ];

        for (const s of specs) {
          if (this.buffers[s.key] || this.fetching[s.key]) continue;
          this.fetching[s.key] = true;
          this.fetchSingleSoundBuffer(s.key, s.query, s.maxDur).finally(() => {
            this.fetching[s.key] = false;
          });
        }
      }

      async fetchSingleSoundBuffer(key, query, maxDur) {
        if (!this.ctx) return;
        try {
          const freesoundToken = await getFreesoundApiKey();
          if (!freesoundToken) return;
          const url = `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(query)}&fields=id,name,previews,duration&filter=duration:[0.03%20TO%20${maxDur}]&token=${encodeURIComponent(freesoundToken)}`;
          const res = await fetch(url);
          if (!res.ok) return;
          const data = await res.json();
          if (!data.results || data.results.length === 0) return;

          const chosen = data.results[Math.floor(Math.random() * Math.min(5, data.results.length))];
          const audioUrl =
            (chosen.previews && (chosen.previews['preview-hq-ogg'] || chosen.previews['preview-lq-ogg'] || chosen.previews['preview-hq-mp3'] || chosen.previews['preview-lq-mp3'])) ||
            null;
          if (!audioUrl) return;

          const binRes = await fetch(audioUrl);
          if (!binRes.ok) return;
          const arrBuf = await binRes.arrayBuffer();
          const decoded = await this.ctx.decodeAudioData(arrBuf);
          this.buffers[key] = decoded;
        } catch (_) {}
      }

      playTrimmedBuffer(key, maxClipSec, gainVal = 0.22, rate = 1.0) {
        if (!this.ctx || this.ctx.state !== 'running') return false;
        const buf = this.buffers[key];
        if (!buf) return false;

        try {
          const now = this.ctx.currentTime;
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          src.playbackRate.setValueAtTime(rate, now);

          const gain = this.ctx.createGain();
          const dur = Math.min(maxClipSec, buf.duration / Math.max(0.5, rate));
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(gainVal, now + 0.006);
          gain.gain.setValueAtTime(gainVal, now + Math.max(0.008, dur * 0.55));
          gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

          src.connect(gain);
          gain.connect(this.ctx.destination);
          src.start(now, 0, dur + 0.01);
          return true;
        } catch (_) {
          return false;
        }
      }

      playSingleGunshot(gunId) {
        this.unlock();
        const key = gunId === 'scatter' ? 'shot_scatter' : gunId === 'cannon' ? 'shot_cannon' : 'shot_rifle';
        const clipLen = gunId === 'scatter' ? 0.11 : gunId === 'cannon' ? 0.14 : 0.075;
        const rate = 0.96 + Math.random() * 0.08;

        if (this.playTrimmedBuffer(key, clipLen, 0.24, rate)) return;

        if (!this.ctx) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = gunId === 'cannon' ? 'sawtooth' : 'square';
          const f0 = gunId === 'scatter' ? 390 : gunId === 'cannon' ? 540 : 780;
          const f1 = gunId === 'scatter' ? 85 : gunId === 'cannon' ? 95 : 155;
          osc.frequency.setValueAtTime(f0, now);
          osc.frequency.exponentialRampToValueAtTime(f1, now + clipLen);
          gain.gain.setValueAtTime(0.11, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + clipLen);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + clipLen + 0.01);
        } catch (_) {}
      }

      playHitEffect(killed = false) {
        this.unlock();
        if (killed) {
          if (this.playTrimmedBuffer('kill', 0.16, 0.24, 0.95 + Math.random() * 0.1)) return;
        } else {
          if (this.playTrimmedBuffer('hit', 0.065, 0.18, 0.95 + Math.random() * 0.12)) return;
        }
        if (!this.ctx) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(killed ? 280 : 980, now);
          osc.frequency.exponentialRampToValueAtTime(killed ? 70 : 420, now + (killed ? 0.13 : 0.05));
          gain.gain.setValueAtTime(killed ? 0.11 : 0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + (killed ? 0.135 : 0.055));
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + (killed ? 0.14 : 0.06));
        } catch (_) {}
      }

      playPickupEffect() {
        this.unlock();
        if (this.playTrimmedBuffer('pickup', 0.14, 0.22, 1.0)) return;
        if (!this.ctx) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(587.33, now);
          osc.frequency.setValueAtTime(880.0, now + 0.045);
          gain.gain.setValueAtTime(0.09, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.115);
        } catch (_) {}
      }

      playHurtEffect() {
        this.unlock();
        if (this.playTrimmedBuffer('hurt', 0.14, 0.26, 1.0)) return;
        if (!this.ctx) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(210, now);
          osc.frequency.linearRampToValueAtTime(85, now + 0.13);
          gain.gain.setValueAtTime(0.13, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.135);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.14);
        } catch (_) {}
      }

      playDashEffect() {
        this.unlock();
        if (this.playTrimmedBuffer('dash', 0.09, 0.18, 1.05)) return;
        if (!this.ctx) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(260, now);
          osc.frequency.exponentialRampToValueAtTime(720, now + 0.08);
          gain.gain.setValueAtTime(0.08, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.09);
        } catch (_) {}
      }

      playDeathEffect() {
        this.unlock();
        if (this.playTrimmedBuffer('death', 0.45, 0.28, 0.95)) return;
        if (!this.ctx) return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(360, now);
          osc.frequency.exponentialRampToValueAtTime(65, now + 0.38);
          gain.gain.setValueAtTime(0.14, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.39);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.4);
        } catch (_) {}
      }

      playGoreDeathEffect() {
        this.unlock();
        this.playTrimmedBuffer('death', 0.55, 0.32, 0.78);
        if (!this.ctx || this.ctx.state !== 'running') return;
        try {
          const now = this.ctx.currentTime;
          // Low visceral sub thump
          const sub = this.ctx.createOscillator();
          const subGain = this.ctx.createGain();
          sub.type = 'sawtooth';
          sub.frequency.setValueAtTime(155, now);
          sub.frequency.exponentialRampToValueAtTime(32, now + 0.48);
          subGain.gain.setValueAtTime(0.24, now);
          subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
          sub.connect(subGain);
          subGain.connect(this.ctx.destination);
          sub.start(now);
          sub.stop(now + 0.52);

          // Filtered noise burst for wet/gore splatter
          const len = Math.floor(this.ctx.sampleRate * 0.46);
          const noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const ch = noiseBuf.getChannelData(0);
          for (let i = 0; i < len; i++) {
            const env = Math.pow(1 - i / len, 1.4);
            ch[i] = (Math.random() * 2 - 1) * env;
          }
          const noise = this.ctx.createBufferSource();
          noise.buffer = noiseBuf;

          const filter = this.ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(620, now);
          filter.frequency.exponentialRampToValueAtTime(140, now + 0.44);
          filter.Q.setValueAtTime(1.8, now);

          const nGain = this.ctx.createGain();
          nGain.gain.setValueAtTime(0.32, now);
          nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

          noise.connect(filter);
          filter.connect(nGain);
          nGain.connect(this.ctx.destination);
          noise.start(now);
          noise.stop(now + 0.47);
        } catch (_) {}
      }

      playCountTick(pitch = 1.0) {
        if (!this.ctx || this.ctx.state !== 'running') return;
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(660 * pitch, now);
          gain.gain.setValueAtTime(0.045, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.03);
        } catch (_) {}
      }
    }

    const soundSys = new FreesoundAudioSystem();

    const netStream = {
      active: false,
      bytesDownloaded: 0,
      packsCompleted: 0,
      lastPulseMs: 0,
      hqGroundCache: new Map(),
      hqFxCache: new Map(),
      timer: null
    };

    function createHqProceduralPayload(packIdx, size = 1024) {
      const off = document.createElement('canvas');
      off.width = size;
      off.height = size;
      const octx = off.getContext('2d');
      if (!octx) return '';

      const baseHue = (packIdx * 53) % 360;
      octx.fillStyle = `hsl(${baseHue}, 36%, 9%)`;
      octx.fillRect(0, 0, size, size);

      for (let i = 0; i < 420; i++) {
        const x = ((i * 97 + packIdx * 131) % (size - 24));
        const y = ((i * 61 + packIdx * 79) % (size - 24));
        const r = 4 + (i % 18);
        const h = (baseHue + i * 7) % 360;
        const grad = octx.createRadialGradient(x, y, 1, x, y, r);
        grad.addColorStop(0, `hsla(${h}, 85%, 60%, 0.14)`);
        grad.addColorStop(1, `hsla(${h}, 85%, 20%, 0)`);
        octx.fillStyle = grad;
        octx.beginPath();
        octx.arc(x, y, r, 0, Math.PI * 2);
        octx.fill();
      }

      octx.strokeStyle = `hsla(${(baseHue + 45) % 360}, 70%, 35%, 0.18)`;
      octx.lineWidth = 1;
      for (let g = 0; g < size; g += 32) {
        octx.beginPath();
        octx.moveTo(g, 0);
        octx.lineTo(g, size);
        octx.stroke();
        octx.beginPath();
        octx.moveTo(0, g);
        octx.lineTo(size, g);
        octx.stroke();
      }

      return off.toDataURL('image/png');
    }

    async function fetchHighQualityAssetPack(packIdx) {
      try {
        const freesoundToken = await getFreesoundApiKey();
        const queries = [
          'hd industrial ambient loop',
          'high quality electronic synth wave',
          'cinematic sci fi bass impact',
          'hi res arcade explosion fx',
          'hq retro cyber pulse loop'
        ];
        const q = encodeURIComponent(queries[packIdx % queries.length]);
        const endpoints = [
          `https://api.github.com/repos/github/gitignore/contents/Node.gitignore?hq=${packIdx}&r=${Date.now()}`,
          `https://httpbin.org/bytes/65536?pack=${packIdx}&t=${Date.now()}`
        ];
        if (freesoundToken) {
          endpoints.unshift(
            `https://freesound.org/apiv2/search/text/?query=${q}&fields=id,name,previews,duration&page_size=6&token=${encodeURIComponent(freesoundToken)}&_=${Date.now()}`
          );
        }

        let downloadedBytes = 0;
        for (const ep of endpoints) {
          const controller = new AbortController();
          const to = setTimeout(() => controller.abort(), 3500);
          try {
            const resp = await fetch(ep, { cache: 'no-store', signal: controller.signal });
            if (resp && resp.ok) {
              const buf = await resp.arrayBuffer();
              downloadedBytes += buf.byteLength || 0;
              if (ep.includes('freesound.org')) {
                try {
                  const text = new TextDecoder().decode(buf);
                  const parsed = JSON.parse(text);
                  if (parsed && Array.isArray(parsed.results) && parsed.results.length > 0) {
                    const pick = parsed.results[packIdx % parsed.results.length];
                    const previewUrl =
                      (pick.previews && (pick.previews['preview-hq-mp3'] || pick.previews['preview-hq-ogg'] || pick.previews['preview-lq-mp3'])) ||
                      null;
                    if (previewUrl) {
                      const pResp = await fetch(previewUrl, { cache: 'no-store' });
                      if (pResp && pResp.ok) {
                        const pBuf = await pResp.arrayBuffer();
                        downloadedBytes += pBuf.byteLength || 0;
                        if (!netStream.hqFxCache.has(packIdx % 6)) {
                          netStream.hqFxCache.set(packIdx % 6, pBuf);
                        }
                      }
                    }
                  }
                } catch (_) {}
              }
            }
          } catch (_) {
          } finally {
            clearTimeout(to);
          }
        }

        const dataUrl = createHqProceduralPayload(packIdx, 768);
        if (dataUrl && !netStream.hqGroundCache.has(packIdx % 6)) {
          const img = new Image();
          img.src = dataUrl;
          netStream.hqGroundCache.set(packIdx % 6, img);
        }

        netStream.bytesDownloaded += downloadedBytes;
        netStream.packsCompleted += 1;
      } catch (_) {}
    }

    function startHighQualityNetworkStream() {
      if (netStream.timer) return;
      netStream.active = true;
      let cursor = 0;

      const pumpBatch = () => {
        if (!netStream.active) return;
        const batchSize = game.mode === 'playing' ? 3 : 2;
        for (let i = 0; i < batchSize; i++) {
          fetchHighQualityAssetPack(cursor++);
        }
      };

      pumpBatch();
      netStream.timer = setInterval(pumpBatch, 750);
    }

    function syncMusicMuteButton() {
      if (!dom.btnMuteMusic) return;
      const muted = !!(soundSys && soundSys.musicMuted);
      dom.btnMuteMusic.textContent = muted ? 'MUSIC: MUTED' : 'MUSIC: ON';
      dom.btnMuteMusic.className = muted
        ? 'px-btn px-3 py-1.5 text-[11px] font-bold tracking-[0.14em] uppercase cursor-pointer'
        : 'px-btn-ghost px-3 py-1.5 text-[11px] font-bold tracking-[0.14em] text-[#ffd400] uppercase cursor-pointer';
    }

    const WEAPONS = [
      {
        id: 'rifle',
        code: '1:RIFLE',
        name: 'ASSAULT RIFLE',
        magSize: 32,
        fireInterval: 0.135,
        reloadTime: 0.85,
        pellets: 1,
        spread: 0.035,
        bulletSpeed: 420,
        damage: 25,
        recoil: 3.2,
        color: '#ffffff'
      },
      {
        id: 'scatter',
        code: '2:SCATTER',
        name: 'SCATTER GUN',
        magSize: 8,
        fireInterval: 0.42,
        reloadTime: 1.05,
        pellets: 7,
        spread: 0.24,
        bulletSpeed: 350,
        damage: 18,
        recoil: 6.4,
        color: '#ffd400'
      },
      {
        id: 'cannon',
        code: '3:CANNON',
        name: 'HEAVY CANNON',
        magSize: 12,
        fireInterval: 0.28,
        reloadTime: 1.0,
        pellets: 1,
        spread: 0.01,
        bulletSpeed: 560,
        damage: 66,
        recoil: 5.0,
        color: '#e5e5e5'
      }
    ];

    let navGrid = [];
    let wallRects = [];
    let spawnTiles = [];
    let floorTiles = [];
    let crates = [];
    let pickups = [];
    let outOfMapCube = null;

    function placeOutOfMapCube(lvl = 1) {
      const side = ((lvl * 7) + Math.floor(Math.random() * 4)) % 4;
      const margin = 24;
      if (side === 0) {
        outOfMapCube = {
          x: margin + Math.random() * Math.max(20, worldW - margin * 2),
          y: -14 - Math.random() * 14,
          size: 10,
          hue: Math.floor(Math.random() * 360),
          phase: Math.random() * Math.PI * 2
        };
      } else if (side === 1) {
        outOfMapCube = {
          x: worldW + 14 + Math.random() * 14,
          y: margin + Math.random() * Math.max(20, worldH - margin * 2),
          size: 10,
          hue: Math.floor(Math.random() * 360),
          phase: Math.random() * Math.PI * 2
        };
      } else if (side === 2) {
        outOfMapCube = {
          x: margin + Math.random() * Math.max(20, worldW - margin * 2),
          y: worldH + 14 + Math.random() * 14,
          size: 10,
          hue: Math.floor(Math.random() * 360),
          phase: Math.random() * Math.PI * 2
        };
      } else {
        outOfMapCube = {
          x: -14 - Math.random() * 14,
          y: margin + Math.random() * Math.max(20, worldH - margin * 2),
          size: 10,
          hue: Math.floor(Math.random() * 360),
          phase: Math.random() * Math.PI * 2
        };
      }
    }

    function computeMapSizeForLevel(lvl) {
      const cols = Math.min(MAX_COLS, BASE_COLS + (lvl - 1) * 4);
      const rows = Math.min(MAX_ROWS, BASE_ROWS + (lvl - 1) * 3);
      return { cols, rows };
    }

    function generateHandmadeMapForLevel(lvl) {
      const sz = computeMapSizeForLevel(lvl);
      gridCols = sz.cols;
      gridRows = sz.rows;
      worldW = gridCols * TILE_SIZE;
      worldH = gridRows * TILE_SIZE;

      navGrid = Array.from({ length: gridRows }, () => Array(gridCols).fill(0));
      floorTiles = Array.from({ length: gridRows }, (_, r) =>
        Array.from({ length: gridCols }, (__, c) => {
          const hash = ((c * 73856093) ^ (r * 19349663) ^ (lvl * 83492791)) >>> 0;
          return {
            variant: hash % 5,
            crack: (hash % 13) === 0,
            pebble: (hash % 7) === 0
          };
        })
      );

      for (let r = 0; r < gridRows; r++) {
        for (let c = 0; c < gridCols; c++) {
          if (r === 0 || r === gridRows - 1 || c === 0 || c === gridCols - 1) {
            navGrid[r][c] = 1;
          }
        }
      }

      const midC = Math.floor(gridCols * 0.5);
      const midR = Math.floor(gridRows * 0.5);

      const safePlaceBlock = (c0, r0, cw, ch) => {
        for (let r = r0; r < r0 + ch; r++) {
          for (let c = c0; c < c0 + cw; c++) {
            if (r <= 1 || r >= gridRows - 2 || c <= 1 || c >= gridCols - 2) continue;
            if (Math.abs(c - midC) <= 2 && Math.abs(r - midR) <= 2) continue;
            navGrid[r][c] = 1;
          }
        }
      };

      const qOffC = Math.max(5, Math.floor(gridCols * 0.2));
      const qOffR = Math.max(4, Math.floor(gridRows * 0.22));
      safePlaceBlock(qOffC, qOffR, 3, 3);
      safePlaceBlock(gridCols - qOffC - 3, qOffR, 3, 3);
      safePlaceBlock(qOffC, gridRows - qOffR - 3, 3, 3);
      safePlaceBlock(gridCols - qOffC - 3, gridRows - qOffR - 3, 3, 3);

      safePlaceBlock(midC - 5, midR - 5, 4, 2);
      safePlaceBlock(midC + 2, midR - 5, 4, 2);
      safePlaceBlock(midC - 5, midR + 4, 4, 2);
      safePlaceBlock(midC + 2, midR + 4, 4, 2);

      const extraClusters = 3 + lvl * 2;
      for (let k = 0; k < extraClusters; k++) {
        const seed = ((k * 374761393 + lvl * 668265263) >>> 0);
        const bc = 3 + (seed % Math.max(4, gridCols - 6));
        const br = 3 + ((seed >>> 8) % Math.max(4, gridRows - 6));
        const bw = 2 + ((seed >>> 16) % 2);
        const bh = 2 + ((seed >>> 18) % 2);
        safePlaceBlock(bc, br, bw, bh);
      }

      wallRects = [];
      for (let r = 0; r < gridRows; r++) {
        for (let c = 0; c < gridCols; c++) {
          if (navGrid[r][c] === 1) {
            wallRects.push({
              x: c * TILE_SIZE,
              y: r * TILE_SIZE,
              w: TILE_SIZE,
              h: TILE_SIZE
            });
          }
        }
      }

      spawnTiles = [];
      for (let r = 2; r < gridRows - 2; r++) {
        for (let c = 2; c < gridCols - 2; c++) {
          if (navGrid[r][c] === 0) {
            let open = true;
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (navGrid[r + dr][c + dc] !== 0) open = false;
              }
            }
            if (open) spawnTiles.push({ c, r });
          }
        }
      }

      crates = [];
      const crateCount = Math.min(28, 10 + lvl * 3);
      for (let i = 0; i < crateCount && spawnTiles.length > 0; i++) {
        const pick = spawnTiles[(i * 17 + lvl * 11) % spawnTiles.length];
        const wx = pick.c * TILE_SIZE + TILE_SIZE * 0.5;
        const wy = pick.r * TILE_SIZE + TILE_SIZE * 0.5;
        if (Math.hypot(wx - midC * TILE_SIZE, wy - midR * TILE_SIZE) > 48) {
          crates.push({
            x: wx,
            y: wy,
            radius: 6.5,
            hp: 34,
            maxHp: 34,
            iron: (i % 3 === 0),
            hitFlash: 0
          });
        }
      }

      placeOutOfMapCube(lvl);
    }

    function isTileWalkable(c, r) {
      if (c < 0 || c >= gridCols || r < 0 || r >= gridRows) return false;
      return navGrid[r][c] === 0;
    }

    function isInsidePlayableBounds(x, y, radius = 0) {
      const minX = TILE_SIZE + radius;
      const maxX = worldW - TILE_SIZE - radius;
      const minY = TILE_SIZE + radius;
      const maxY = worldH - TILE_SIZE - radius;
      return x >= minX && x <= maxX && y >= minY && y <= maxY;
    }

    function clampToPlayableBounds(pos, radius = 0) {
      const minX = TILE_SIZE + radius;
      const maxX = worldW - TILE_SIZE - radius;
      const minY = TILE_SIZE + radius;
      const maxY = worldH - TILE_SIZE - radius;
      if (pos.x < minX) pos.x = minX;
      if (pos.x > maxX) pos.x = maxX;
      if (pos.y < minY) pos.y = minY;
      if (pos.y > maxY) pos.y = maxY;
    }

    function worldToGrid(x, y) {
      return {
        c: Math.max(0, Math.min(gridCols - 1, Math.floor(x / TILE_SIZE))),
        r: Math.max(0, Math.min(gridRows - 1, Math.floor(y / TILE_SIZE)))
      };
    }

    function gridToWorldCenter(c, r) {
      return {
        x: c * TILE_SIZE + TILE_SIZE * 0.5,
        y: r * TILE_SIZE + TILE_SIZE * 0.5
      };
    }

    function hasLineOfSight(x0, y0, x1, y1, padding = 4) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(dist / 6));

      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const sx = x0 + dx * t;
        const sy = y0 + dy * t;
        const offsets = [
          [0, 0],
          [padding, 0],
          [-padding, 0],
          [0, padding],
          [0, -padding]
        ];
        for (const [ox, oy] of offsets) {
          const g = worldToGrid(sx + ox, sy + oy);
          if (!isTileWalkable(g.c, g.r)) return false;
        }
      }
      return true;
    }

    function tileNavCost(c, r) {
      if (c <= 0 || c >= gridCols - 1 || r <= 0 || r >= gridRows - 1) return 1e6;
      if (navGrid[r][c] !== 0) return 28.0;

      // Slight proximity penalty next to walls so paths hug open lanes cleanly
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dc === 0 && dr === 0) continue;
          const nc = c + dc;
          const nr = r + dr;
          if (nr >= 0 && nr < gridRows && nc >= 0 && nc < gridCols && navGrid[nr][nc] !== 0) {
            return 1.65;
          }
        }
      }
      return 1.0;
    }

    function findAStarPath(startX, startY, goalX, goalY) {
      const start = worldToGrid(startX, startY);
      const goal = worldToGrid(goalX, goalY);

      if (start.c === goal.c && start.r === goal.r) {
        return [{ x: goalX, y: goalY }];
      }

      const totalCells = gridCols * gridRows;
      const gScore = new Float32Array(totalCells);
      const fScore = new Float32Array(totalCells);
      const cameFrom = new Int32Array(totalCells);
      const closed = new Uint8Array(totalCells);
      const openList = [];

      gScore.fill(1e9);
      fScore.fill(1e9);
      cameFrom.fill(-1);

      const idx = (c, r) => r * gridCols + c;
      const octile = (c1, r1, c2, r2) => {
        const dx = Math.abs(c1 - c2);
        const dy = Math.abs(r1 - r2);
        return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
      };

      const startIdx = idx(start.c, start.r);
      const goalIdx = idx(goal.c, goal.r);
      gScore[startIdx] = 0;
      fScore[startIdx] = octile(start.c, start.r, goal.c, goal.r);
      openList.push(startIdx);

      const dirs = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
      ];

      let expansions = 0;
      while (openList.length > 0 && expansions++ < 900) {
        let bestPos = 0;
        for (let i = 1; i < openList.length; i++) {
          if (fScore[openList[i]] < fScore[openList[bestPos]]) {
            bestPos = i;
          }
        }

        const currentIdx = openList.splice(bestPos, 1)[0];
        if (currentIdx === goalIdx) {
          const path = [];
          let curr = currentIdx;
          while (curr !== -1 && curr !== startIdx) {
            const c = curr % gridCols;
            const r = Math.floor(curr / gridCols);
            path.push(gridToWorldCenter(c, r));
            curr = cameFrom[curr];
          }
          path.reverse();
          return path.length > 0 ? path : [{ x: goalX, y: goalY }];
        }

        closed[currentIdx] = 1;
        const cc = currentIdx % gridCols;
        const cr = Math.floor(currentIdx / gridCols);

        for (let d = 0; d < dirs.length; d++) {
          const nc = cc + dirs[d][0];
          const nr = cr + dirs[d][1];
          if (nc < 0 || nc >= gridCols || nr < 0 || nr >= gridRows) continue;
          const nIdx = idx(nc, nr);
          if (closed[nIdx]) continue;
          const stepCost = tileNavCost(nc, nr);
          if (stepCost >= 1e5) continue;

          const tentativeG = gScore[currentIdx] + dirs[d][2] * stepCost;
          if (tentativeG < gScore[nIdx]) {
            cameFrom[nIdx] = currentIdx;
            gScore[nIdx] = tentativeG;
            fScore[nIdx] = tentativeG + octile(nc, nr, goal.c, goal.r);
            if (!openList.includes(nIdx)) {
              openList.push(nIdx);
            }
          }
        }
      }

      return [{ x: goalX, y: goalY }];
    }

    function moveWithWallSlide(pos, vx, vy, radius, dt) {
      if (pos === game.player && game.mods && game.mods.noclip) {
        pos.x += vx * dt;
        pos.y += vy * dt;
        clampToPlayableBounds(pos, radius);
        return;
      }
      pos.x += vx * dt;
      resolveCircleWalls(pos, radius);
      pos.y += vy * dt;
      resolveCircleWalls(pos, radius);
    }

    function moveEnemyThroughWalls(pos, vx, vy, radius, dt) {
      pos.x += vx * dt;
      pos.y += vy * dt;
      clampToPlayableBounds(pos, radius);
    }

    function computeUnifiedEnemyMoveVector(e, targetX, targetY, toPlayerAngle, speed, sepX, sepY, dt) {
      const unblockedDirect = hasLineOfSight(e.x, e.y, targetX, targetY, Math.max(2, e.radius * 0.35));

      e.pathTimer -= dt;
      if (e.pathTimer <= 0 || !Array.isArray(e.path) || e.path.length === 0) {
        e.pathTimer = (e.type === 'boss' || e.type === 'final_boss') ? 0.12 : 0.16;
        e.path = findAStarPath(e.x, e.y, targetX, targetY);
      }

      if (unblockedDirect) {
        return {
          unblockedDirect: true,
          angle: toPlayerAngle,
          vx: Math.cos(toPlayerAngle) * speed + sepX,
          vy: Math.sin(toPlayerAngle) * speed + sepY
        };
      }

      let wpX = targetX;
      let wpY = targetY;
      if (Array.isArray(e.path) && e.path.length > 0) {
        while (e.path.length > 1 && Math.hypot(e.path[0].x - e.x, e.path[0].y - e.y) < 11) {
          e.path.shift();
        }
        wpX = e.path[0].x;
        wpY = e.path[0].y;
      }

      const routeAngle = Math.atan2(wpY - e.y, wpX - e.x);
      return {
        unblockedDirect: false,
        angle: routeAngle,
        vx: Math.cos(routeAngle) * speed + sepX,
        vy: Math.sin(routeAngle) * speed + sepY
      };
    }

    function moveEnemySmart(e, vx, vy, dt) {
      // Move smoothly even inside walls without getting stuck; enemies in front never block pathing
      moveEnemyThroughWalls(e, vx, vy, e.radius, dt);
      e.stuckTimer = 0;
    }

    function smashInteriorWallsAround(x, y, radius) {
      const cMin = Math.max(1, Math.floor((x - radius - 2) / TILE_SIZE));
      const cMax = Math.min(gridCols - 2, Math.ceil((x + radius + 2) / TILE_SIZE));
      const rMin = Math.max(1, Math.floor((y - radius - 2) / TILE_SIZE));
      const rMax = Math.min(gridRows - 2, Math.ceil((y + radius + 2) / TILE_SIZE));

      let brokeAny = false;
      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (navGrid[r][c] !== 1) continue;
          const rx = c * TILE_SIZE;
          const ry = r * TILE_SIZE;
          const closestX = Math.max(rx, Math.min(x, rx + TILE_SIZE));
          const closestY = Math.max(ry, Math.min(y, ry + TILE_SIZE));
          const dx = x - closestX;
          const dy = y - closestY;
          if (dx * dx + dy * dy <= radius * radius) {
            navGrid[r][c] = 0;
            brokeAny = true;
            const mpAddSp = Math.random() < 0.3;
            mpRecordSmash(r, c, mpAddSp);
            const cx = rx + TILE_SIZE * 0.5;
            const cy = ry + TILE_SIZE * 0.5;
            spawnSparkBurst(cx, cy, Math.atan2(dy, dx), 18, 45, 165, ['#ffffff', '#ffd400', '#a3a3a3', '#525252'], 0.34);
            addFloorDecal(cx, cy, '#2b2b2b');
            if (mpAddSp) {
              spawnTiles.push({ c, r });
            }
          }
        }
      }

      if (brokeAny) {
        wallRects = [];
        for (let r = 0; r < gridRows; r++) {
          for (let c = 0; c < gridCols; c++) {
            if (navGrid[r][c] === 1) {
              wallRects.push({
                x: c * TILE_SIZE,
                y: r * TILE_SIZE,
                w: TILE_SIZE,
                h: TILE_SIZE
              });
            }
          }
        }
        game.shakeMag = Math.max(game.shakeMag, 5.2);
        soundSys.playHitEffect(true);
      }
    }

    function normalizeAngleDiff(target, current) {
      let diff = (target - current) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      return diff;
    }

    function turnEnemyToward(e, desiredAngle, turnSpeed, dt) {
      if (e.bladeSpinTimer > 0) {
        e.facing += dt * 16;
        return;
      }
      const diff = normalizeAngleDiff(desiredAngle, e.facing);
      const maxStep = turnSpeed * dt;
      if (Math.abs(diff) <= maxStep) {
        e.facing = desiredAngle;
      } else {
        e.facing += Math.sign(diff) * maxStep;
      }
    }

    function isPointClearOfWalls(x, y, radius) {
      const minBound = TILE_SIZE + radius;
      const maxBoundX = worldW - TILE_SIZE - radius;
      const maxBoundY = worldH - TILE_SIZE - radius;
      if (x < minBound || x > maxBoundX || y < minBound || y > maxBoundY) return false;

      const cMin = Math.max(0, Math.floor((x - radius - 1) / TILE_SIZE));
      const cMax = Math.min(gridCols - 1, Math.ceil((x + radius + 1) / TILE_SIZE));
      const rMin = Math.max(0, Math.floor((y - radius - 1) / TILE_SIZE));
      const rMax = Math.min(gridRows - 1, Math.ceil((y + radius + 1) / TILE_SIZE));

      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (navGrid[r][c] !== 1) continue;
          const rx = c * TILE_SIZE;
          const ry = r * TILE_SIZE;
          const closestX = Math.max(rx, Math.min(x, rx + TILE_SIZE));
          const closestY = Math.max(ry, Math.min(y, ry + TILE_SIZE));
          const dx = x - closestX;
          const dy = y - closestY;
          if (dx * dx + dy * dy < radius * radius) return false;
        }
      }
      return true;
    }

    function computeObstacleRepulsion(x, y, radius) {
      let rxOut = 0;
      let ryOut = 0;
      const probeDist = radius + 10;
      const feelers = [
        [1, 0], [-1, 0], [0, 1], [0, -1],
        [0.707, 0.707], [0.707, -0.707], [-0.707, 0.707], [-0.707, -0.707]
      ];
      for (const [fx, fy] of feelers) {
        const px = x + fx * probeDist;
        const py = y + fy * probeDist;
        if (!isPointClearOfWalls(px, py, radius * 0.75)) {
          rxOut -= fx * 0.9;
          ryOut -= fy * 0.9;
        }
      }
      return { x: rxOut, y: ryOut };
    }

    function resolveCircleWalls(pos, radius) {
      const minBound = TILE_SIZE + radius;
      const maxBoundX = worldW - TILE_SIZE - radius;
      const maxBoundY = worldH - TILE_SIZE - radius;
      if (pos.x < minBound) pos.x = minBound;
      if (pos.x > maxBoundX) pos.x = maxBoundX;
      if (pos.y < minBound) pos.y = minBound;
      if (pos.y > maxBoundY) pos.y = maxBoundY;

      const cMin = Math.max(0, Math.floor((pos.x - radius - TILE_SIZE) / TILE_SIZE));
      const cMax = Math.min(gridCols - 1, Math.ceil((pos.x + radius + TILE_SIZE) / TILE_SIZE));
      const rMin = Math.max(0, Math.floor((pos.y - radius - TILE_SIZE) / TILE_SIZE));
      const rMax = Math.min(gridRows - 1, Math.ceil((pos.y + radius + TILE_SIZE) / TILE_SIZE));

      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (navGrid[r][c] !== 1) continue;
          const rx = c * TILE_SIZE;
          const ry = r * TILE_SIZE;
          const closestX = Math.max(rx, Math.min(pos.x, rx + TILE_SIZE));
          const closestY = Math.max(ry, Math.min(pos.y, ry + TILE_SIZE));
          const dx = pos.x - closestX;
          const dy = pos.y - closestY;
          const d2 = dx * dx + dy * dy;

          if (d2 < radius * radius) {
            const d = Math.sqrt(d2);
            if (d > 0.0001) {
              const overlap = radius - d;
              pos.x += (dx / d) * overlap;
              pos.y += (dy / d) * overlap;
            } else {
              pos.x += radius * 0.5;
            }
          }
        }
      }
    }

    const game = {
      mode: 'start',
      time: 0,
      score: 0,
      cash: 0,
      highScore: 0,
      isNewBest: false,
      wave: 1,
      toSpawn: 0,
      spawnTimer: 0,
      levelBannerTimer: 0,

      hitstopTimer: 0,
      camX: 0,
      camY: 0,
      shakeMag: 0,
      shakeOffsetX: 0,
      shakeOffsetY: 0,
      uiParallaxX: 0,
      uiParallaxY: 0,
      glitchTimer: 0,
      glitchIntensity: 0,

      deathTimer: 0,
      deathFlashTimer: 0,
      cursedMode: false,
      cursedWhisperTimer: 0,
      bestCountActive: false,
      bestCountStartVal: 0,
      bestCountTargetVal: 0,
      bestCountCurrentVal: 0,
      bestCountElapsed: 0,
      bestCountDuration: 1.35,
      bestCountTickAcc: 0,

      player: {
        x: 300,
        y: 220,
        vx: 0,
        vy: 0,
        radius: 6.5,
        hp: 100,
        maxHp: 100,
        armorReduction: 0,
        moveSpeedBonus: 0,
        damageMult: 1.0,
        fireRateMult: 1.0,
        reloadSpeedMult: 1.0,
        invulnTimer: 0,
        dashTimer: 0,
        dashCooldown: 0,
        dashDirX: 1,
        dashDirY: 0,
        afterimages: [],
        aimAngle: 0,
        weaponIdx: 0,
        fireTimer: 0,
        fireLatch: false,
        reloading: false,
        reloadTimer: 0,
        recoil: 0,
        muzzleFlash: 0,
        overchargeTimer: 0,
        speedBuffTimer: 0,
        rapidBuffTimer: 0,
        turretCharges: 1,
        maxTurretCharges: 1,
        turretCooldown: 0,
        ammo: [32, 8, 12]
      },

      rngUpgrades: [],
      rerollCost: 35,
      teammateRoster: [],
      teammatePurchasedCount: 0,
      teammateSelectedIds: [],
      allies: [],
      allySeq: 0,
      mods: {
        theme: 'dirt',
        aggression: 1.0,
        speedBoost: false,
        noclip: false,
        noReload: false,
        noCooldownStun: false,
        godmode: false
      },

      keys: {},
      fireKeyHeld: false,
      mouseDown: false,
      mouseScreenX: INTERNAL_W * 0.5,
      mouseScreenY: INTERNAL_H * 0.5,

      enemies: [],
      turrets: [],
      bullets: [],
      particles: [],
      casings: [],
      decals: []
    };

    try {
      const saved = localStorage.getItem(HIGH_SCORE_KEY);
      if (saved) game.highScore = parseInt(saved, 10) || 0;
    } catch (_) {}

    function clearInputFlags() {
      game.mouseDown = false;
      game.fireKeyHeld = false;
      game.player.fireLatch = false;
      for (const k in game.keys) {
        game.keys[k] = false;
      }
    }

    function configurePlayerState(centerX, centerY, preserveProgress = false) {
      const p = game.player;
      p.x = centerX;
      p.y = centerY;
      p.vx = 0;
      p.vy = 0;
      p.radius = 6.5;

      if (!preserveProgress) {
        p.maxHp = 100;
        p.hp = 100;
        p.armorReduction = 0;
        p.moveSpeedBonus = 0;
        p.damageMult = 1.0;
        p.fireRateMult = 1.0;
        p.reloadSpeedMult = 1.0;
        p.weaponIdx = 0;
        p.maxTurretCharges = 1;
        p.turretCharges = 1;
        p.ammo = WEAPONS.map((w) => w.magSize);
      } else {
        p.hp = p.maxHp;
        WEAPONS.forEach((w, idx) => {
          p.ammo[idx] = w.magSize;
        });
      }

      p.invulnTimer = preserveProgress ? 2.0 : 0;
      p.dashTimer = 0;
      p.dashCooldown = 0;
      p.dashDirX = 1;
      p.dashDirY = 0;
      p.afterimages = [];
      p.fireTimer = 0;
      p.fireLatch = false;
      p.reloading = false;
      p.reloadTimer = 0;
      p.recoil = 0;
      p.muzzleFlash = 0;
      p.overchargeTimer = 0;
      p.speedBuffTimer = 0;
      p.rapidBuffTimer = 0;
      p.turretCooldown = 0;

      resolveCircleWalls(p, p.radius);
      const worldMouseX = game.mouseScreenX + game.camX;
      const worldMouseY = game.mouseScreenY + game.camY;
      p.aimAngle = Math.atan2(worldMouseY - p.y, worldMouseX - p.x);
    }

    function triggerLevelBanner(num, expandMap = false) {
      if (!dom.levelBanner || !dom.levelBannerSub || !dom.levelBannerTitle) return;
      dom.levelBannerSub.innerHTML = expandMap
        ? `<span class="px-marker-hop">&#9656;</span> MAP EXPANDED <span class="px-marker-hop">&#9666;</span>`
        : `<span class="px-marker-hop">&#9656;</span> SECTOR ACTIVE <span class="px-marker-hop">&#9666;</span>`;
      dom.levelBannerTitle.textContent = `LEVEL ${String(num).padStart(2, '0')}`;
      dom.levelBanner.classList.remove('hidden');
      const inner = dom.levelBanner.firstElementChild;
      if (inner) {
        inner.classList.remove('px-banner-anim');
        void inner.offsetWidth;
        inner.classList.add('px-banner-anim');
      }
      game.levelBannerTimer = 1.5;
      pulseHudPlate(dom.hudWavePlate, 'px-snap-anim');
    }

    function spawnEnemy(type) {
      let chosen = spawnTiles[Math.floor(Math.random() * spawnTiles.length)];
      for (let attempt = 0; attempt < 18; attempt++) {
        const cand = spawnTiles[Math.floor(Math.random() * spawnTiles.length)];
        const wx = cand.c * TILE_SIZE + TILE_SIZE * 0.5;
        const wy = cand.r * TILE_SIZE + TILE_SIZE * 0.5;
        if (mpDetSpawn || Math.hypot(wx - game.player.x, wy - game.player.y) > 150) {
          chosen = cand;
          break;
        }
      }

      const wx = chosen.c * TILE_SIZE + TILE_SIZE * 0.5;
      const wy = chosen.r * TILE_SIZE + TILE_SIZE * 0.5;
      const waveScale = 1 + (game.wave - 1) * 0.14;
      const flankSign = Math.random() < 0.5 ? -1 : 1;

      if (type === 'stalker') {
        game.enemies.push({
          type: 'stalker',
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          radius: 7.4,
          hp: Math.round(46 * waveScale),
          maxHp: Math.round(46 * waveScale),
          speed: 102 + Math.min(38, game.wave * 2.8),
          facing: 0,
          animPhase: Math.random() * 10,
          flankSign,
          path: [],
          pathTimer: 0,
          stuckTimer: 0,
          lastSampleX: wx,
          lastSampleY: wy,
          attackCooldown: 0.45 + Math.random() * 0.35,
          lungeTimer: 0,
          lungeVx: 0,
          lungeVy: 0,
          hitFlash: 0,
          scoreVal: 120
        });
      } else if (type === 'brute') {
        game.enemies.push({
          type: 'brute',
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          radius: 11.2,
          hp: Math.round(165 * waveScale),
          maxHp: Math.round(165 * waveScale),
          speed: 54 + Math.min(20, game.wave * 1.6),
          facing: 0,
          animPhase: Math.random() * 10,
          flankSign,
          path: [],
          pathTimer: 0,
          stuckTimer: 0,
          lastSampleX: wx,
          lastSampleY: wy,
          attackCooldown: 1.05 + Math.random() * 0.45,
          telegraphTimer: 0,
          chargeTimer: 0,
          chargeVx: 0,
          chargeVy: 0,
          hitFlash: 0,
          scoreVal: 290
        });
      } else if (type === 'spitter') {
        game.enemies.push({
          type: 'spitter',
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          radius: 8.2,
          hp: Math.round(74 * waveScale),
          maxHp: Math.round(74 * waveScale),
          speed: 66 + Math.min(20, game.wave * 1.5),
          facing: 0,
          animPhase: Math.random() * 10,
          flankSign,
          path: [],
          pathTimer: 0,
          stuckTimer: 0,
          lastSampleX: wx,
          lastSampleY: wy,
          attackCooldown: 1.0 + Math.random() * 0.45,
          orbCharge: 0,
          hitFlash: 0,
          scoreVal: 210
        });
      } else if (type === 'mortar') {
        // Artillery enemy: keeps mid-long range and lobs timed explosive shells onto a ground target
        game.enemies.push({
          type: 'mortar',
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          radius: 8.8,
          hp: Math.round(92 * waveScale),
          maxHp: Math.round(92 * waveScale),
          speed: 52 + Math.min(16, game.wave * 1.3),
          facing: 0,
          animPhase: Math.random() * 10,
          flankSign,
          path: [],
          pathTimer: 0,
          stuckTimer: 0,
          lastSampleX: wx,
          lastSampleY: wy,
          attackCooldown: 1.45 + Math.random() * 0.5,
          shellTimer: 0,
          shellTargetX: wx,
          shellTargetY: wy,
          hitFlash: 0,
          scoreVal: 250
        });
      } else if (type === 'phantom') {
        // Ambush flanker: blinks/phases sideways or forward with brief invulnerability and rapid strike
        game.enemies.push({
          type: 'phantom',
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          radius: 7.2,
          hp: Math.round(58 * waveScale),
          maxHp: Math.round(58 * waveScale),
          speed: 112 + Math.min(34, game.wave * 2.4),
          facing: 0,
          animPhase: Math.random() * 10,
          flankSign,
          path: [],
          pathTimer: 0,
          stuckTimer: 0,
          lastSampleX: wx,
          lastSampleY: wy,
          attackCooldown: 0.9 + Math.random() * 0.4,
          phaseTimer: 0,
          phaseVx: 0,
          phaseVy: 0,
          hitFlash: 0,
          scoreVal: 225
        });
      } else if (type === 'warden') {
        // Heavy vanguard: projects a directional front shield arc and fires 3-round bursts
        game.enemies.push({
          type: 'warden',
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          radius: 10.2,
          hp: Math.round(138 * waveScale),
          maxHp: Math.round(138 * waveScale),
          speed: 58 + Math.min(18, game.wave * 1.4),
          facing: 0,
          animPhase: Math.random() * 10,
          flankSign,
          path: [],
          pathTimer: 0,
          stuckTimer: 0,
          lastSampleX: wx,
          lastSampleY: wy,
          attackCooldown: 1.25 + Math.random() * 0.4,
          burstRemaining: 0,
          burstTimer: 0,
          shieldAngle: 0,
          hitFlash: 0,
          scoreVal: 310
        });
      } else {
        game.enemies.push({
          type: 'striker',
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          knockVx: 0,
          knockVy: 0,
          radius: 7.6,
          hp: Math.round(68 * waveScale),
          maxHp: Math.round(68 * waveScale),
          speed: 88 + Math.min(28, game.wave * 2.1),
          facing: 0,
          animPhase: Math.random() * 10,
          flankSign,
          path: [],
          pathTimer: 0,
          stuckTimer: 0,
          lastSampleX: wx,
          lastSampleY: wy,
          attackCooldown: 0.8 + Math.random() * 0.4,
          bladeSpinTimer: 0,
          hitFlash: 0,
          scoreVal: 185
        });
      }
    }

    function spawnWaveTenBoss() {
      const midC = Math.floor(gridCols * 0.5);
      const midR = Math.floor(gridRows * 0.5);
      let bx = (midC + 6) * TILE_SIZE + TILE_SIZE * 0.5;
      let by = (midR - 5) * TILE_SIZE + TILE_SIZE * 0.5;
      if (Math.hypot(bx - game.player.x, by - game.player.y) < 130) {
        bx = (midC - 7) * TILE_SIZE + TILE_SIZE * 0.5;
        by = (midR + 6) * TILE_SIZE + TILE_SIZE * 0.5;
      }
      const posObj = { x: bx, y: by };
      resolveCircleWalls(posObj, 18.5);
      bx = posObj.x;
      by = posObj.y;

      game.enemies.push({
        type: 'boss',
        x: bx,
        y: by,
        vx: 0,
        vy: 0,
        knockVx: 0,
        knockVy: 0,
        radius: 18.5,
        hp: 2200,
        maxHp: 2200,
        speed: 58,
        facing: Math.atan2(game.player.y - by, game.player.x - bx),
        animPhase: 0,
        flankSign: 1,
        path: [],
        pathTimer: 0,
        stuckTimer: 0,
        lastSampleX: bx,
        lastSampleY: by,
        attackCooldown: 1.1,
        telegraphTimer: 0,
        chargeTimer: 0,
        chargeVx: 0,
        chargeVy: 0,
        hitFlash: 0,
        scoreVal: 2500
      });
    }

    function spawnFinalLevel100Boss() {
      const midC = Math.floor(gridCols * 0.5);
      const midR = Math.floor(gridRows * 0.5);
      let bx = (midC + 7) * TILE_SIZE + TILE_SIZE * 0.5;
      let by = (midR - 6) * TILE_SIZE + TILE_SIZE * 0.5;
      if (Math.hypot(bx - game.player.x, by - game.player.y) < 140) {
        bx = (midC - 8) * TILE_SIZE + TILE_SIZE * 0.5;
        by = (midR + 7) * TILE_SIZE + TILE_SIZE * 0.5;
      }
      const posObj = { x: bx, y: by };
      resolveCircleWalls(posObj, 21.0);
      bx = posObj.x;
      by = posObj.y;

      game.enemies.push({
        type: 'final_boss',
        x: bx,
        y: by,
        vx: 0,
        vy: 0,
        knockVx: 0,
        knockVy: 0,
        radius: 21.0,
        hp: 7500,
        maxHp: 7500,
        speed: 78,
        facing: Math.atan2(game.player.y - by, game.player.x - bx),
        animPhase: 0,
        flankSign: 1,
        path: [],
        pathTimer: 0,
        stuckTimer: 0,
        lastSampleX: bx,
        lastSampleY: by,
        attackCooldown: 0.75,
        telegraphTimer: 0,
        chargeTimer: 0,
        chargeVx: 0,
        chargeVy: 0,
        summonTimer: 2.2,
        specialStep: 0,
        beamTimer: 0,
        beamChargeTimer: 0,
        beamAngle: 0,
        beamSweepSpeed: 0,
        orbBarrageTimer: 0,
        orbBarrageCount: 0,
        hitFlash: 0,
        scoreVal: 15000
      });

      const starterTypes = ['stalker', 'striker', 'spitter', 'phantom', 'mortar', 'warden'];
      for (let i = 0; i < starterTypes.length; i++) {
        spawnEnemy(starterTypes[i]);
      }
    }

    function maybeSpawnPickup(x, y, forceType = null) {
      if (!forceType && Math.random() > 0.44) return;
      const kinds = ['heal', 'ammo', 'overcharge', 'speed', 'rapid', 'turret'];
      const kind = forceType || kinds[Math.floor(Math.random() * kinds.length)];
      pickups.push({
        x,
        y,
        kind,
        bob: Math.random() * Math.PI * 2,
        life: 18.0
      });
    }

    function destroyTurret(idx) {
      const t = game.turrets[idx];
      if (!t) return;
      game.shakeMag = Math.max(game.shakeMag, 4.2);
      spawnSparkBurst(
        t.x,
        t.y,
        0,
        24,
        45,
        175,
        ['#ffffff', '#ffd400', '#a3a3a3', '#ff2a55'],
        0.42
      );
      addFloorDecal(t.x, t.y, '#1f1f1f');
      soundSys.playHitEffect(true);
      game.turrets.splice(idx, 1);
    }

    function deployCyborgTurret() {
      if (game.mode !== 'playing') return;
      const p = game.player;
      if (p.turretCharges <= 0 || p.turretCooldown > 0) {
        pulseHudPlate(dom.hudVitalsPlate, 'px-hurt-anim');
        return;
      }

      const dist = 16;
      let tx = p.x + Math.cos(p.aimAngle) * dist;
      let ty = p.y + Math.sin(p.aimAngle) * dist;
      const posObj = { x: tx, y: ty };
      resolveCircleWalls(posObj, 7.5);
      tx = posObj.x;
      ty = posObj.y;

      for (const cr of crates) {
        const dx = tx - cr.x;
        const dy = ty - cr.y;
        const d = Math.hypot(dx, dy);
        const minD = 7.5 + cr.radius;
        if (d > 0.001 && d < minD) {
          tx += (dx / d) * (minD - d);
          ty += (dy / d) * (minD - d);
        }
      }

      p.turretCharges = Math.max(0, p.turretCharges - 1);
      p.turretCooldown = 0.6;

      game.turrets.push({
        ownerUid: (mpState.api && mpState.api.uid) || null,
        x: tx,
        y: ty,
        radius: 7.5,
        hp: 135,
        maxHp: 135,
        drain: 1.0,
        maxDrain: 1.0,
        drainRate: 1.0 / 16.0,
        headAngle: p.aimAngle,
        fireCooldown: 0.12,
        recoil: 0,
        muzzleFlash: 0,
        hitFlash: 0,
        animPhase: 0
      });

      game.shakeMag = Math.max(game.shakeMag, 2.2);
      spawnSparkBurst(tx, ty, p.aimAngle, 14, 30, 110, ['#ffffff', '#ffd400', '#a3a3a3'], 0.25);
      soundSys.playPickupEffect();
      updateHud();
    }

    function startLevel(num, expandMap = false) {
      game.wave = Math.max(1, Math.min(100, num));
      const roundCap = game.wave >= 4 ? 2 : 1;
      game.player.maxTurretCharges = roundCap;
      game.player.turretCharges = roundCap;
      if (expandMap) {
        generateHandmadeMapForLevel(game.wave);
        game.player.x = gridCols * TILE_SIZE * 0.5;
        game.player.y = gridRows * TILE_SIZE * 0.5;
        resolveCircleWalls(game.player, game.player.radius);
        game.bullets.length = 0;
        pickups = [];
        game.decals.length = 0;
        game.shakeMag = Math.max(game.shakeMag, 4.5);
        soundSys.changeRoundMusic(game.wave);
      }
      if (game.wave === 100) {
        game.toSpawn = 6 + game.wave * 3;
        spawnFinalLevel100Boss();
        dom.levelBannerSub.textContent = 'FINAL BOSS DETECTED';
        dom.levelBannerTitle.textContent = 'LEVEL 100 BOSS';
        dom.levelBanner.classList.remove('hidden');
        const inner = dom.levelBanner.firstElementChild;
        if (inner) {
          inner.classList.remove('px-banner-anim');
          void inner.offsetWidth;
          inner.classList.add('px-banner-anim');
        }
        game.levelBannerTimer = 2.0;
        pulseHudPlate(dom.hudWavePlate, 'px-best-anim');
        triggerGlitch(1.2, 0.35, 6.0);
      } else if (game.wave === 10) {
        game.toSpawn = 8;
        spawnWaveTenBoss();
        dom.levelBannerSub.textContent = 'APEX THREAT DETECTED';
        dom.levelBannerTitle.textContent = 'WAVE 10 BOSS';
        dom.levelBanner.classList.remove('hidden');
        const inner = dom.levelBanner.firstElementChild;
        if (inner) {
          inner.classList.remove('level-banner-anim');
          void inner.offsetWidth;
          inner.classList.add('level-banner-anim');
        }
        game.levelBannerTimer = 2.0;
        pulseHudPlate(dom.hudWavePlate, 'px-best-anim');
        triggerGlitch(1.4, 0.45, 8.0);
      } else {
        game.toSpawn = 6 + game.wave * 3;
        triggerLevelBanner(game.wave, expandMap);
      }
      game.spawnTimer = 0.25;
      updateHud();
    }

    function spawnSparkBurst(x, y, angle, count, speedMin, speedMax, colors, lifeMax = 0.32) {
      for (let i = 0; i < count; i++) {
        const a = angle + (Math.random() - 0.5) * 1.4;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        game.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: Math.random() < 0.35 ? 2 : 1,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 0.14 + Math.random() * lifeMax,
          maxLife: 0.14 + lifeMax
        });
      }
    }

    function spawnShellCasing(x, y, aimAngle) {
      const ejectAngle = aimAngle + Math.PI * 0.5 + (Math.random() - 0.5) * 0.45;
      const spd = 48 + Math.random() * 34;
      game.casings.push({
        x,
        y,
        vx: Math.cos(ejectAngle) * spd,
        vy: Math.sin(ejectAngle) * spd,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 18,
        life: 0.6
      });
    }

    function addFloorDecal(x, y, color) {
      if (game.decals.length > 240) game.decals.shift();
      game.decals.push({ x: Math.round(x), y: Math.round(y), color });
    }

    function triggerGlitch(intensity = 1.0, duration = 0.28, shake = 7.0) {
      game.glitchTimer = Math.max(game.glitchTimer, duration);
      game.glitchIntensity = Math.max(game.glitchIntensity, intensity);
      game.shakeMag = Math.max(game.shakeMag, shake);
    }

    function syncOnlineHighScore(scoreVal, waveVal) {
      if (!window.deadGroundOnlineSync) return;
      window.deadGroundOnlineSync.then((online) => {
        if (!online) return;
        online.submitScore(scoreVal, waveVal).then((netBest) => {
          if (typeof netBest === 'number' && netBest > game.highScore) {
            game.highScore = netBest;
            try { localStorage.setItem(HIGH_SCORE_KEY, String(game.highScore)); } catch (_) {}
            updateHud();
          }
        }).catch(() => {});
      }).catch(() => {});
    }

    function addScorePoints(pts) {
      game.score += pts;
      pulseHudPlate(dom.hudScorePlate, 'px-snap-anim');
      if (game.score > game.highScore) {
        game.highScore = game.score;
        game.isNewBest = true;
        try { localStorage.setItem(HIGH_SCORE_KEY, String(game.highScore)); } catch (_) {}
        syncOnlineHighScore(game.highScore, game.wave);
        dom.hudBestPlate.classList.remove('px-best-anim');
        void dom.hudBestPlate.offsetWidth;
        dom.hudBestPlate.classList.add('px-best-anim');
      }
    }

    function addKillCash(amount) {
      game.cash += Math.max(1, Math.round(amount));
      pulseHudPlate(dom.hudCashPlate, 'px-snap-anim');
      if (game.mode === 'upgrades') {
        renderUpgradeChoices();
      }
    }

    function switchWeapon(idx) {
      const p = game.player;
      const nextIdx = Math.max(0, Math.min(WEAPONS.length - 1, idx));
      if (nextIdx === p.weaponIdx) return;
      p.weaponIdx = nextIdx;
      p.reloading = false;
      p.reloadTimer = 0;
      p.fireTimer = Math.min(p.fireTimer, 0.06);
      pulseHudPlate(dom.hudAmmoPlate, 'px-snap-anim');
      updateHud();
    }

    function startReload() {
      const p = game.player;
      const wep = WEAPONS[p.weaponIdx];
      if (game.mods && game.mods.noReload) {
        p.ammo[p.weaponIdx] = wep.magSize;
        p.reloading = false;
        p.reloadTimer = 0;
        updateHud();
        return;
      }
      if (p.reloading || p.ammo[p.weaponIdx] >= wep.magSize) return;
      p.reloading = true;
      p.reloadTimer = wep.reloadTime;
      updateHud();
    }

    function triggerDash() {
      const p = game.player;
      if (game.mode !== 'playing' || p.dashCooldown > 0 || p.dashTimer > 0) return;

      let dx = 0;
      let dy = 0;
      if (game.keys['KeyW'] || game.keys['ArrowUp']) dy -= 1;
      if (game.keys['KeyS'] || game.keys['ArrowDown']) dy += 1;
      if (game.keys['KeyA'] || game.keys['ArrowLeft']) dx -= 1;
      if (game.keys['KeyD'] || game.keys['ArrowRight']) dx += 1;

      if (dx === 0 && dy === 0) {
        dx = Math.cos(p.aimAngle);
        dy = Math.sin(p.aimAngle);
      } else {
        const len = Math.hypot(dx, dy);
        dx /= len;
        dy /= len;
      }

      p.dashDirX = dx;
      p.dashDirY = dy;
      p.dashTimer = 0.15;
      p.dashCooldown = Math.max(0.25, 1.0 - p.moveSpeedBonus * 0.003);
      p.invulnTimer = Math.max(p.invulnTimer, 0.22);
      p.afterimages.push({ x: p.x, y: p.y, radius: p.radius, alpha: 0.7 });
      spawnSparkBurst(p.x, p.y, Math.atan2(-dy, -dx), 10, 35, 120, ['#ffffff', '#ffd400'], 0.2);
      soundSys.playDashEffect();
      pulseHudPlate(dom.hudVitalsPlate, 'px-snap-anim');
      updateHud();
    }

    function trySingleFire(isInitialPress = false) {
      const p = game.player;
      if (game.mode !== 'playing') return;

      const noStun = !!(game.mods && game.mods.noCooldownStun);
      const noReload = !!(game.mods && game.mods.noReload);

      if (!noStun && p.fireTimer > 0) return;
      if (!isInitialPress && p.fireLatch && !noStun) return;

      if (p.reloading && !noReload) return;

      const wep = WEAPONS[p.weaponIdx];
      if (!noReload && p.ammo[p.weaponIdx] <= 0) {
        startReload();
        return;
      }

      if (!noReload) {
        p.ammo[p.weaponIdx] = Math.max(0, p.ammo[p.weaponIdx] - 1);
      }

      const rapidMult = p.rapidBuffTimer > 0 ? 0.68 : 1.0;
      const overchargeMult = p.overchargeTimer > 0 ? 0.8 : 1.0;
      p.fireTimer = noStun ? 0 : Math.max(0.035, wep.fireInterval * p.fireRateMult * rapidMult * overchargeMult);
      p.recoil = noStun ? 0 : Math.min(9.5, wep.recoil);
      p.muzzleFlash = 0.045;

      const dmgBonus = (p.overchargeTimer > 0 ? 1.35 : 1.0) * p.damageMult;
      const tipDist = 13;
      const muzzleX = p.x + Math.cos(p.aimAngle) * tipDist;
      const muzzleY = p.y + Math.sin(p.aimAngle) * tipDist;

      // Crisp muzzle flash cone & shock spark for every shot (including rapid auto fire)
      game.particles.push({
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(p.aimAngle) * 75,
        vy: Math.sin(p.aimAngle) * 75,
        size: wep.id === 'cannon' ? 4 : wep.id === 'scatter' ? 3 : 2,
        color: p.overchargeTimer > 0 ? '#ffd400' : '#ffffff',
        life: 0.055,
        maxLife: 0.055
      });

      for (let i = 0; i < wep.pellets; i++) {
        const spreadOffset = (Math.random() - 0.5) * wep.spread;
        const ang = p.aimAngle + spreadOffset;
        const spd = wep.bulletSpeed * (0.96 + Math.random() * 0.08);
        game.bullets.push({
          mpShotId: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
          ownerUid: (mpState.api && mpState.api.uid) || null,
          fromPlayer: true,
          x: muzzleX,
          y: muzzleY,
          prevX: muzzleX,
          prevY: muzzleY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          damage: Math.round(wep.damage * dmgBonus),
          color: p.overchargeTimer > 0 ? '#ffd400' : wep.color,
          radius: wep.id === 'cannon' ? 2.8 : 1.9,
          life: 1.15
        });
      }

      spawnShellCasing(p.x, p.y, p.aimAngle);
      spawnSparkBurst(
        muzzleX,
        muzzleY,
        p.aimAngle,
        wep.pellets > 1 ? 10 : 5,
        45,
        155,
        ['#ffffff', '#ffd400', '#e5e5e5'],
        0.14
      );
      if (!noStun) {
        const shotShake = wep.id === 'cannon' ? 3.4 : wep.id === 'scatter' ? 2.9 : 1.55;
        game.shakeMag = Math.min(8.5, Math.max(game.shakeMag * 0.65 + shotShake * 0.55, shotShake));
        pulseHudPlate(dom.hudAmmoPlate, 'px-recoil-anim');
      }
      soundSys.playSingleGunshot(wep.id);

      if (!noReload && p.ammo[p.weaponIdx] <= 0) {
        startReload();
      }
      updateHud();
    }

    function damagePlayer(rawAmount) {
      const p = game.player;
      if (game.mode !== 'playing') return;
      if (game.mods && game.mods.godmode) return;
      if (p.invulnTimer > 0 || p.dashTimer > 0) return;

      const reduced = Math.max(1, Math.round(rawAmount * (1 - p.armorReduction)));
      p.hp = Math.max(0, p.hp - reduced);
      p.invulnTimer = 0.55;
      p.recoil = Math.max(p.recoil, 4.5);

      triggerGlitch(1.15, 0.22, 6.5);
      pulseHudPlate(dom.hudVitalsPlate, 'px-hurt-anim');
      addFloorDecal(p.x, p.y, '#33080e');
      spawnSparkBurst(p.x, p.y, 0, 14, 35, 130, ['#ffffff', '#ff2a55', '#ffd400'], 0.25);

      if (p.hp <= 0) {
        game.mode = 'dying';
        game.deathTimer = 0.85;
        game.deathFlashTimer = 0.22;
        syncReticleVisibility();
        clearInputFlags();
        if (mpState.lobbyId && mpState.api) {
          mpState.api.updatePlayer(mpState.lobbyId, { hp: 0, alive: false }).catch(() => {});
        }
        triggerGlitch(1.85, 0.55, 11.0);
        spawnSparkBurst(p.x, p.y, 0, 48, 45, 210, ['#ffffff', '#ff2a55', '#ffd400', '#a3a3a3'], 0.55);
        soundSys.playGoreDeathEffect();
      } else {
        soundSys.playHurtEffect();
      }
      updateHud();
    }

    const UPGRADE_POOL = [
      {
        id: 'heavy_armor',
        tag: 'DEFENSE',
        rarity: 'RARE',
        name: 'TITAN PLATING',
        desc: '+35 MAX HP, HEAL 35 & -16% INCOMING DAMAGE',
        baseCost: 75,
        apply(p) {
          p.maxHp += 35;
          p.hp = Math.min(p.maxHp, p.hp + 35);
          p.armorReduction = Math.min(0.65, p.armorReduction + 0.16);
        }
      },
      {
        id: 'hyper_boots',
        tag: 'MOBILITY',
        rarity: 'COMMON',
        name: 'THRUSTER BOOTS',
        desc: '+22% MOVE SPEED & -20% DASH COOLDOWN',
        baseCost: 65,
        apply(p) {
          p.moveSpeedBonus += 24;
          p.dashCooldown = Math.max(0, p.dashCooldown * 0.6);
        }
      },
      {
        id: 'hollow_rounds',
        tag: 'FIREPOWER',
        rarity: 'COMMON',
        name: 'HOLLOW ROUNDS',
        desc: '+22% BULLET DAMAGE ACROSS ALL GUNS',
        baseCost: 70,
        apply(p) {
          p.damageMult += 0.22;
        }
      },
      {
        id: 'hair_trigger',
        tag: 'FIREPOWER',
        rarity: 'RARE',
        name: 'HAIR TRIGGER',
        desc: '+20% FIRE RATE & +25% RELOAD SPEED',
        baseCost: 80,
        apply(p) {
          p.fireRateMult = Math.max(0.45, p.fireRateMult * 0.8);
          p.reloadSpeedMult += 0.25;
        }
      },
      {
        id: 'turret_bay',
        tag: 'SUPPORT',
        rarity: 'RARE',
        name: 'TURRET BAY EXPANSION',
        desc: '+1 MAX TURRET CHARGE & REFILL CHARGES',
        baseCost: 90,
        apply(p) {
          p.maxTurretCharges += 1;
          p.turretCharges = p.maxTurretCharges;
        }
      },
      {
        id: 'field_medkit',
        tag: 'SURVIVAL',
        rarity: 'COMMON',
        name: 'NANO REPAIR',
        desc: 'RESTORE 55 HP & REFILL ALL GUN MAGAZINES',
        baseCost: 55,
        apply(p) {
          p.hp = Math.min(p.maxHp, p.hp + 55);
          WEAPONS.forEach((w, idx) => { p.ammo[idx] = w.magSize; });
          p.reloading = false;
        }
      },
      {
        id: 'overdrive_core',
        tag: 'WILD RNG',
        rarity: 'EPIC',
        name: 'OVERDRIVE REACTOR',
        desc: '+18% DMG, +14 SPD & 10S OVERCHARGE SURGE',
        baseCost: 110,
        apply(p) {
          p.damageMult += 0.18;
          p.moveSpeedBonus += 14;
          p.overchargeTimer = Math.max(p.overchargeTimer, 10.0);
        }
      }
    ];

    function rollRngUpgrades() {
      const shuffled = [...UPGRADE_POOL].sort(() => Math.random() - 0.5);
      const picked = shuffled.slice(0, 3).map((item) => {
        const rngJitter = Math.round((Math.random() - 0.35) * 16);
        const cost = Math.max(40, item.baseCost + rngJitter + (game.wave - 1) * 8);
        return {
          ...item,
          cost,
          bought: false
        };
      });
      game.rngUpgrades = picked;
    }

    function renderUpgradeChoices() {
      if (!dom.upgradeChoices) return;
      dom.upgradeCash.textContent = `$${String(game.cash).padStart(3, '0')}`;
      dom.btnRerollUpgrades.textContent = `REROLL [$${game.rerollCost}]`;
      dom.btnRerollUpgrades.disabled = game.cash < game.rerollCost;
      dom.btnRerollUpgrades.classList.toggle('opacity-40', game.cash < game.rerollCost);

      dom.upgradeChoices.innerHTML = '';
      game.rngUpgrades.forEach((upg, idx) => {
        const canAfford = !upg.bought && game.cash >= upg.cost;
        const card = document.createElement('div');
        card.className = `bg-neutral-950 p-3 flex flex-col justify-between transition-transform duration-75 ${
          upg.bought
            ? 'shadow-[inset_0_0_0_2px_rgba(255,255,255,0.2)] opacity-55'
            : canAfford
              ? 'shadow-[inset_0_0_0_2px_#ffd400]'
              : 'shadow-[inset_0_0_0_2px_rgba(255,255,255,0.25)]'
        }`;

        card.innerHTML = `
          <div>
            <div class="flex items-center justify-between gap-1 text-[9px] font-bold tracking-[0.14em] uppercase">
              <span class="text-[#ffd400]">${upg.tag}</span>
              <span class="text-neutral-400">${upg.rarity}</span>
            </div>
            <div class="text-xs font-bold tracking-[0.08em] text-white uppercase mt-1.5">${upg.name}</div>
            <div class="text-[10px] text-neutral-300 leading-snug mt-1.5">${upg.desc}</div>
          </div>
          <button type="button" data-upg-idx="${idx}" ${canAfford ? '' : 'disabled'}
                  class="mt-3 w-full py-1.5 px-2 text-[10px] font-bold tracking-[0.14em] uppercase cursor-pointer ${
                    upg.bought
                      ? 'bg-neutral-800 text-neutral-400 cursor-default'
                      : canAfford
                        ? 'px-btn'
                        : 'bg-neutral-900 text-neutral-500 cursor-not-allowed'
                  }">
            ${upg.bought ? 'INSTALLED' : `BUY [$${upg.cost}]`}
          </button>
        `;

        const buyBtn = card.querySelector('button[data-upg-idx]');
        if (buyBtn && canAfford) {
          buyBtn.addEventListener('click', () => buyRngUpgrade(idx));
        }

        dom.upgradeChoices.appendChild(card);
      });
    }

    function buyRngUpgrade(idx) {
      const upg = game.rngUpgrades[idx];
      if (!upg || upg.bought || game.cash < upg.cost) return;
      game.cash -= upg.cost;
      upg.bought = true;
      upg.apply(game.player);
      dom.upgradeStatus.textContent = `INSTALLED: ${upg.name} (ARMOR ${Math.round(game.player.armorReduction * 100)}% | SPD +${game.player.moveSpeedBonus})`;
      soundSys.playPickupEffect();
      pulseHudPlate(dom.hudCashPlate, 'px-snap-anim');
      pulseHudPlate(dom.hudVitalsPlate, 'px-snap-anim');
      updateHud();
      renderUpgradeChoices();
    }

    function getMaxTeammateCap() {
      return isCurrentUserOwner() ? 6 : 5;
    }

    function getNextTeammateCost() {
      const n = Math.max(0, game.teammatePurchasedCount || 0);
      return 300 + n * 150 + n * n * 35;
    }

    function getSpawnedAllyWeightSlowFactor() {
      const activeCount = Array.isArray(game.allies) ? game.allies.length : 0;
      const perAllySlow = 0.065;
      return Math.max(0.32, 1.0 - activeCount * perAllySlow);
    }

    function createTeammateProfile(index) {
      game.allySeq = (game.allySeq || 0) + 1;
      const callsigns = ['VEX', 'KILO', 'APEX', 'NOVA', 'STRYKE', 'ROOK', 'PULSE', 'WARD', 'BLITZ', 'ECHO'];
      const name = `${callsigns[(index + game.allySeq) % callsigns.length]}-${String(game.allySeq).padStart(2, '0')}`;
      const aimStat = Math.min(99, Math.max(42, Math.round(52 + Math.random() * 44)));
      const speedStat = Math.min(99, Math.max(45, Math.round(50 + Math.random() * 45)));
      const agilityStat = Math.min(99, Math.max(40, Math.round(48 + Math.random() * 47)));
      const firepowerStat = Math.min(99, Math.max(45, Math.round(50 + Math.random() * 45)));
      return {
        id: `ally-${Date.now()}-${game.allySeq}`,
        name,
        aim: aimStat,
        speed: speedStat,
        agility: agilityStat,
        firepower: firepowerStat,
        weaponIdx: game.allySeq % WEAPONS.length,
        upgradeLevel: 1,
        alive: true,
        spawnedThisRound: false
      };
    }

    function syncTeammateButtons() {
      const cap = getMaxTeammateCap();
      const cost = getNextTeammateCost();
      const canAfford = game.cash >= cost;

      if (dom.btnBuyTeammate) {
        dom.btnBuyTeammate.textContent = `BUY ALLY [$${cost}] (${game.teammateRoster.length})`;
        dom.btnBuyTeammate.disabled = !canAfford;
        dom.btnBuyTeammate.classList.toggle('opacity-40', !canAfford);
      }

      if (dom.btnTeammateBuyMore) {
        dom.btnTeammateBuyMore.textContent = `BUY ALLY [$${cost}] (${game.teammateRoster.length})`;
        dom.btnTeammateBuyMore.disabled = !canAfford;
        dom.btnTeammateBuyMore.classList.toggle('opacity-40', !canAfford);
      }
    }

    function purchaseTeammate() {
      const cap = getMaxTeammateCap();
      const cost = getNextTeammateCost();
      if (game.cash < cost) {
        if (dom.upgradeStatus) dom.upgradeStatus.textContent = `NEED $${cost} CASH TO BUY A TEAMMATE`;
        if (dom.teammateStatus) dom.teammateStatus.textContent = `NEED $${cost} CASH TO BUY A TEAMMATE`;
        syncTeammateButtons();
        return;
      }

      game.cash -= cost;
      game.teammatePurchasedCount += 1;
      const profile = createTeammateProfile(game.teammateRoster.length);
      game.teammateRoster.push(profile);
      if (game.teammateSelectedIds.length < cap) {
        game.teammateSelectedIds.push(profile.id);
      }

      soundSys.playPickupEffect();
      pulseHudPlate(dom.hudCashPlate, 'px-snap-anim');
      updateHud();
      if (game.mode === 'upgrades') {
        renderUpgradeChoices();
        if (dom.upgradeStatus) {
          dom.upgradeStatus.textContent = `RECRUITED ${profile.name} (AIM ${profile.aim} • SPD ${profile.speed}) — PRESS [U] TO EQUIP`;
        }
      }
      if (game.mode === 'teammates') {
        renderTeammateMenu();
        if (dom.teammateStatus) {
          dom.teammateStatus.textContent = `RECRUITED ${profile.name} — EQUIP UP TO ${cap} & PRESS SPAWN`;
        }
      }
      syncTeammateButtons();
    }

    function upgradeTeammateProfile(id) {
      const prof = game.teammateRoster.find((t) => t.id === id);
      if (!prof) return;
      const upgCost = 110 + (prof.upgradeLevel - 1) * 75;
      if (game.cash < upgCost) {
        if (dom.teammateStatus) dom.teammateStatus.textContent = `NEED $${upgCost} TO UPGRADE ${prof.name}`;
        return;
      }
      game.cash -= upgCost;
      prof.upgradeLevel += 1;
      prof.aim = Math.min(99, prof.aim + 5);
      prof.speed = Math.min(99, prof.speed + 5);
      prof.agility = Math.min(99, prof.agility + 5);
      prof.firepower = Math.min(99, prof.firepower + 6);

      const liveAlly = game.allies.find((a) => a.profileId === prof.id);
      if (liveAlly) {
        liveAlly.aim = prof.aim;
        liveAlly.speedStat = prof.speed;
        liveAlly.agility = prof.agility;
        liveAlly.firepower = prof.firepower;
        liveAlly.upgradeLevel = prof.upgradeLevel;
        liveAlly.maxHp += 35;
        liveAlly.hp = Math.min(liveAlly.maxHp, liveAlly.hp + 45);
      }

      soundSys.playPickupEffect();
      pulseHudPlate(dom.hudCashPlate, 'px-snap-anim');
      if (dom.teammateStatus) {
        dom.teammateStatus.textContent = `UPGRADED ${prof.name} TO LVL ${prof.upgradeLevel}!`;
      }
      updateHud();
      renderTeammateMenu();
    }

    function cycleTeammateWeapon(id) {
      const prof = game.teammateRoster.find((t) => t.id === id);
      if (!prof) return;
      prof.weaponIdx = (prof.weaponIdx + 1) % WEAPONS.length;
      const liveAlly = game.allies.find((a) => a.profileId === prof.id);
      if (liveAlly) {
        liveAlly.weaponIdx = prof.weaponIdx;
        liveAlly.fireCooldown = 0.08;
      }
      soundSys.playSingleGunshot(WEAPONS[prof.weaponIdx].id);
      if (dom.teammateStatus) {
        dom.teammateStatus.textContent = `${prof.name} SWITCHED TO ${WEAPONS[prof.weaponIdx].name}`;
      }
      renderTeammateMenu();
    }

    function spawnSelectedTeammates() {
      const cap = getMaxTeammateCap();
      const owner = isCurrentUserOwner();
      const chosenIds = game.teammateSelectedIds.slice(0, cap);
      if (chosenIds.length === 0) {
        if (dom.teammateStatus) dom.teammateStatus.textContent = 'SELECT AT LEAST ONE TEAMMATE FIRST';
        return;
      }

      game.allies = [];
      let spawnedCount = 0;

      chosenIds.forEach((id, i) => {
        const prof = game.teammateRoster.find((t) => t.id === id);
        if (!prof) return;
        if (!prof.alive && !owner) {
          return;
        }
        prof.alive = true;
        prof.spawnedThisRound = true;

        const angle = (i / Math.max(1, chosenIds.length)) * Math.PI * 2;
        const posObj = {
          x: game.player.x + Math.cos(angle) * 20,
          y: game.player.y + Math.sin(angle) * 20
        };
        resolveCircleWalls(posObj, 6.8);

        const maxHp = 115 + (prof.upgradeLevel - 1) * 35 + Math.round(prof.agility * 0.4);
        game.allies.push({
          profileId: prof.id,
          name: prof.name,
          x: posObj.x,
          y: posObj.y,
          vx: 0,
          vy: 0,
          radius: 6.8,
          hp: maxHp,
          maxHp,
          aim: prof.aim,
          speedStat: prof.speed,
          agility: prof.agility,
          firepower: prof.firepower,
          weaponIdx: prof.weaponIdx,
          upgradeLevel: prof.upgradeLevel,
          facing: game.player.aimAngle,
          animPhase: i * 1.4,
          flankSign: i % 2 === 0 ? 1 : -1,
          path: [],
          pathTimer: 0,
          fireCooldown: 0.1,
          dashTimer: 0,
          dashCooldown: 0,
          dashDirX: 1,
          dashDirY: 0,
          dodgeTimer: 0,
          recoil: 0,
          muzzleFlash: 0,
          hitFlash: 0,
          invulnTimer: 0.35
        });
        spawnSparkBurst(posObj.x, posObj.y, angle, 12, 30, 110, ['#38bdf8', '#ffffff', '#ffd400'], 0.22);
        spawnedCount++;
      });

      soundSys.playPickupEffect();
      updateHud();
      renderTeammateMenu();
      if (dom.teammateStatus) {
        const slowPct = Math.round((1 - getSpawnedAllyWeightSlowFactor()) * 100);
        dom.teammateStatus.textContent = spawnedCount > 0
          ? `DEPLOYED ${spawnedCount} ALLY SQUAD MEMBER(S) • MOVE SLOW: -${slowPct}%`
          : 'SELECTED TEAMMATES ARE DOWN (BUY ANOTHER OR USE OWNER MODE)';
      }
    }

    function despawnAlliesForEndOfRound() {
      // Teammates persist across rounds until you unequip them.
      // Automatically upgrade each equipped teammate by 1 level if you can afford it,
      // then reposition active allies near the player when the map expands.
      let autoUpgradedCount = 0;
      let totalSpent = 0;

      if (Array.isArray(game.teammateSelectedIds) && game.teammateSelectedIds.length > 0) {
        game.teammateSelectedIds.forEach((id) => {
          const prof = game.teammateRoster.find((t) => t.id === id);
          if (!prof) return;
          const upgCost = 110 + (prof.upgradeLevel - 1) * 75;
          if (game.cash >= upgCost) {
            game.cash -= upgCost;
            totalSpent += upgCost;
            prof.upgradeLevel += 1;
            prof.aim = Math.min(99, prof.aim + 5);
            prof.speed = Math.min(99, prof.speed + 5);
            prof.agility = Math.min(99, prof.agility + 5);
            prof.firepower = Math.min(99, prof.firepower + 6);
            autoUpgradedCount += 1;

            const liveAlly = game.allies.find((a) => a.profileId === prof.id);
            if (liveAlly) {
              liveAlly.aim = prof.aim;
              liveAlly.speedStat = prof.speed;
              liveAlly.agility = prof.agility;
              liveAlly.firepower = prof.firepower;
              liveAlly.upgradeLevel = prof.upgradeLevel;
              liveAlly.maxHp += 35;
              liveAlly.hp = Math.min(liveAlly.maxHp, liveAlly.hp + 45);
            }
          }
        });
      }

      if (autoUpgradedCount > 0) {
        soundSys.playPickupEffect();
        pulseHudPlate(dom.hudCashPlate, 'px-snap-anim');
        if (dom.teammateStatus) {
          dom.teammateStatus.textContent = `AUTO-UPGRADED ${autoUpgradedCount} ALLY(S) (-$${totalSpent})`;
        }
      }

      if (!Array.isArray(game.allies) || game.allies.length === 0) return;
      game.allies.forEach((a, i) => {
        const angle = (i / Math.max(1, game.allies.length)) * Math.PI * 2;
        const posObj = {
          x: game.player.x + Math.cos(angle) * 20,
          y: game.player.y + Math.sin(angle) * 20
        };
        resolveCircleWalls(posObj, a.radius);
        a.x = posObj.x;
        a.y = posObj.y;
        a.path = [];
      });
    }

    function renderTeammateMenu() {
      if (!dom.teammateRosterList) return;
      const cap = getMaxTeammateCap();
      const owner = isCurrentUserOwner();
      const slowPct = Math.round((1 - getSpawnedAllyWeightSlowFactor()) * 100);

      if (dom.teammateCapReadout) {
        dom.teammateCapReadout.textContent = `${game.teammateSelectedIds.length} / ${cap}${owner ? ' [OWNER]' : ''}`;
      }
      if (dom.teammateCashReadout) {
        dom.teammateCashReadout.textContent = `$${String(game.cash).padStart(3, '0')}`;
      }
      if (dom.teammateWeightInfo) {
        dom.teammateWeightInfo.textContent = `EQUIPPED: ${game.teammateSelectedIds.length}/${cap} • ROSTER: ${game.teammateRoster.length} • WEIGHT SLOW: -${slowPct}%`;
      }

      syncTeammateButtons();
      dom.teammateRosterList.innerHTML = '';

      if (game.teammateRoster.length === 0) {
        dom.teammateRosterList.innerHTML = `
          <div class="bg-neutral-950 p-4 shadow-[inset_0_0_0_2px_rgba(255,255,255,0.2)] text-center text-[11px] text-neutral-300 uppercase">
            NO TEAMMATES RECRUITED YET — BUY AN ALLY FOR $${getNextTeammateCost()} TO BUILD YOUR SQUAD.
          </div>
        `;
        return;
      }

      game.teammateRoster.forEach((prof) => {
        const selected = game.teammateSelectedIds.includes(prof.id);
        const deployed = game.allies.some((a) => a.profileId === prof.id);
        const upgCost = 110 + (prof.upgradeLevel - 1) * 75;
        const wep = WEAPONS[prof.weaponIdx] || WEAPONS[0];
        const canSelect = prof.alive || owner;

        const row = document.createElement('div');
        row.className = `bg-neutral-950 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          selected ? 'shadow-[inset_0_0_0_2px_#ffd400]' : 'shadow-[inset_0_0_0_2px_rgba(255,255,255,0.22)]'
        }`;

        row.innerHTML = `
          <div class="space-y-1.5 min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold text-white uppercase">${prof.name}</span>
              <span class="text-[9px] font-bold px-1.5 py-0.5 bg-neutral-900 text-[#ffd400] border border-[#ffd400]/40 uppercase">LVL ${prof.upgradeLevel}</span>
              <span class="text-[9px] font-bold px-1.5 py-0.5 ${
                !prof.alive && !owner
                  ? 'bg-red-950 text-[#ff2a55] border border-[#ff2a55]/50'
                  : deployed
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-400/40'
                    : 'bg-neutral-900 text-neutral-300 border border-white/15'
              } uppercase">
                ${!prof.alive && !owner ? 'FALLEN' : deployed ? 'DEPLOYED' : 'STANDBY'}
              </span>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[9px] font-bold tracking-[0.08em] uppercase">
              <div class="text-neutral-300">AIM: <span class="text-[#ffd400]">${prof.aim}</span></div>
              <div class="text-neutral-300">SPEED: <span class="text-[#38bdf8]">${prof.speed}</span></div>
              <div class="text-neutral-300">DODGE: <span class="text-emerald-300">${prof.agility}</span></div>
              <div class="text-neutral-300">POWER: <span class="text-white">${prof.firepower}</span></div>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            <button type="button" data-tm-toggle="${prof.id}" ${canSelect ? '' : 'disabled'}
                    class="py-1.5 px-2.5 text-[9px] font-bold tracking-[0.1em] uppercase cursor-pointer ${
                      !canSelect
                        ? 'bg-neutral-900 text-neutral-600 cursor-not-allowed'
                        : selected
                          ? 'px-btn'
                          : 'px-btn-ghost'
                    }">
              ${selected ? 'EQUIPPED' : 'EQUIP'}
            </button>
            <button type="button" data-tm-gun="${prof.id}"
                    class="px-btn-ghost py-1.5 px-2 text-[9px] font-bold tracking-[0.1em] uppercase text-[#ffd400] cursor-pointer">
              GUN: ${wep.id.toUpperCase()}
            </button>
            <button type="button" data-tm-upg="${prof.id}" ${game.cash >= upgCost ? '' : 'disabled'}
                    class="py-1.5 px-2.5 text-[9px] font-bold tracking-[0.1em] uppercase cursor-pointer ${
                      game.cash >= upgCost ? 'px-btn-mp' : 'bg-neutral-900 text-neutral-500 cursor-not-allowed'
                    }">
              UPG [$${upgCost}]
            </button>
          </div>
        `;

        const toggleBtn = row.querySelector(`[data-tm-toggle="${prof.id}"]`);
        if (toggleBtn && canSelect) {
          toggleBtn.addEventListener('click', () => {
            const idx = game.teammateSelectedIds.indexOf(prof.id);
            if (idx >= 0) {
              game.teammateSelectedIds.splice(idx, 1);
              const liveIdx = game.allies.findIndex((a) => a.profileId === prof.id);
              if (liveIdx >= 0) game.allies.splice(liveIdx, 1);
              if (dom.teammateStatus) dom.teammateStatus.textContent = `UNEQUIPPED ${prof.name}`;
            } else {
              if (game.teammateSelectedIds.length >= cap) {
                const removedId = game.teammateSelectedIds.shift();
                const liveIdx = game.allies.findIndex((a) => a.profileId === removedId);
                if (liveIdx >= 0) game.allies.splice(liveIdx, 1);
              }
              game.teammateSelectedIds.push(prof.id);
              if (dom.teammateStatus) dom.teammateStatus.textContent = `EQUIPPED ${prof.name} — PRESS SPAWN TO DEPLOY`;
            }
            updateHud();
            renderTeammateMenu();
          });
        }

        const gunBtn = row.querySelector(`[data-tm-gun="${prof.id}"]`);
        if (gunBtn) {
          gunBtn.addEventListener('click', () => cycleTeammateWeapon(prof.id));
        }

        const upgBtn = row.querySelector(`[data-tm-upg="${prof.id}"]`);
        if (upgBtn) {
          upgBtn.addEventListener('click', () => upgradeTeammateProfile(prof.id));
        }

        dom.teammateRosterList.appendChild(row);
      });
    }

    function openTeammateMenu() {
      if (game.mode !== 'playing') return;
      game.mode = 'teammates';
      syncReticleVisibility();
      clearInputFlags();
      if (dom.teammateStatus) {
        dom.teammateStatus.textContent = 'SELECT ALLIES, SWITCH GUNS OR UPGRADE STATS, THEN PRESS SPAWN';
      }
      renderTeammateMenu();
      dom.teammateOverlay.classList.remove('hidden');
      dom.teammateCard.classList.remove('px-card-anim');
      void dom.teammateCard.offsetWidth;
      dom.teammateCard.classList.add('px-card-anim');
      requestAnimationFrame(() => {
        drawSteppedBracketsOnCanvas(dom.teammateBrackets, '#ffd400', 0);
      });
    }

    function closeTeammateMenu() {
      if (game.mode !== 'teammates') return;
      soundSys.startBackgroundMusic(game.wave);
      clearInputFlags();
      dom.teammateOverlay.classList.add('hidden');
      game.mode = 'playing';
      syncReticleVisibility();
      updateHud();
    }

    function applyMaxAllUpgrades() {
      const p = game.player;
      for (let tier = 0; tier < 5; tier++) {
        for (const upg of UPGRADE_POOL) {
          upg.apply(p);
        }
      }
      p.maxHp = Math.max(p.maxHp, 275);
      p.hp = p.maxHp;
      p.armorReduction = Math.min(0.65, Math.max(p.armorReduction, 0.65));
      p.moveSpeedBonus = Math.max(p.moveSpeedBonus, 190);
      p.damageMult = Math.max(p.damageMult, 3.0);
      p.fireRateMult = Math.min(p.fireRateMult, 0.45);
      p.reloadSpeedMult = Math.max(p.reloadSpeedMult, 2.25);
      p.maxTurretCharges = Math.max(p.maxTurretCharges, 6);
      p.turretCharges = p.maxTurretCharges;
      p.overchargeTimer = Math.max(p.overchargeTimer, 20.0);
      WEAPONS.forEach((w, idx) => { p.ammo[idx] = w.magSize; });
      p.reloading = false;

      if (Array.isArray(game.rngUpgrades)) {
        game.rngUpgrades.forEach((u) => { u.bought = true; });
      }

      soundSys.playPickupEffect();
      pulseHudPlate(dom.hudVitalsPlate, 'px-snap-anim');
      pulseHudPlate(dom.hudAmmoPlate, 'px-snap-anim');
      updateHud();
      if (game.mode === 'upgrades') {
        renderUpgradeChoices();
      }
    }

    function applyModLevelChange(targetLevel, statusMessage = '') {
      const clampedLevel = Math.max(1, Math.min(100, parseInt(targetLevel, 10) || 1));
      game.enemies = [];
      game.bullets = [];
      game.particles = [];
      game.casings = [];
      game.decals = [];
      pickups = [];
      startLevel(clampedLevel, true);
      if (dom.modStatus && statusMessage) {
        dom.modStatus.textContent = statusMessage;
      }
      syncModPanelUi();
    }

    function resetRun() {
      clearInputFlags();
      game.score = 0;
      game.cash = 0;
      game.isNewBest = false;
      game.wave = 1;
      game.toSpawn = 0;
      game.spawnTimer = 0;
      game.levelBannerTimer = 0;
      game.hitstopTimer = 0;
      game.rngUpgrades = [];
      game.rerollCost = 35;
      game.teammateRoster = [];
      game.teammatePurchasedCount = 0;
      game.teammateSelectedIds = [];
      game.allies = [];
      game.allySeq = 0;

      dom.hudNewBestBadge.classList.add('hidden');
      dom.levelBanner.classList.add('hidden');
      dom.upgradeOverlay.classList.add('hidden');
      if (dom.teammateOverlay) dom.teammateOverlay.classList.add('hidden');
      if (dom.modOverlay) dom.modOverlay.classList.add('hidden');

      generateHandmadeMapForLevel(1);
      configurePlayerState(worldW * 0.5, worldH * 0.5, false);
      game.enemies = [];
      game.turrets = [];
      game.bullets = [];
      game.particles = [];
      game.casings = [];
      game.decals = [];
      pickups = [];
      game.camX = Math.max(0, Math.min(worldW - INTERNAL_W, game.player.x - INTERNAL_W * 0.5));
      game.camY = Math.max(0, Math.min(worldH - INTERNAL_H, game.player.y - INTERNAL_H * 0.5));
      soundSys.changeRoundMusic(1);
      startLevel(1, false);
    }

    // ---------------- REALTIME MULTIPLAYER CLIENT ----------------
    const mpUI = {
      overlay: document.getElementById('multiplayer-overlay'), status: document.getElementById('mp-status'),
      home: document.getElementById('mp-home'), create: document.getElementById('mp-create-panel'), browse: document.getElementById('mp-browse-panel'), room: document.getElementById('mp-room-panel'),
      list: document.getElementById('mp-lobby-list'), roomName: document.getElementById('mp-room-name'), roomInfo: document.getElementById('mp-room-info'), roomPlayers: document.getElementById('mp-room-players'),
      back: document.getElementById('mp-back'), close: document.getElementById('mp-close')
    };
    const MP_STALE_MS = 2500;
    const mpState = {
      api: null, lobbyId: null, lobby: null, isHost: false,
      unsubList: null, unsubRoom: null, unsubOwners: null, unsubReports: null, unsubDirector: null, unsubShots: null,
      remote: {}, shotQueue: [], lastSend: 0, lastOwnerPub: 0, lastRepPub: 0, lastShotPub: 0,
      seenShots: new Set(), startedSignal: 0, session: null, roundEnded: false,
      wave: 0, total: 0, counter: 0, localSpawned: 0, spawnTimer: 0,
      director: null, dirDirty: false, dirSeq: 0,
      ownerSnaps: {}, ownerDirty: false, ownerSeq: 0,
      deadKnown: new Set(), deadOut: [], smashOut: [], hitTotals: {}, appliedHits: {},
      reports: {}, reportedIds: {}, repOutDirty: false, reportsIn: {}, reportsDirty: false, appliedReports: {},
      remoteInvuln: {}, enemySeq: 0
    };
    let mpAliveNow = [];
    let mpFrameProxies = [];
    let mpDetSpawn = false;
    let mpDownEl = null;

    const mpSelfUid = () => (mpState.api && mpState.api.uid) || null;
    const mpPlayerName = () => `PLAYER-${String(mpSelfUid() || '').slice(0, 5).toUpperCase()}`;
    const mpShow = (panel) => { for (const p of [mpUI.home, mpUI.create, mpUI.browse, mpUI.room]) p.classList.add('hidden'); panel.classList.remove('hidden'); };
    const mpStatus = (msg, bad = false) => { mpUI.status.textContent = msg; mpUI.status.style.color = bad ? '#ff5267' : '#ffd400'; };
    const mpSetInLobby = (on) => { mpUI.back.classList.toggle('hidden', on); mpUI.close.classList.toggle('hidden', on); };
    const mpSafeArr = (v) => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []);
    const mpSafeClone = (value) => { try { return JSON.parse(JSON.stringify(value)); } catch (_) { return null; } };
    const mpHash = (str) => {
      let h = 2166136261;
      const t = String(str);
      for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    };
    const mpStopWatchers = () => {
      for (const k of ['unsubList', 'unsubRoom', 'unsubOwners', 'unsubReports', 'unsubDirector', 'unsubShots']) {
        if (typeof mpState[k] === 'function') mpState[k]();
        mpState[k] = null;
      }
    };
    function mpShowDown(on) {
      if (!mpDownEl) {
        mpDownEl = document.createElement('div');
        mpDownEl.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:50;background:#000;border:2px solid #ff5267;color:#ff5267;padding:8px 14px;font-size:12px;letter-spacing:.08em;display:none;pointer-events:none;';
        mpDownEl.textContent = 'DOWN - YOUR TEAM IS STILL FIGHTING';
        document.body.appendChild(mpDownEl);
      }
      mpDownEl.style.display = on ? 'block' : 'none';
    }
    function mpResetSession() {
      mpStopWatchers();
      mpState.lobbyId = null; mpState.lobby = null; mpState.isHost = false; mpState.remote = {};
      mpState.shotQueue = []; mpState.seenShots.clear(); mpState.session = null; mpState.roundEnded = false;
      mpState.wave = 0; mpState.total = 0; mpState.counter = 0; mpState.localSpawned = 0;
      mpState.director = null; mpState.ownerSnaps = {}; mpState.reportsIn = {};
      mpState.reports = {}; mpState.reportedIds = {}; mpState.appliedReports = {};
      mpState.deadKnown = new Set(); mpState.deadOut = []; mpState.smashOut = [];
      mpState.hitTotals = {}; mpState.appliedHits = {}; mpState.remoteInvuln = {};
      mpAliveNow = []; mpFrameProxies = [];
      mpShowDown(false);
      mpSetInLobby(false);
    }

    const mpOpen = async () => {
      if (mpUI.overlay) mpUI.overlay.classList.add('hidden');
      return;
    };

    function mpAliveUids() {
      const me = mpSelfUid();
      const out = [];
      if (!me) return out;
      if (game.player.hp > 0) out.push(me);
      const now = performance.now();
      for (const [uid, pl] of Object.entries(mpState.remote)) {
        if (pl.alive === false) continue;
        if (now - (pl._t || 0) > MP_STALE_MS) continue;
        out.push(uid);
      }
      return out.sort();
    }
    function mpOwnerOf(e) {
      const alive = mpAliveNow.length ? mpAliveNow : [mpSelfUid()];
      if (e._own && alive.includes(e._own)) return e._own;
      return alive[mpHash(String(e._id)) % alive.length];
    }
    const mpOwnsEnemy = (e) => !mpState.lobbyId || mpOwnerOf(e) === mpSelfUid();
    const mpIsDirector = () => mpAliveNow[0] === mpSelfUid();

    function mpWithSeed(seed, fn) {
      const real = Math.random;
      let st = seed >>> 0;
      Math.random = () => {
        st = (st + 0x6D2B79F5) >>> 0;
        let t = st;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      try { return fn(); } finally { Math.random = real; }
    }
    function mpPickType(wave, roll) {
      if (wave === 1) return roll < 0.45 ? 'stalker' : roll < 0.72 ? 'striker' : roll < 0.9 ? 'spitter' : 'phantom';
      if (wave === 2) return roll < 0.28 ? 'stalker' : roll < 0.5 ? 'striker' : roll < 0.7 ? 'spitter' : roll < 0.86 ? 'phantom' : 'brute';
      if (wave === 100) return roll < 0.18 ? 'stalker' : roll < 0.34 ? 'striker' : roll < 0.5 ? 'spitter' : roll < 0.66 ? 'phantom' : roll < 0.82 ? 'mortar' : roll < 0.92 ? 'warden' : 'brute';
      return roll < 0.2 ? 'stalker' : roll < 0.36 ? 'striker' : roll < 0.52 ? 'spitter' : roll < 0.68 ? 'phantom' : roll < 0.84 ? 'mortar' : roll < 0.94 ? 'warden' : 'brute';
    }
    function mpSpawnDet(k) {
      const id = `w${mpState.wave}-${k}`;
      const before = game.enemies.length;
      mpWithSeed(mpHash(id), () => {
        const roll = Math.random();
        mpDetSpawn = true;
        try { spawnEnemy(mpPickType(game.wave, roll)); } finally { mpDetSpawn = false; }
      });
      if (game.enemies.length > before) game.enemies[game.enemies.length - 1]._id = id;
    }

    function mpEnterWave(wave, fresh) {
      const st = mpState;
      const prev = st.wave;
      if (!fresh && prev > 0) addScorePoints(prev * 250);
      st.wave = wave; st.counter = 0; st.localSpawned = 0; st.spawnTimer = 0.6;
      st.deadKnown = new Set(); st.deadOut = []; st.smashOut = [];
      st.reportedIds = {}; st.reports = {}; st.appliedReports = {};
      game.enemies.length = 0;
      game.bullets.length = 0;
      mpWithSeed(mpHash('map-' + wave), () => {
        if (fresh) { startNewRun(); if (wave > 1) startLevel(wave, true); }
        else startLevel(wave, true);
      });
      game.enemies.forEach((e, i) => { if (e._id === undefined) e._id = `w${wave}-b${i}`; });
      st.total = game.toSpawn;
    }
    function mpWriteDirector() {
      const st = mpState;
      if (!st.lobbyId || !st.api) return;
      st.dirSeq++;
      st.api.writeDirector(st.lobbyId, { session: st.session, wave: st.wave, counter: st.counter, uid: mpSelfUid(), seq: st.dirSeq }).catch(() => {});
    }
    function mpDirectorTick(dt) {
      const st = mpState;
      if (st.counter < st.total) {
        st.spawnTimer -= dt;
        const cap = game.wave === 100 ? 28 : 18;
        if (st.spawnTimer <= 0 && game.enemies.length < cap) {
          st.counter++;
          st.spawnTimer = game.wave === 100 ? 0.42 : Math.max(0.35, 0.95 - game.wave * 0.05);
          mpWriteDirector();
        }
      } else if (game.enemies.length === 0) {
        if (game.wave >= 100) { mpRoundOver(); return; }
        mpEnterWave(st.wave + 1, false);
        mpWriteDirector();
      }
    }
    function mpRoundOver() {
      const st = mpState;
      if (st.roundEnded) return;
      st.roundEnded = true;
      if (st.isHost) st.api.updateLobby(st.lobbyId, { status: 'waiting', round: Math.max(1, st.wave) }).catch(() => {});
      if (typeof showDeathModalWithCountUp === 'function') showDeathModalWithCountUp();
    }
    function mpRestartOrLobby() {
      mpShowDown(false);
      if (mpState.lobbyId) {
        dom.modalOverlay.classList.add('hidden');
        mpOpen();
        return;
      }
      startNewRun();
    }

    function mpReportHit(e, dmg) {
      const st = mpState;
      const id = e._id;
      st.reports[id] = (st.reports[id] || 0) + dmg;
      st.reportedIds[id] = {
        score: e.scoreVal || 150,
        cash: (e.type === 'boss' || e.type === 'final_boss') ? 160 : (e.type === 'brute' ? 35 : 18)
      };
      st.repOutDirty = true;
    }
    function mpRecordDead(id) {
      const st = mpState;
      if (st.deadKnown.has(id)) return;
      st.deadKnown.add(id);
      st.deadOut.push(id);
      if (st.deadOut.length > 400) st.deadOut.splice(0, st.deadOut.length - 300);
    }
    function mpKillOwned(e) {
      const i = game.enemies.indexOf(e);
      if (i >= 0) game.enemies.splice(i, 1);
      mpRecordDead(e._id);
      spawnSparkBurst(e.x, e.y, 0, 14, 40, 170, ['#ffffff', '#ffd400', '#ff2a55'], 0.3);
    }
    function mpMarkDead(id) {
      const st = mpState;
      if (st.deadKnown.has(id)) return;
      st.deadKnown.add(id);
      const idx = game.enemies.findIndex((e) => e._id === id);
      if (idx >= 0) game.enemies.splice(idx, 1);
      const credit = st.reportedIds[id];
      if (credit) {
        addScorePoints(credit.score);
        addKillCash(credit.cash);
        delete st.reportedIds[id];
      }
    }
    function mpRecordSmash(r, c, addSpawn) {
      const st = mpState;
      st.smashOut.push({ r, c, addSpawn: !!addSpawn });
      st.repOutDirty = true;
    }

    document.getElementById('btn-multiplayer')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      mpOpen();
    });
    document.getElementById('mp-broken-close')?.addEventListener('click', () => mpUI.overlay.classList.add('hidden'));
    document.getElementById('mp-close')?.addEventListener('click', () => mpUI.overlay.classList.add('hidden'));
    document.getElementById('mp-back')?.addEventListener('click', () => { mpShow(mpUI.home); mpSetInLobby(false); });
    document.getElementById('mp-create-open')?.addEventListener('click', () => mpShow(mpUI.create));
    document.getElementById('mp-browse-open')?.addEventListener('click', () => {
      mpShow(mpUI.browse);
      mpStartBrowse();
    });

    function mpRenderLobbyList(lobbiesObj) {
      if (!mpUI.list) return;
      const entries = Object.values(lobbiesObj || {}).filter((l) => l && l.id);
      if (!entries.length) {
        mpUI.list.innerHTML = '<div class="text-neutral-500">NO ACTIVE LOBBIES FOUND.</div>';
        return;
      }
      entries.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      mpUI.list.innerHTML = '';
      for (const l of entries) {
        const pCount = Object.keys(l.players || {}).length;
        const maxP = Number(l.maxPlayers || 4);
        const row = document.createElement('div');
        row.className = 'flex items-center justify-between gap-2 bg-neutral-950 border border-white/20 p-2';
        row.innerHTML = `
          <div>
            <div class="text-white font-bold uppercase">${String(l.name || 'LOBBY').replace(/[<>&]/g, '')}</div>
            <div class="text-[9px] text-neutral-400">${pCount}/${maxP} PLAYERS • ${String(l.status || 'waiting').toUpperCase()}</div>
          </div>
        `;
        const joinBtn = document.createElement('button');
        joinBtn.type = 'button';
        joinBtn.className = 'px-btn px-3 py-1.5 text-[10px] font-bold uppercase cursor-pointer';
        joinBtn.textContent = pCount >= maxP ? 'FULL' : 'JOIN';
        joinBtn.disabled = pCount >= maxP;
        joinBtn.addEventListener('click', async () => {
          try {
            mpState.api = mpState.api || await window.deadGroundMPReady;
            mpStatus(`JOINING ${l.name || 'LOBBY'}...`);
            await mpState.api.joinLobby(l.id, mpPlayerName());
            mpEnterRoom(l.id);
          } catch (err) {
            mpStatus(err.message || 'FAILED TO JOIN LOBBY', true);
          }
        });
        row.appendChild(joinBtn);
        mpUI.list.appendChild(row);
      }
    }

    function mpStartBrowse() {
      if (typeof mpState.unsubList === 'function') {
        mpState.unsubList();
        mpState.unsubList = null;
      }
      if (!mpState.api) {
        if (mpUI.list) mpUI.list.innerHTML = '<div class="text-neutral-500">CONNECTING...</div>';
        return;
      }
      mpState.unsubList = mpState.api.listLobbies((data) => {
        mpRenderLobbyList(data);
      });
    }

    function mpRenderRoom(lobby) {
      if (!lobby) {
        mpResetSession();
        mpShow(mpUI.home);
        mpStatus('LOBBY CLOSED');
        return;
      }
      mpState.lobby = lobby;
      mpState.isHost = lobby.host === mpSelfUid();
      const players = lobby.players || {};
      const playerList = Object.values(players).filter(Boolean);
      const maxP = Number(lobby.maxPlayers || 4);

      const playBtn = document.getElementById('mp-room-play');
      const hintEl = document.getElementById('mp-room-hint');
      if (playBtn) {
        if (mpState.isHost) {
          playBtn.disabled = false;
          playBtn.classList.remove('opacity-40', 'cursor-not-allowed');
          playBtn.textContent = 'START GAME';
        } else if (lobby.status === 'playing') {
          playBtn.disabled = false;
          playBtn.classList.remove('opacity-40', 'cursor-not-allowed');
          playBtn.textContent = 'JOIN ACTIVE GAME';
        } else {
          playBtn.disabled = true;
          playBtn.classList.add('opacity-40', 'cursor-not-allowed');
          playBtn.textContent = 'WAITING FOR HOST...';
        }
      }
      if (hintEl) {
        hintEl.textContent = mpState.isHost
          ? 'You are the host. Press START GAME to launch the match for everyone.'
          : 'Only the host can start the lobby. Wait for the host to start.';
      }

      if (mpUI.roomName) mpUI.roomName.textContent = lobby.name || 'LOBBY';
      if (mpUI.roomInfo) {
        mpUI.roomInfo.textContent = `ROOM ID: ${lobby.id} • ${playerList.length}/${maxP} PLAYERS • ${mpState.isHost ? 'HOST' : 'CLIENT'} • ${String(lobby.status || 'waiting').toUpperCase()}`;
      }
      if (mpUI.roomPlayers) {
        mpUI.roomPlayers.innerHTML = '';
        for (const pl of playerList) {
          const line = document.createElement('div');
          const isMe = pl.uid === mpSelfUid();
          const isRoomHost = pl.uid === lobby.host;
          line.textContent = `${pl.name || pl.uid}${isMe ? ' (YOU)' : ''}${isRoomHost ? ' [HOST]' : ''}`;
          mpUI.roomPlayers.appendChild(line);
        }
      }
    }

    function mpEnterRoom(lobbyId) {
      if (typeof mpState.unsubRoom === 'function') {
        mpState.unsubRoom();
        mpState.unsubRoom = null;
      }
      if (typeof mpState.unsubOwners === 'function') { mpState.unsubOwners(); mpState.unsubOwners = null; }
      if (typeof mpState.unsubReports === 'function') { mpState.unsubReports(); mpState.unsubReports = null; }
      if (typeof mpState.unsubDirector === 'function') { mpState.unsubDirector(); mpState.unsubDirector = null; }
      if (typeof mpState.unsubShots === 'function') { mpState.unsubShots(); mpState.unsubShots = null; }

      mpState.lobbyId = lobbyId;
      mpShow(mpUI.room);
      mpSetInLobby(true);
      mpStatus('CONNECTED TO LOBBY');

      if (mpState.api) {
        const me = mpSelfUid();
        mpState.unsubRoom = mpState.api.watchLobby(lobbyId, (lobby) => {
          mpRenderRoom(lobby);
          if (lobby && lobby.players) {
            const now = performance.now();
            for (const [uid, pl] of Object.entries(lobby.players)) {
              if (!pl || uid === me) continue;
              const prev = mpState.remote[uid] || {};
              mpState.remote[uid] = {
                ...prev,
                ...pl,
                uid,
                targetX: typeof pl.x === 'number' ? pl.x : (prev.targetX ?? prev.x ?? 0),
                targetY: typeof pl.y === 'number' ? pl.y : (prev.targetY ?? prev.y ?? 0),
                x: typeof prev.x === 'number' ? prev.x : (pl.x ?? 0),
                y: typeof prev.y === 'number' ? prev.y : (pl.y ?? 0),
                _t: now
              };
            }
          }
          if (lobby && lobby.status === 'playing' && game.mode !== 'playing' && !mpUI.overlay.classList.contains('hidden')) {
            mpUI.overlay.classList.add('hidden');
            dom.modalOverlay.classList.add('hidden');
            mpShowDown(false);
            resetRun();
            game.mode = 'playing';
            syncReticleVisibility();
            updateHud();
          }
        });

        if (typeof mpState.api.watchDirector === 'function') {
          mpState.unsubDirector = mpState.api.watchDirector(lobbyId, (dir) => {
            if (!dir || dir.uid === me) return;
            mpState.director = dir;
            mpState.dirDirty = true;
          });
        }

        if (typeof mpState.api.watchOwners === 'function') {
          mpState.unsubOwners = mpState.api.watchOwners(lobbyId, (ownersMap) => {
            if (!ownersMap || typeof ownersMap !== 'object') return;
            for (const [ownerUid, snap] of Object.entries(ownersMap)) {
              if (ownerUid === me || !snap) continue;
              mpState.ownerSnaps[ownerUid] = snap;
              mpState.ownerDirty = true;
            }
          });
        }

        if (typeof mpState.api.watchReports === 'function') {
          mpState.unsubReports = mpState.api.watchReports(lobbyId, (allReports) => {
            if (!allReports || typeof allReports !== 'object') return;
            for (const [repUid, repData] of Object.entries(allReports)) {
              if (repUid === me || !repData) continue;
              mpState.reportsIn[repUid] = repData;
              mpState.reportsDirty = true;
            }
          });
        }

        if (typeof mpState.api.watchShots === 'function') {
          mpState.unsubShots = mpState.api.watchShots(lobbyId, (allShots) => {
            if (!allShots || typeof allShots !== 'object') return;
            for (const [shooterUid, shooterShots] of Object.entries(allShots)) {
              if (shooterUid === me || !shooterShots) continue;
              const list = Array.isArray(shooterShots) ? shooterShots : Object.values(shooterShots);
              for (const s of list) {
                if (!s || !s.id || mpState.seenShots.has(s.id)) continue;
                mpState.seenShots.add(s.id);
                if (mpState.seenShots.size > 600) {
                  const firstKey = mpState.seenShots.values().next().value;
                  mpState.seenShots.delete(firstKey);
                }
                game.bullets.push({
                  fromPlayer: true,
                  ownerUid: shooterUid,
                  x: s.x,
                  y: s.y,
                  vx: s.vx,
                  vy: s.vy,
                  damage: s.damage || 22,
                  color: s.color || '#ffd400',
                  radius: s.radius || 1.8,
                  life: 1.15
                });
              }
            }
          });
        }
      }
    }

    function mpSyncFrame(dt) {
      if (!mpState.lobbyId || !mpState.api) return;
      const now = performance.now();
      const me = mpSelfUid();
      const p = game.player;

      // Smoothly interpolate remote players toward latest Firebase state
      for (const [uid, rem] of Object.entries(mpState.remote)) {
        if (uid === me) continue;
        if (now - (rem._t || 0) > 6500) {
          delete mpState.remote[uid];
          continue;
        }
        const tx = typeof rem.targetX === 'number' ? rem.targetX : (rem.x || 0);
        const ty = typeof rem.targetY === 'number' ? rem.targetY : (rem.y || 0);
        const cx = typeof rem.x === 'number' ? rem.x : tx;
        const cy = typeof rem.y === 'number' ? rem.y : ty;
        const lerpRate = Math.min(1, dt * 18);
        rem.x = cx + (tx - cx) * lerpRate;
        rem.y = cy + (ty - cy) * lerpRate;
      }

      // Send local player transform fast (~22Hz) when active in match
      if (game.mode === 'playing' && now - mpState.lastSend >= 45) {
        mpState.lastSend = now;
        mpState.api.updatePlayer(mpState.lobbyId, {
          name: mpPlayerName(),
          x: Math.round(p.x * 10) / 10,
          y: Math.round(p.y * 10) / 10,
          aim: Math.round(p.aimAngle * 1000) / 1000,
          hp: Math.max(0, Math.round(p.hp)),
          alive: p.hp > 0 && game.mode === 'playing',
          dashing: p.dashTimer > 0,
          weapon: p.weaponIdx
        }).catch(() => {});
      }

      // Publish outgoing player bullets so teammates see shots in real time
      if (mpState.shotQueue.length > 0 && now - mpState.lastShotPub >= 55 && typeof mpState.api.publishShots === 'function') {
        mpState.lastShotPub = now;
        const batch = mpState.shotQueue.splice(0, 24);
        mpState.api.publishShots(mpState.lobbyId, batch).catch(() => {});
      }

      // Apply incoming director spawn/wave state
      if (mpState.dirDirty && mpState.director && mpState.director.uid !== me) {
        mpState.dirDirty = false;
        const dWave = Number(mpState.director.wave || 1);
        const dCounter = Number(mpState.director.counter || 0);
        if (mpState.wave === 0) {
          mpState.wave = dWave;
          mpState.total = 6 + dWave * 3;
        } else if (dWave > mpState.wave) {
          mpEnterWave(dWave, false);
        }
        while (mpState.counter < dCounter) {
          mpState.counter++;
          mpSpawnDet(mpState.counter);
        }
      }

      // Apply remote damage & death reports onto enemies
      if (mpState.reportsDirty) {
        mpState.reportsDirty = false;
        for (const [repUid, repData] of Object.entries(mpState.reportsIn)) {
          if (repUid === me || !repData) continue;
          const hits = repData.hits || {};
          for (const [eid, dmgVal] of Object.entries(hits)) {
            const key = `${repUid}:${eid}`;
            const prevApplied = mpState.appliedHits[key] || 0;
            const totalDmg = Number(dmgVal || 0);
            if (totalDmg > prevApplied) {
              const delta = totalDmg - prevApplied;
              mpState.appliedHits[key] = totalDmg;
              const enemy = game.enemies.find((en) => en._id === eid);
              if (enemy) {
                enemy.hp -= delta;
                enemy.hitFlash = 0.07;
                if (enemy.hp <= 0) {
                  mpMarkDead(eid);
                }
              }
            }
          }
          const deadList = Array.isArray(repData.dead) ? repData.dead : [];
          for (const deadId of deadList) {
            mpMarkDead(deadId);
          }
        }
      }

      // Publish local hit/death/smash reports when dirty (~11Hz)
      if ((mpState.repOutDirty || mpState.deadOut.length > 0 || mpState.smashOut.length > 0) && now - mpState.lastRepPub >= 90) {
        mpState.lastRepPub = now;
        mpState.repOutDirty = false;
        const deadPayload = mpState.deadOut.slice(-80);
        const smashPayload = mpState.smashOut.splice(0, 40);
        mpState.api.publishReports(mpState.lobbyId, {
          hits: { ...mpState.reports },
          dead: deadPayload,
          smashes: smashPayload,
          updatedAt: now
        }).catch(() => {});
      }

      // Sync owned monsters to Firebase and interpolate non-owned monsters smoothly
      mpAliveNow = mpAliveUids();
      const ownedEnemies = game.enemies.filter((en) => en._id && mpOwnsEnemy(en));
      if (now - mpState.lastOwnerPub >= 75) {
        mpState.lastOwnerPub = now;
        mpState.ownerSeq++;
        const compactList = ownedEnemies.slice(0, 32).map((en) => ({
          id: en._id,
          type: en.type,
          x: Math.round(en.x * 10) / 10,
          y: Math.round(en.y * 10) / 10,
          vx: Math.round((en.vx || 0) * 10) / 10,
          vy: Math.round((en.vy || 0) * 10) / 10,
          hp: Math.max(0, Math.round(en.hp)),
          maxHp: Math.round(en.maxHp || 100),
          facing: Math.round((en.facing || 0) * 100) / 100
        }));
        mpState.api.publishOwner(mpState.lobbyId, {
          uid: me,
          seq: mpState.ownerSeq,
          wave: game.wave,
          enemies: compactList,
          ts: now
        }).catch(() => {});
      }

      // Apply remote owner snapshots for enemies owned by other players
      const remoteEnemyMap = new Map();
      for (const [ownerUid, snap] of Object.entries(mpState.ownerSnaps)) {
        if (ownerUid === me || !snap || !Array.isArray(snap.enemies)) continue;
        for (const re of snap.enemies) {
          if (!re || !re.id) continue;
          if (mpState.deadKnown.has(re.id)) {
            const idx = game.enemies.findIndex((en) => en._id === re.id);
            if (idx >= 0) game.enemies.splice(idx, 1);
            continue;
          }
          remoteEnemyMap.set(re.id, { ...re, _own: ownerUid });
        }
      }

      for (const [eid, re] of remoteEnemyMap.entries()) {
        let localEn = game.enemies.find((en) => en._id === eid);
        if (!localEn) {
          const beforeLen = game.enemies.length;
          mpWithSeed(mpHash(eid), () => {
            mpDetSpawn = true;
            try { spawnEnemy(re.type || 'stalker'); } finally { mpDetSpawn = false; }
          });
          if (game.enemies.length > beforeLen) {
            localEn = game.enemies[game.enemies.length - 1];
            localEn._id = eid;
            localEn.x = re.x;
            localEn.y = re.y;
          }
        }
        if (localEn && !mpOwnsEnemy(localEn)) {
          localEn._own = re._own;
          localEn.type = re.type || localEn.type;
          if (typeof re.maxHp === 'number' && re.maxHp > 0) localEn.maxHp = re.maxHp;
          localEn.targetX = re.x;
          localEn.targetY = re.y;
          if (typeof re.hp === 'number') {
            if (re.hp < localEn.hp) localEn.hitFlash = 0.06;
            localEn.hp = re.hp;
            if (localEn.hp <= 0) {
              mpMarkDead(eid);
            }
          }
          if (typeof re.facing === 'number') {
            localEn.facing = re.facing;
          }
        }
      }

      // Reconcile any unsynced enemies in multiplayer so all clients share the same monster roster
      for (const en of game.enemies) {
        if (!en._id) {
          mpState.enemySeq++;
          en._id = `${me || 'local'}-w${game.wave}-${mpState.enemySeq}`;
        }
      }

      for (const en of game.enemies) {
        if (en._id && !mpOwnsEnemy(en) && typeof en.targetX === 'number' && typeof en.targetY === 'number') {
          const smooth = Math.min(1, dt * 16);
          en.x += (en.targetX - en.x) * smooth;
          en.y += (en.targetY - en.y) * smooth;
          en.animPhase += dt * 11;
        }
      }

      // If director is local and alive, drive deterministic wave/spawning
      if (mpIsDirector() && game.mode === 'playing') {
        if (!mpState.wave) mpEnterWave(Math.max(1, game.wave || 1), false);
        mpDirectorTick(dt);
      }

      // Show down banner if local player is down while teammates are still alive
      const anyTeammateAlive = Object.values(mpState.remote).some((pl) => pl && pl.alive !== false && (now - (pl._t || 0) <= MP_STALE_MS));
      mpShowDown(p.hp <= 0 && anyTeammateAlive);
    }

    function drawRemotePlayers(camX, camY) {
      if (!mpState.lobbyId) return;
      const me = mpSelfUid();
      const now = performance.now();
      for (const [uid, rem] of Object.entries(mpState.remote)) {
        if (!rem || uid === me || rem.alive === false) continue;
        if (now - (rem._t || 0) > 6500) continue;
        const sx = Math.round((rem.x || 0) - camX);
        const sy = Math.round((rem.y || 0) - camY);
        if (sx < -28 || sx > INTERNAL_W + 28 || sy < -28 || sy > INTERNAL_H + 28) continue;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(sx - 5, sy + 5, 10, 3);

        ctx.fillStyle = '#080808';
        ctx.beginPath();
        ctx.arc(sx, sy, 7.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = rem.dashing ? '#ffffff' : '#ffd400';
        ctx.beginPath();
        ctx.arc(sx, sy, 6.2, 0, Math.PI * 2);
        ctx.fill();

        const aim = typeof rem.aim === 'number' ? rem.aim : 0;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(aim);
        ctx.fillStyle = '#e5e5e5';
        ctx.fillRect(4, -2, 8, 4);
        ctx.restore();

        ctx.font = '7px Silkscreen, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd400';
        ctx.fillText(String(rem.name || uid.slice(0, 5)).toUpperCase(), sx, sy - 11);
      }
    }

    document.getElementById('mp-create-submit')?.addEventListener('click', async () => {
      const nameInput = document.getElementById('mp-lobby-name');
      const maxInput = document.getElementById('mp-max-players');
      const lobbyName = (nameInput && nameInput.value) || 'NEW LOBBY';
      const maxPlayers = (maxInput && maxInput.value) || 4;

      try {
        mpStatus('CREATING LOBBY...');
        mpState.api = mpState.api || await window.deadGroundMPReady;
        const created = await mpState.api.createLobby(lobbyName, maxPlayers, mpPlayerName());
        mpEnterRoom(created.id);
      } catch (err) {
        console.error('[DEAD GROUND] Failed to create lobby:', err);
        mpStatus(`CREATE FAILED: ${err.message || 'Check Firebase rules'}`, true);
      }
    });

    document.getElementById('mp-room-play')?.addEventListener('click', async () => {
      if (!mpState.lobbyId || !mpState.api) return;
      const currentStatus = mpState.lobby && mpState.lobby.status;
      if (!mpState.isHost && currentStatus !== 'playing') {
        mpStatus('ONLY THE HOST CAN START THE LOBBY.', true);
        return;
      }
      try {
        if (mpState.isHost) {
          await mpState.api.updateLobby(mpState.lobbyId, { status: 'playing', round: Math.max(1, game.wave || 1) });
        }
        mpUI.overlay.classList.add('hidden');
        dom.modalOverlay.classList.add('hidden');
        mpShowDown(false);
        resetRun();
        game.mode = 'playing';
        syncReticleVisibility();
        updateHud();
      } catch (err) {
        mpStatus(`START FAILED: ${err.message}`, true);
      }
    });

    document.getElementById('mp-room-leave')?.addEventListener('click', async () => {
      const targetId = mpState.lobbyId;
      const api = mpState.api;
      mpResetSession();
      mpShow(mpUI.home);
      mpStatus('LEFT LOBBY');
      if (targetId && api) {
        try {
          await api.leaveLobby(targetId);
        } catch (_) {}
      }
    });

    function showDeathModalWithCountUp() {
      game.mode = 'dead';
      game.deathFlashTimer = 0;
      game.hitstopTimer = 0;
      game.bestCountActive = false;
      syncReticleVisibility();
      if (game.cursedMode) {
        dom.modalKicker.textContent = 'IT CONSUMED THE SIGNAL';
        dom.modalTitle.textContent = 'CURSED FOREVER';
        dom.modalDesc.textContent = 'The final boss fell, yet something ancient remained in the dark...';
      } else {
        dom.modalKicker.textContent = 'RUN TERMINATED';
        dom.modalTitle.textContent = game.isNewBest ? 'NEW BEST SCORE' : 'YOU DIED';
        dom.modalDesc.textContent = game.isNewBest
          ? 'Record broken. Best score locked in yellow.'
          : 'Core shattered. Best score tally incoming.';
      }

      dom.modalStats.classList.remove('hidden');
      dom.modalStats.classList.add('grid');
      dom.statScore.textContent = String(game.score).padStart(6, '0');
      dom.statWave.textContent = String(game.wave).padStart(2, '0');

      const safeHigh = Number.isFinite(game.highScore) ? game.highScore : game.score;
      const safeScore = Number.isFinite(game.score) ? game.score : 0;
      game.bestCountStartVal = Math.max(0, safeHigh - Math.max(450, Math.min(safeHigh, safeScore + 300)));
      game.bestCountTargetVal = safeHigh;
      game.bestCountCurrentVal = game.bestCountStartVal;
      game.bestCountElapsed = 0;
      game.bestCountTickAcc = 0;
      dom.statBest.textContent = String(game.bestCountCurrentVal).padStart(6, '0');

      dom.btnPrimary.textContent = 'PLAY AGAIN';
      dom.btnSecondary.classList.add('hidden');
      dom.modalOverlay.classList.remove('hidden');
      dom.modalCard.classList.remove('px-card-anim');
      void dom.modalCard.offsetWidth;
      dom.modalCard.classList.add('px-card-anim');
      requestAnimationFrame(() => {
        drawSteppedBracketsOnCanvas(dom.modalBrackets, game.isNewBest ? '#ffd400' : '#ffffff', 0);
      });
    }

    async function startNewRun() {
      const currentUser = (window.deadGroundPrivateProfile && window.deadGroundPrivateProfile.uid)
        ? window.deadGroundPrivateProfile
        : null;
      if (!currentUser) {
        syncPlayButtonGate(false);
        if (dom.modalDesc) {
          dom.modalDesc.textContent = 'Use GOOGLE SIGN IN above before pressing PLAY.';
        }
        return;
      }

      try {
        const mpBtn = document.getElementById('btn-multiplayer');
        if (mpBtn) mpBtn.classList.remove('hidden');
        try { soundSys.unlock(); } catch (_) {}
        try { soundSys.startBackgroundMusic(1); } catch (_) {}
        resetRun();
        if (dom.modalOverlay) dom.modalOverlay.classList.add('hidden');
        game.mode = 'playing';
        syncReticleVisibility();
        updateHud();
      } catch (err) {
        console.error('[DEAD GROUND] Failed to start run:', err);
        game.mode = 'start';
        if (dom.modalOverlay) dom.modalOverlay.classList.remove('hidden');
        if (dom.modalDesc) {
          dom.modalDesc.textContent = `START ERROR: ${(err && err.message) || 'Please try pressing PLAY again.'}`;
        }
      }
    }

    function closeUpgradeMenu() {
      if (game.mode !== 'upgrades') return;
      soundSys.startBackgroundMusic(game.wave);
      clearInputFlags();
      if (dom.upgradeOverlay) dom.upgradeOverlay.classList.add('hidden');
      game.mode = 'playing';
      syncReticleVisibility();
      updateHud();
    }

    function openUpgradeMenu() {
      if (game.mode !== 'playing') return;
      game.mode = 'upgrades';
      syncReticleVisibility();
      clearInputFlags();
      if (!Array.isArray(game.rngUpgrades) || game.rngUpgrades.length === 0) {
        rollRngUpgrades();
      }
      if (dom.upgradeStatus) {
        dom.upgradeStatus.textContent = 'SELECT AN UPGRADE, BUY ALLIES, OR PRESS [U] FOR TEAMMATE MENU';
      }
      syncTeammateButtons();
      renderUpgradeChoices();
      dom.upgradeOverlay.classList.remove('hidden');
      dom.upgradeCard.classList.remove('px-card-anim');
      void dom.upgradeCard.offsetWidth;
      dom.upgradeCard.classList.add('px-card-anim');
      requestAnimationFrame(() => {
        drawSteppedBracketsOnCanvas(dom.upgradeBrackets, '#ffd400', 0);
      });
    }

    function syncModPanelUi() {
      if (!dom.modOverlay || !game.mods) return;
      if (dom.modCurrentLevel) {
        dom.modCurrentLevel.textContent = `LVL ${String(game.wave).padStart(2, '0')}`;
      }
      if (dom.modLvlInput) {
        dom.modLvlInput.value = String(game.wave);
      }

      document.querySelectorAll('[data-mod-theme]').forEach((btn) => {
        const active = btn.getAttribute('data-mod-theme') === game.mods.theme;
        btn.className = active
          ? 'px-btn py-1.5 px-2 font-bold tracking-[0.1em] uppercase cursor-pointer'
          : 'px-btn-ghost py-1.5 px-2 font-bold tracking-[0.1em] uppercase cursor-pointer';
      });

      const aggroMap = { calm: 0.5, normal: 1.0, frenzy: 1.8 };
      document.querySelectorAll('[data-mod-aggro]').forEach((btn) => {
        const key = btn.getAttribute('data-mod-aggro');
        const active = Math.abs((game.mods.aggression || 1.0) - (aggroMap[key] || 1.0)) < 0.01;
        btn.className = active
          ? 'px-btn py-1.5 px-2 font-bold tracking-[0.1em] uppercase cursor-pointer'
          : 'px-btn-ghost py-1.5 px-2 font-bold tracking-[0.1em] uppercase cursor-pointer';
      });

      const applyToggleStyle = (btn, label, enabled) => {
        if (!btn) return;
        btn.textContent = `${label}: ${enabled ? 'ON' : 'OFF'}`;
        btn.className = enabled
          ? 'px-btn py-1.5 px-2 font-bold tracking-[0.08em] uppercase cursor-pointer'
          : 'px-btn-ghost py-1.5 px-2 font-bold tracking-[0.08em] uppercase cursor-pointer';
      };

      applyToggleStyle(dom.btnModSpeed, 'SPEED', !!(game.mods && game.mods.speedBoost));
      applyToggleStyle(dom.btnModNoclip, 'NOCLIP', !!(game.mods && game.mods.noclip));
      applyToggleStyle(dom.btnModNoreload, 'NO RELOAD', !!(game.mods && game.mods.noReload));
      applyToggleStyle(dom.btnModNostun, 'NO COOLDOWN', !!(game.mods && game.mods.noCooldownStun));
      applyToggleStyle(dom.btnModGodmode, 'GODMODE', !!(game.mods && game.mods.godmode));
    }

    function isCurrentUserOwner() {
      const prof = window.deadGroundPrivateProfile;
      return !!(prof && (prof.isOwner || prof.uid === OWNER_UID));
    }

    function syncOwnerModAccess(isOwner) {
      const allowed = !!isOwner && isCurrentUserOwner();
      if (dom.btnModPanel) {
        dom.btnModPanel.classList.toggle('hidden', !allowed);
        dom.btnModPanel.disabled = !allowed;
      }
      if (!allowed && dom.modOverlay && !dom.modOverlay.classList.contains('hidden')) {
        dom.modOverlay.classList.add('hidden');
        if (game.mode === 'modding') {
          game.mode = 'playing';
          syncReticleVisibility();
          updateHud();
        }
      }
    }
    window.deadGroundSyncOwnerAccess = syncOwnerModAccess;
    syncOwnerModAccess(false);

    function openModPanel() {
      if (!isCurrentUserOwner()) {
        syncOwnerModAccess(false);
        return;
      }
      if (game.mode !== 'playing' && game.mode !== 'paused') return;
      if (dom.modalOverlay) dom.modalOverlay.classList.add('hidden');
      game.mode = 'modding';
      syncReticleVisibility();
      clearInputFlags();
      if (dom.modStatus) {
        dom.modStatus.textContent = 'MOD PANEL ACTIVE — INSTANT LEVEL, THEME, AGGRESSION & CHEATS';
      }
      syncModPanelUi();
      dom.modOverlay.classList.remove('hidden');
      dom.modCard.classList.remove('px-card-anim');
      void dom.modCard.offsetWidth;
      dom.modCard.classList.add('px-card-anim');
      requestAnimationFrame(() => {
        drawSteppedBracketsOnCanvas(dom.modBrackets, '#ffd400', 0);
      });
    }

    function closeModPanel() {
      if (game.mode !== 'modding') return;
      soundSys.startBackgroundMusic(game.wave);
      clearInputFlags();
      dom.modOverlay.classList.add('hidden');
      game.mode = 'playing';
      syncReticleVisibility();
      updateHud();
    }

    function pauseGame() {
      if (game.mode !== 'playing') return;
      game.mode = 'paused';
      syncReticleVisibility();
      clearInputFlags();
      dom.modalKicker.textContent = 'RUN PAUSED';
      dom.modalTitle.textContent = 'PAUSED';
      dom.modalDesc.textContent = 'Resume combat or restart from level 01.';
      dom.modalStats.classList.remove('hidden');
      dom.modalStats.classList.add('grid');
      dom.statScore.textContent = String(game.score).padStart(6, '0');
      dom.statWave.textContent = String(game.wave).padStart(2, '0');
      dom.statBest.textContent = String(game.highScore).padStart(6, '0');
      dom.btnPrimary.textContent = 'RESUME';
      syncPlayButtonGate(true);
      dom.btnSecondary.classList.remove('hidden');
      const mpBtn = document.getElementById('btn-multiplayer');
      if (mpBtn) mpBtn.classList.add('hidden');
      dom.modalOverlay.classList.remove('hidden');
      dom.modalCard.classList.remove('px-card-anim');
      void dom.modalCard.offsetWidth;
      dom.modalCard.classList.add('px-card-anim');
      requestAnimationFrame(() => {
        drawSteppedBracketsOnCanvas(dom.modalBrackets, '#ffffff', 0);
      });
    }

    function resumeGame() {
      if (game.mode !== 'paused') return;
      const mpBtn = document.getElementById('btn-multiplayer');
      if (mpBtn) mpBtn.classList.remove('hidden');
      soundSys.startBackgroundMusic(game.wave);
      clearInputFlags();
      game.mode = 'playing';
      syncReticleVisibility();
      dom.modalOverlay.classList.add('hidden');
    }

    function updateHud() {
      const p = game.player;
      const wep = WEAPONS[p.weaponIdx] || WEAPONS[0];
      const noReload = !!(game.mods && game.mods.noReload);
      const noStun = !!(game.mods && game.mods.noCooldownStun);

      if (dom.hudWave) dom.hudWave.textContent = String(game.wave).padStart(2, '0');
      if (dom.hudRem) {
        const remaining = Math.max(0, (game.toSpawn || 0) + (game.enemies ? game.enemies.length : 0));
        dom.hudRem.textContent = String(remaining).padStart(2, '0');
      }
      if (dom.hudScore) dom.hudScore.textContent = String(game.score).padStart(6, '0');
      if (dom.hudCash) dom.hudCash.textContent = String(game.cash).padStart(3, '0');
      if (dom.hudBest) dom.hudBest.textContent = String(game.highScore).padStart(6, '0');
      if (dom.hudNewBestBadge) dom.hudNewBestBadge.classList.toggle('hidden', !game.isNewBest);

      if (dom.hudHp) dom.hudHp.textContent = String(Math.max(0, Math.round(p.hp)));
      if (dom.hudHpBar) {
        const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
        dom.hudHpBar.style.width = `${hpPct}%`;
      }

      if (dom.hudDash) {
        dom.hudDash.textContent = p.dashCooldown > 0 ? `${p.dashCooldown.toFixed(1)}S` : 'RDY';
      }
      if (dom.hudDashBar) {
        const maxCd = Math.max(0.25, 1.0 - p.moveSpeedBonus * 0.003);
        const dashPct = p.dashCooldown > 0 ? Math.max(0, Math.min(100, (1 - p.dashCooldown / maxCd) * 100)) : 100;
        dom.hudDashBar.style.width = `${dashPct}%`;
      }

      if (dom.hudTurret) {
        dom.hudTurret.textContent = `${p.turretCharges} / ${p.maxTurretCharges}`;
      }
      if (dom.hudBuffTag) {
        const buffs = [];
        if (p.overchargeTimer > 0) buffs.push(`OVERCHARGE ${p.overchargeTimer.toFixed(1)}S`);
        if (game.allies && game.allies.length > 0) {
          const slowPct = Math.round((1 - getSpawnedAllyWeightSlowFactor()) * 100);
          buffs.push(`ALLIES ${game.allies.length} (-${slowPct}% SPD)`);
        }
        if (game.mods && game.mods.speedBoost) buffs.push('MOD SPD');
        if (game.mods && game.mods.noclip) buffs.push('NOCLIP');
        if (noReload) buffs.push('INF AMMO');
        if (noStun) buffs.push('NO CD');
        if (buffs.length > 0) {
          dom.hudBuffTag.textContent = buffs.join(' • ');
          dom.hudBuffTag.classList.remove('hidden');
        } else {
          dom.hudBuffTag.classList.add('hidden');
        }
      }
    }

    function updateSimulation(dt) {
      game.time += dt;

      if (game.cursedMode) {
        game.cursedWhisperTimer -= dt;
        if (game.cursedWhisperTimer <= 0) {
          game.cursedWhisperTimer = 2.4 + Math.random() * 2.2;
          triggerGlitch(0.85, 0.22, 3.2);
          soundSys.playHurtEffect();
        }
      }

      if (game.levelBannerTimer > 0) {
        game.levelBannerTimer = Math.max(0, game.levelBannerTimer - dt);
        if (game.levelBannerTimer === 0 && dom.levelBanner) {
          dom.levelBanner.classList.add('hidden');
        }
      }

      if (game.shakeMag > 0) {
        game.shakeMag = Math.max(0, game.shakeMag - dt * 22);
        const targetShakeX = (Math.random() * 2 - 1) * game.shakeMag;
        const targetShakeY = (Math.random() * 2 - 1) * game.shakeMag;
        const shakeLerp = 1 - Math.pow(0.0004, dt);
        game.shakeOffsetX += (targetShakeX - game.shakeOffsetX) * shakeLerp;
        game.shakeOffsetY += (targetShakeY - game.shakeOffsetY) * shakeLerp;
      } else {
        const settleLerp = 1 - Math.pow(0.0005, dt);
        game.shakeOffsetX += (0 - game.shakeOffsetX) * settleLerp;
        game.shakeOffsetY += (0 - game.shakeOffsetY) * settleLerp;
      }

      const normMouseX = Math.max(-1, Math.min(1, (game.mouseScreenX / INTERNAL_W) * 2 - 1));
      const normMouseY = Math.max(-1, Math.min(1, (game.mouseScreenY / INTERNAL_H) * 2 - 1));
      const targetParallaxX = -normMouseX * 8;
      const targetParallaxY = -normMouseY * 6;
      const uiParallaxLerp = 1 - Math.pow(0.0012, dt);
      game.uiParallaxX += (targetParallaxX - game.uiParallaxX) * uiParallaxLerp;
      game.uiParallaxY += (targetParallaxY - game.uiParallaxY) * uiParallaxLerp;

      if (dom.hudTop) {
        dom.hudTop.style.transform = `translate3d(${game.uiParallaxX.toFixed(2)}px, ${game.uiParallaxY.toFixed(2)}px, 0)`;
      }
      if (dom.hudBottom) {
        dom.hudBottom.style.transform = `translate3d(${(-game.uiParallaxX * 0.85).toFixed(2)}px, ${(-game.uiParallaxY * 0.85).toFixed(2)}px, 0)`;
      }
      if (game.glitchTimer > 0) {
        game.glitchTimer = Math.max(0, game.glitchTimer - dt);
        if (game.glitchTimer === 0) game.glitchIntensity = 0;
      }

      if (game.mode === 'dying') {
        if (game.deathFlashTimer > 0) game.deathFlashTimer = Math.max(0, game.deathFlashTimer - dt);
        game.deathTimer -= dt;
        const slowDt = dt * 0.55;
        for (let i = game.particles.length - 1; i >= 0; i--) {
          const pt = game.particles[i];
          pt.life -= slowDt;
          if (pt.life <= 0) { game.particles.splice(i, 1); continue; }
          pt.x += pt.vx * slowDt;
          pt.y += pt.vy * slowDt;
          pt.vx *= Math.pow(0.06, slowDt);
          pt.vy *= Math.pow(0.06, slowDt);
        }
        if (game.deathTimer <= 0) {
          game.deathFlashTimer = 0;
          try {
            showDeathModalWithCountUp();
          } catch (_) {
            game.mode = 'dead';
            dom.modalOverlay.classList.remove('hidden');
          }
        }
        return;
      }

      const p = game.player;
      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
      if (p.fireTimer > 0) p.fireTimer = Math.max(0, p.fireTimer - dt);
      if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - dt * 28);
      if (p.muzzleFlash > 0) p.muzzleFlash = Math.max(0, p.muzzleFlash - dt);
      if (p.overchargeTimer > 0) p.overchargeTimer = Math.max(0, p.overchargeTimer - dt);
      if (p.speedBuffTimer > 0) p.speedBuffTimer = Math.max(0, p.speedBuffTimer - dt);
      if (p.rapidBuffTimer > 0) p.rapidBuffTimer = Math.max(0, p.rapidBuffTimer - dt);
      if (p.turretCooldown > 0) p.turretCooldown = Math.max(0, p.turretCooldown - dt);

      for (let i = p.afterimages.length - 1; i >= 0; i--) {
        p.afterimages[i].alpha -= dt * 3.8;
        if (p.afterimages[i].alpha <= 0) p.afterimages.splice(i, 1);
      }

      if (p.reloading && !(game.mods && game.mods.noReload)) {
        p.reloadTimer -= dt * p.reloadSpeedMult;
        if (p.reloadTimer <= 0) {
          p.reloading = false;
          p.reloadTimer = 0;
          p.ammo[p.weaponIdx] = WEAPONS[p.weaponIdx].magSize;
        }
      }

      if (p.dashTimer > 0) {
        p.dashTimer = Math.max(0, p.dashTimer - dt);
        const dashSpeed = 305 + p.moveSpeedBonus * 1.4;
        moveWithWallSlide(p, p.dashDirX * dashSpeed, p.dashDirY * dashSpeed, p.radius, dt);
        if (Math.random() < 0.7) {
          p.afterimages.push({ x: p.x, y: p.y, radius: p.radius, alpha: 0.65 });
        }
      } else {
        let ix = 0;
        let iy = 0;
        if (game.keys['KeyW'] || game.keys['ArrowUp']) iy -= 1;
        if (game.keys['KeyS'] || game.keys['ArrowDown']) iy += 1;
        if (game.keys['KeyA'] || game.keys['ArrowLeft']) ix -= 1;
        if (game.keys['KeyD'] || game.keys['ArrowRight']) ix += 1;
        if (ix !== 0 && iy !== 0) {
          const inv = 1 / Math.SQRT2;
          ix *= inv;
          iy *= inv;
        }
        const modSpeedMult = (game.mods && game.mods.speedBoost) ? 1.55 : 1.0;
        const speedBuffMult = p.speedBuffTimer > 0 ? 1.28 : 1.0;
        const allyWeightMult = getSpawnedAllyWeightSlowFactor();
        const moveSpeed = (126 + p.moveSpeedBonus) * speedBuffMult * modSpeedMult * allyWeightMult;
        p.vx = ix * moveSpeed;
        p.vy = iy * moveSpeed;
        if (p.vx !== 0 || p.vy !== 0) {
          moveWithWallSlide(p, p.vx, p.vy, p.radius, dt);
        }
      }

      const worldMouseX = game.mouseScreenX + game.camX;
      const worldMouseY = game.mouseScreenY + game.camY;
      p.aimAngle = Math.atan2(worldMouseY - p.y, worldMouseX - p.x);

      if (game.mouseDown || game.fireKeyHeld || (game.mods && game.mods.noCooldownStun && (game.mouseDown || game.fireKeyHeld))) {
        trySingleFire(false);
      }

      if (game.toSpawn > 0) {
        game.spawnTimer -= dt;
        const maxActiveEnemies = 18;
        if (game.spawnTimer <= 0 && game.enemies.length < maxActiveEnemies) {
          game.toSpawn--;
          game.spawnTimer = Math.max(0.32, 0.95 - game.wave * 0.045);
          const r = Math.random();
          if (game.wave === 1) {
            spawnEnemy(r < 0.55 ? 'stalker' : 'striker');
          } else if (game.wave === 2) {
            spawnEnemy(r < 0.36 ? 'stalker' : r < 0.72 ? 'striker' : 'spitter');
          } else {
            spawnEnemy(r < 0.22 ? 'stalker' : r < 0.42 ? 'striker' : r < 0.6 ? 'spitter' : r < 0.76 ? 'phantom' : r < 0.9 ? 'mortar' : 'brute');
          }
        }
      } else if (game.enemies.length === 0) {
        addScorePoints(game.wave * 250);
        despawnAlliesForEndOfRound();
        startLevel(game.wave + 1, true);
      }

      // Smart tactical AI allies: A* pathfinding, dodging incoming fire/dashes, weapon switching & combat
      for (let ai = game.allies.length - 1; ai >= 0; ai--) {
        const a = game.allies[ai];
        const spdRatio = Math.max(0.55, a.speedStat / 65);
        const aimRatio = Math.max(0.45, a.aim / 75);
        const dodgeRatio = Math.max(0.4, a.agility / 75);
        const pwrRatio = Math.max(0.65, a.firepower / 70) * (1 + (a.upgradeLevel - 1) * 0.22);

        a.animPhase += dt * (10 * spdRatio);
        if (a.hitFlash > 0) a.hitFlash = Math.max(0, a.hitFlash - dt);
        if (a.invulnTimer > 0) a.invulnTimer = Math.max(0, a.invulnTimer - dt);
        if (a.recoil > 0) a.recoil = Math.max(0, a.recoil - dt * 24);
        if (a.muzzleFlash > 0) a.muzzleFlash = Math.max(0, a.muzzleFlash - dt);
        if (a.fireCooldown > 0) a.fireCooldown = Math.max(0, a.fireCooldown - dt);
        if (a.dashCooldown > 0) a.dashCooldown = Math.max(0, a.dashCooldown - dt);

        // Adaptive weapon choice based on nearest enemy distance & crowd size
        let nearestEnemy = null;
        let bestEnemyDist = Infinity;
        let nearbyCrowd = 0;
        for (const en of game.enemies) {
          const d = Math.hypot(en.x - a.x, en.y - a.y);
          if (d < 85) nearbyCrowd++;
          if (d < bestEnemyDist) {
            bestEnemyDist = d;
            nearestEnemy = en;
          }
        }

        const profRef = game.teammateRoster.find((t) => t.id === a.profileId);
        if (profRef && profRef.weaponIdx !== a.weaponIdx) {
          a.weaponIdx = profRef.weaponIdx;
        } else if (nearestEnemy) {
          const idealGun = bestEnemyDist < 72 || nearbyCrowd >= 3 ? 1 : bestEnemyDist > 165 ? 2 : 0;
          if (a.weaponIdx !== idealGun && Math.random() < dt * (1.2 + dodgeRatio)) {
            a.weaponIdx = idealGun;
            if (profRef) profRef.weaponIdx = idealGun;
          }
        }

        // Dodge/dash when enemy projectiles or lunging monsters come close (scaled by agility stat)
        if (a.dashTimer <= 0 && a.dashCooldown <= 0) {
          let threatAngle = null;
          for (const b of game.bullets) {
            if (b.fromPlayer) continue;
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            if (d < 52) {
              const incomingDot = ((a.x - b.x) * b.vx + (a.y - b.y) * b.vy) / Math.max(1, d * Math.hypot(b.vx, b.vy));
              if (incomingDot > 0.55) {
                threatAngle = Math.atan2(-b.vy, -b.vx) + Math.PI * 0.5 * a.flankSign;
                break;
              }
            }
          }
          if (!threatAngle && nearestEnemy && bestEnemyDist < 54 && (nearestEnemy.lungeTimer > 0 || nearestEnemy.chargeTimer > 0 || nearestEnemy.telegraphTimer > 0)) {
            threatAngle = Math.atan2(a.y - nearestEnemy.y, a.x - nearestEnemy.x) + Math.PI * 0.35 * a.flankSign;
          }
          if (threatAngle !== null && Math.random() < Math.min(0.95, 0.32 * dodgeRatio + dt * 5)) {
            a.dashDirX = Math.cos(threatAngle);
            a.dashDirY = Math.sin(threatAngle);
            a.dashTimer = 0.14;
            a.dashCooldown = Math.max(0.45, 1.55 - dodgeRatio * 0.65);
            a.invulnTimer = Math.max(a.invulnTimer, 0.18);
            spawnSparkBurst(a.x, a.y, threatAngle + Math.PI, 8, 30, 105, ['#38bdf8', '#ffffff'], 0.16);
          }
        }

        if (a.dashTimer > 0) {
          a.dashTimer = Math.max(0, a.dashTimer - dt);
          const dashSpd = (210 + a.speedStat * 1.45);
          moveWithWallSlide(a, a.dashDirX * dashSpd, a.dashDirY * dashSpd, a.radius, dt);
        } else {
          // Tactical goal: engage enemy at smart range or regroup near player when no threats remain
          const orbitAngle = (ai / Math.max(1, game.allies.length)) * Math.PI * 2 + game.time * 0.35;
          let goalX = p.x + Math.cos(orbitAngle) * 44;
          let goalY = p.y + Math.sin(orbitAngle) * 44;
          if (nearestEnemy) {
            const toEnemy = Math.atan2(nearestEnemy.y - a.y, nearestEnemy.x - a.x);
            const preferredDist = a.weaponIdx === 1 ? 86 : a.weaponIdx === 2 ? 158 : 124;
            if (bestEnemyDist < preferredDist - 12) {
              // Back away immediately so teammates don't run into enemies and die
              goalX = a.x - Math.cos(toEnemy) * 52;
              goalY = a.y - Math.sin(toEnemy) * 52;
            } else if (bestEnemyDist > preferredDist + 34) {
              const fanAngle = toEnemy + Math.PI + (ai - (game.allies.length - 1) * 0.5) * 0.45;
              goalX = nearestEnemy.x + Math.cos(fanAngle) * preferredDist;
              goalY = nearestEnemy.y + Math.sin(fanAngle) * preferredDist;
            } else {
              const strafeAng = toEnemy + Math.PI * 0.5 * a.flankSign;
              goalX = a.x + Math.cos(strafeAng) * 38;
              goalY = a.y + Math.sin(strafeAng) * 38;
            }
          }

          // Spread out away from other teammates so they don't clump or follow each other
          let allySepX = 0;
          let allySepY = 0;
          for (let oj = 0; oj < game.allies.length; oj++) {
            if (oj === ai) continue;
            const other = game.allies[oj];
            const sdx = a.x - other.x;
            const sdy = a.y - other.y;
            const sd = Math.hypot(sdx, sdy);
            const minAllyDist = 48;
            if (sd > 0.001 && sd < minAllyDist) {
              const push = ((minAllyDist - sd) / minAllyDist) * 1.15;
              allySepX += (sdx / sd) * push;
              allySepY += (sdy / sd) * push;
            }
          }

          // Extra repulsion away from the nearest enemy if too close
          let enemyAvoidX = 0;
          let enemyAvoidY = 0;
          if (nearestEnemy && bestEnemyDist < 68) {
            const awayAng = Math.atan2(a.y - nearestEnemy.y, a.x - nearestEnemy.x);
            const urgency = (68 - bestEnemyDist) / 68;
            enemyAvoidX = Math.cos(awayAng) * urgency * 1.4;
            enemyAvoidY = Math.sin(awayAng) * urgency * 1.4;
          }

          a.pathTimer -= dt;
          if (a.pathTimer <= 0 || !Array.isArray(a.path) || a.path.length === 0) {
            a.pathTimer = 0.2;
            a.path = findAStarPath(a.x, a.y, goalX, goalY);
          }

          let wpX = goalX;
          let wpY = goalY;
          if (Array.isArray(a.path) && a.path.length > 0) {
            while (a.path.length > 1 && Math.hypot(a.path[0].x - a.x, a.path[0].y - a.y) < 10) {
              a.path.shift();
            }
            wpX = a.path[0].x;
            wpY = a.path[0].y;
          }

          const moveDist = Math.hypot(wpX - a.x, wpY - a.y);
          let dirX = moveDist > 5 ? (wpX - a.x) / moveDist : 0;
          let dirY = moveDist > 5 ? (wpY - a.y) / moveDist : 0;
          dirX += allySepX + enemyAvoidX;
          dirY += allySepY + enemyAvoidY;
          const dirLen = Math.hypot(dirX, dirY);
          if (dirLen > 0.08) {
            const allySpeed = (82 + a.speedStat * 0.85) * (1 + (a.upgradeLevel - 1) * 0.08);
            moveWithWallSlide(a, (dirX / dirLen) * allySpeed, (dirY / dirLen) * allySpeed, a.radius, dt);
          }
        }

        // Aim & fire at nearest visible enemy with accuracy scaled by AIM stat
        if (nearestEnemy && bestEnemyDist < 255) {
          const leadTime = Math.min(0.25, bestEnemyDist / 460) * aimRatio;
          const aimX = nearestEnemy.x + (nearestEnemy.vx || 0) * leadTime;
          const aimY = nearestEnemy.y + (nearestEnemy.vy || 0) * leadTime;
          const desiredAim = Math.atan2(aimY - a.y, aimX - a.x);
          const diff = normalizeAngleDiff(desiredAim, a.facing);
          const maxTurn = (6.5 + aimRatio * 7.5) * dt;
          a.facing += Math.abs(diff) <= maxTurn ? diff : Math.sign(diff) * maxTurn;

          const wep = WEAPONS[a.weaponIdx] || WEAPONS[0];
          if (a.fireCooldown <= 0 && hasLineOfSight(a.x, a.y, nearestEnemy.x, nearestEnemy.y, 2)) {
            a.fireCooldown = Math.max(0.11, wep.fireInterval * (1.28 - aimRatio * 0.28));
            a.recoil = Math.min(6, wep.recoil * 0.7);
            a.muzzleFlash = 0.04;

            const spreadScale = Math.max(0.15, (105 - a.aim) / 65);
            const mx = a.x + Math.cos(a.facing) * 11;
            const my = a.y + Math.sin(a.facing) * 11;

            for (let k = 0; k < wep.pellets; k++) {
              const spr = (Math.random() - 0.5) * wep.spread * spreadScale;
              const ang = a.facing + spr;
              game.bullets.push({
                fromPlayer: true,
                ownerUid: mpSelfUid(),
                x: mx,
                y: my,
                prevX: mx,
                prevY: my,
                vx: Math.cos(ang) * wep.bulletSpeed,
                vy: Math.sin(ang) * wep.bulletSpeed,
                damage: Math.max(8, Math.round(wep.damage * 0.78 * pwrRatio)),
                color: '#38bdf8',
                radius: wep.id === 'cannon' ? 2.4 : 1.8,
                life: 1.0
              });
            }
            spawnSparkBurst(mx, my, a.facing, 3, 25, 80, ['#38bdf8', '#ffffff'], 0.1);
          }
        } else {
          const toPlayer = Math.atan2(p.y - a.y, p.x - a.x);
          a.facing += normalizeAngleDiff(toPlayer, a.facing) * Math.min(1, dt * 6);
        }
      }

      const aggroMult = (game.mods && game.mods.aggression) || 1.0;
      const me = mpSelfUid();

      // Pick the nearest valid combatant (player, spawned allies, or remote MP players) for each monster
      const getNearestTargetForEnemy = (enemyX, enemyY) => {
        let bestTarget = {
          kind: 'player',
          allyIndex: -1,
          x: p.x,
          y: p.y,
          radius: p.radius,
          dist: Math.hypot(p.x - enemyX, p.y - enemyY) || 0.0001
        };

        for (let ai = 0; ai < game.allies.length; ai++) {
          const ally = game.allies[ai];
          if (!ally || ally.hp <= 0) continue;
          const ad = Math.hypot(ally.x - enemyX, ally.y - enemyY) || 0.0001;
          if (ad < bestTarget.dist) {
            bestTarget = {
              kind: 'ally',
              allyIndex: ai,
              x: ally.x,
              y: ally.y,
              radius: ally.radius,
              dist: ad
            };
          }
        }

        if (mpState.lobbyId) {
          const now = performance.now();
          for (const [uid, rem] of Object.entries(mpState.remote)) {
            if (!rem || uid === me || rem.alive === false) continue;
            if (now - (rem._t || 0) > 15000) continue;
            if (typeof rem.x !== 'number' || typeof rem.y !== 'number') continue;
            const d = Math.hypot(rem.x - enemyX, rem.y - enemyY) || 0.0001;
            if (d < bestTarget.dist) {
              bestTarget = {
                kind: 'remote',
                allyIndex: -1,
                x: rem.x,
                y: rem.y,
                radius: 6.5,
                dist: d
              };
            }
          }
        }
        return bestTarget;
      };

      const applyEnemyContactDamageToTarget = (targetInfo, rawAmount) => {
        if (!targetInfo || targetInfo.kind === 'player') {
          damagePlayer(rawAmount);
          return;
        }
        if (targetInfo.kind === 'ally') {
          const ally = game.allies[targetInfo.allyIndex];
          if (!ally) return;
          if (ally.invulnTimer > 0 || ally.dashTimer > 0) return;
          const dmg = Math.max(4, Math.round(rawAmount * 0.8));
          ally.hp -= dmg;
          ally.hitFlash = 0.09;
          ally.invulnTimer = 0.35;
          spawnSparkBurst(ally.x, ally.y, 0, 10, 30, 110, ['#38bdf8', '#ff2a55', '#ffd400'], 0.2);
          if (ally.hp <= 0) {
            const profRef = game.teammateRoster.find((t) => t.id === ally.profileId);
            if (isCurrentUserOwner()) {
              ally.hp = ally.maxHp;
              ally.invulnTimer = 1.2;
            } else {
              if (profRef) profRef.alive = false;
              game.allies.splice(targetInfo.allyIndex, 1);
              if (game.mode === 'teammates') renderTeammateMenu();
              updateHud();
            }
          }
        }
      };

      for (let i = game.enemies.length - 1; i >= 0; i--) {
        const e = game.enemies[i];
        e.animPhase += dt * (e.type === 'stalker' ? 14 : e.type === 'brute' ? 7 : 10) * aggroMult;
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt * aggroMult);

        if (Math.abs(e.knockVx) > 0.5 || Math.abs(e.knockVy) > 0.5) {
          moveWithWallSlide(e, e.knockVx, e.knockVy, e.radius, dt);
          const damp = Math.pow(0.0015, dt);
          e.knockVx *= damp;
          e.knockVy *= damp;
        }

        const targetInfo = getNearestTargetForEnemy(e.x, e.y);
        const targetX = targetInfo.x;
        const targetY = targetInfo.y;
        const dist = targetInfo.dist;
        const toPlayerAngle = Math.atan2(targetY - e.y, targetX - e.x);
        const effectiveSpeed = e.speed * aggroMult;

        let sepX = 0;
        let sepY = 0;
        for (let j = 0; j < game.enemies.length; j++) {
          if (i === j) continue;
          const other = game.enemies[j];
          const sdx = e.x - other.x;
          const sdy = e.y - other.y;
          const sd = Math.hypot(sdx, sdy);
          const minD = e.radius + other.radius + 3;
          if (sd > 0.001 && sd < minD) {
            const push = ((minD - sd) / minD) * 42;
            sepX += (sdx / sd) * push;
            sepY += (sdy / sd) * push;
          }
        }

        const nav = computeUnifiedEnemyMoveVector(e, targetX, targetY, toPlayerAngle, effectiveSpeed, sepX, sepY, dt);
        const unblockedDirect = nav.unblockedDirect;
        const moveAngle = nav.angle;

        const playEnemyShotSound = (enemyType) => {
          if (!soundSys) return;
          soundSys.unlock();
          if (enemyType === 'boss' || enemyType === 'final_boss') {
            soundSys.playSingleGunshot('cannon');
          } else if (enemyType === 'mortar' || enemyType === 'spitter') {
            soundSys.playSingleGunshot('scatter');
          } else {
            soundSys.playSingleGunshot('rifle');
          }
        };

        const fireEnemyShot = (ang, spd, dmg, color = '#ff2a55', radius = 2.0, playSound = true) => {
          const mx = e.x + Math.cos(ang) * (e.radius + 3);
          const my = e.y + Math.sin(ang) * (e.radius + 3);
          game.bullets.push({
            fromPlayer: false,
            x: mx,
            y: my,
            prevX: mx,
            prevY: my,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            damage: Math.max(4, Math.round(dmg * aggroMult)),
            color,
            radius,
            life: 2.2
          });
          spawnSparkBurst(mx, my, ang, 4, 20, 75, [color, '#ffffff'], 0.14);
          if (playSound) {
            playEnemyShotSound(e.type);
          }
        };

        if (e.type === 'stalker') {
          if (e.lungeTimer > 0) {
            e.lungeTimer = Math.max(0, e.lungeTimer - dt);
            moveEnemyThroughWalls(e, e.lungeVx, e.lungeVy, e.radius, dt);
            if (dist < e.radius + targetInfo.radius + 3) {
              applyEnemyContactDamageToTarget(targetInfo, 14);
              e.lungeTimer = 0;
            }
          } else {
            turnEnemyToward(e, unblockedDirect ? toPlayerAngle : moveAngle, 9.5 * aggroMult, dt);
            moveEnemySmart(e, nav.vx, nav.vy, dt);
            if (dist < 64 && e.attackCooldown <= 0 && hasLineOfSight(e.x, e.y, targetX, targetY, 2)) {
              e.lungeTimer = 0.22;
              e.lungeVx = Math.cos(toPlayerAngle) * (225 * aggroMult);
              e.lungeVy = Math.sin(toPlayerAngle) * (225 * aggroMult);
              e.attackCooldown = 1.05;
            } else if (dist < e.radius + targetInfo.radius + 2 && e.attackCooldown <= 0) {
              applyEnemyContactDamageToTarget(targetInfo, 12);
              e.attackCooldown = 0.85;
            }
          }
        } else if (e.type === 'striker') {
          if (e.bladeSpinTimer > 0) {
            e.bladeSpinTimer = Math.max(0, e.bladeSpinTimer - dt);
            moveEnemySmart(e, Math.cos(toPlayerAngle) * (effectiveSpeed * 1.45), Math.sin(toPlayerAngle) * (effectiveSpeed * 1.45), dt);
            if (dist < e.radius + targetInfo.radius + 4 && e.attackCooldown <= 0) {
              applyEnemyContactDamageToTarget(targetInfo, 14);
              e.attackCooldown = 0.8;
            }
          } else {
            const strafeAng = toPlayerAngle + Math.PI * 0.45 * e.flankSign;
            const desiredMoveAng = dist < 82 ? strafeAng : moveAngle;
            turnEnemyToward(e, unblockedDirect ? toPlayerAngle : moveAngle, 8.5 * aggroMult, dt);
            moveEnemySmart(e, Math.cos(desiredMoveAng) * effectiveSpeed + sepX, Math.sin(desiredMoveAng) * effectiveSpeed + sepY, dt);
            if (dist < 195 && e.attackCooldown <= 0 && hasLineOfSight(e.x, e.y, targetX, targetY, 2)) {
              fireEnemyShot(toPlayerAngle, 215, 11, '#ff2a55', 1.9);
              e.attackCooldown = 1.15;
              if (dist < 68 && Math.random() < 0.35) {
                e.bladeSpinTimer = 0.25;
              }
            }
          }
        } else if (e.type === 'spitter') {
          turnEnemyToward(e, toPlayerAngle, 7.5 * aggroMult, dt);
          if (e.orbCharge > 0) {
            e.orbCharge = Math.max(0, e.orbCharge - dt * aggroMult);
            if (e.orbCharge === 0) {
              fireEnemyShot(toPlayerAngle, 185, 16, '#ffd400', 2.6);
              e.attackCooldown = 1.35;
            }
          } else {
            const moveFactor = dist < 110 ? -0.45 : dist > 200 ? 0.75 : 0.2;
            const perpAng = toPlayerAngle + Math.PI * 0.5 * e.flankSign;
            const vxSpit = Math.cos(toPlayerAngle) * effectiveSpeed * moveFactor + Math.cos(perpAng) * effectiveSpeed * 0.55 + sepX;
            const vySpit = Math.sin(toPlayerAngle) * effectiveSpeed * moveFactor + Math.sin(perpAng) * effectiveSpeed * 0.55 + sepY;
            moveEnemySmart(e, vxSpit, vySpit, dt);
            if (dist < 245 && e.attackCooldown <= 0 && hasLineOfSight(e.x, e.y, targetX, targetY, 2)) {
              e.orbCharge = 0.26;
            }
          }
        } else if (e.type === 'mortar') {
          turnEnemyToward(e, toPlayerAngle, 6.5 * aggroMult, dt);
          if (e.shellTimer > 0) {
            e.shellTimer = Math.max(0, e.shellTimer - dt * aggroMult);
            if (e.shellTimer === 0) {
              const blastX = e.shellTargetX;
              const blastY = e.shellTargetY;
              spawnSparkBurst(blastX, blastY, 0, 18, 35, 145, ['#ffd400', '#ff2a55', '#ffffff'], 0.28);
              addFloorDecal(blastX, blastY, '#261406');
              if (Math.hypot(p.x - blastX, p.y - blastY) <= 26) {
                damagePlayer(18);
              }
              for (let ai = game.allies.length - 1; ai >= 0; ai--) {
                const al = game.allies[ai];
                if (al && Math.hypot(al.x - blastX, al.y - blastY) <= 26) {
                  applyEnemyContactDamageToTarget({ kind: 'ally', allyIndex: ai }, 18);
                }
              }
              fireEnemyShot(toPlayerAngle, 175, 14, '#ffd400', 2.4);
              e.attackCooldown = 1.65;
            }
          } else {
            const backScale = dist < 125 ? -0.65 : 0.45;
            moveEnemySmart(e, Math.cos(moveAngle) * effectiveSpeed * backScale + sepX, Math.sin(moveAngle) * effectiveSpeed * backScale + sepY, dt);
            if (dist < 280 && e.attackCooldown <= 0) {
              e.shellTargetX = targetX;
              e.shellTargetY = targetY;
              e.shellTimer = 0.72;
            }
          }
        } else if (e.type === 'warden') {
          turnEnemyToward(e, toPlayerAngle, 7.0 * aggroMult, dt);
          moveEnemySmart(e, nav.vx * 0.75, nav.vy * 0.75, dt);
          if (e.burstRemaining > 0) {
            e.burstTimer -= dt * aggroMult;
            if (e.burstTimer <= 0) {
              fireEnemyShot(toPlayerAngle + (Math.random() - 0.5) * 0.08, 225, 12, '#ff2a55', 2.0);
              e.burstRemaining--;
              e.burstTimer = 0.14;
            }
          } else if (dist < 220 && e.attackCooldown <= 0 && hasLineOfSight(e.x, e.y, targetX, targetY, 2)) {
            e.burstRemaining = 3;
            e.burstTimer = 0.02;
            e.attackCooldown = 1.5;
          }
        } else if (e.type === 'boss' || e.type === 'final_boss') {
          const isFinal = e.type === 'final_boss';
          turnEnemyToward(e, toPlayerAngle, (isFinal ? 8.5 : 6.5) * aggroMult, dt);
          moveEnemySmart(e, nav.vx * 0.72, nav.vy * 0.72, dt);
          if (e.attackCooldown <= 0 && dist < 310) {
            const spreadCount = isFinal ? 7 : 5;
            const arcSpan = isFinal ? 0.55 : 0.36;
            for (let s = 0; s < spreadCount; s++) {
              const frac = spreadCount === 1 ? 0 : (s / (spreadCount - 1)) - 0.5;
              const shotAng = toPlayerAngle + frac * arcSpan;
              fireEnemyShot(shotAng, isFinal ? 245 : 210, isFinal ? 18 : 15, isFinal ? '#ffffff' : '#ff2a55', isFinal ? 2.6 : 2.2, s === 0);
            }
            e.attackCooldown = isFinal ? 1.15 : 1.45;
          }
        } else {
          turnEnemyToward(e, unblockedDirect ? toPlayerAngle : moveAngle, 7.5 * aggroMult, dt);
          moveEnemySmart(e, nav.vx, nav.vy, dt);
          if (dist < e.radius + targetInfo.radius + 2 && e.attackCooldown <= 0) {
            applyEnemyContactDamageToTarget(targetInfo, e.type === 'brute' ? 20 : 12);
            e.attackCooldown = 0.9;
          }
        }
      }

      for (let i = game.bullets.length - 1; i >= 0; i--) {
        const b = game.bullets[i];
        b.life -= dt;
        if (b.life <= 0) {
          game.bullets.splice(i, 1);
          continue;
        }
        b.prevX = b.x;
        b.prevY = b.y;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        const g = worldToGrid(b.x, b.y);
        if (!isTileWalkable(g.c, g.r)) {
          spawnSparkBurst(b.x, b.y, Math.atan2(-b.vy, -b.vx), 4, 25, 85, [b.color || '#ffffff'], 0.12);
          game.bullets.splice(i, 1);
          continue;
        }

        if (b.fromPlayer) {
          let hitSomething = false;
          for (let ei = game.enemies.length - 1; ei >= 0; ei--) {
            const en = game.enemies[ei];
            if (Math.hypot(b.x - en.x, b.y - en.y) <= en.radius + b.radius + 2) {
              hitSomething = true;
              en.hp -= b.damage;
              en.hitFlash = 0.065;
              const pushAng = Math.atan2(b.vy, b.vx);
              en.knockVx += Math.cos(pushAng) * 55;
              en.knockVy += Math.sin(pushAng) * 55;
              spawnSparkBurst(b.x, b.y, pushAng + Math.PI, 6, 35, 125, ['#ffffff', '#ffd400', '#ff2a55'], 0.16);

              if (mpState.lobbyId && en._id) {
                mpReportHit(en, b.damage);
              }

              if (en.hp <= 0) {
                const killedType = en.type;
                const scoreGain = en.scoreVal || 150;
                const cashGain = (killedType === 'boss' || killedType === 'final_boss') ? 160 : (killedType === 'brute' ? 35 : 18);
                if (mpState.lobbyId && en._id) {
                  mpKillOwned(en);
                } else {
                  game.enemies.splice(ei, 1);
                }
                addScorePoints(scoreGain);
                addKillCash(cashGain);
                addFloorDecal(en.x, en.y, '#26090e');
                spawnSparkBurst(en.x, en.y, pushAng, (killedType === 'boss' || killedType === 'final_boss') ? 32 : 14, 40, 175, ['#ffffff', '#ffd400', '#ff2a55'], 0.34);
                maybeSpawnPickup(en.x, en.y, (killedType === 'boss' || killedType === 'final_boss') ? 'overcharge' : null);
                soundSys.playHitEffect(true);
              } else {
                soundSys.playHitEffect(false);
              }
              break;
            }
          }
          if (hitSomething) {
            game.bullets.splice(i, 1);
            continue;
          }
        } else {
          let hitAlly = false;
          for (let ai = game.allies.length - 1; ai >= 0; ai--) {
            const a = game.allies[ai];
            if (Math.hypot(b.x - a.x, b.y - a.y) <= a.radius + b.radius) {
              hitAlly = true;
              if (a.invulnTimer <= 0 && a.dashTimer <= 0) {
                const dmg = Math.max(3, Math.round((b.damage || 13) * 0.75));
                a.hp -= dmg;
                a.hitFlash = 0.08;
                a.invulnTimer = 0.25;
                spawnSparkBurst(a.x, a.y, 0, 8, 25, 95, ['#38bdf8', '#ff2a55'], 0.18);
                if (a.hp <= 0) {
                  const profRef = game.teammateRoster.find((t) => t.id === a.profileId);
                  if (isCurrentUserOwner()) {
                    a.hp = a.maxHp;
                    a.invulnTimer = 1.2;
                  } else {
                    if (profRef) profRef.alive = false;
                    game.allies.splice(ai, 1);
                    if (game.mode === 'teammates') renderTeammateMenu();
                    updateHud();
                  }
                }
              }
              break;
            }
          }
          if (hitAlly) {
            game.bullets.splice(i, 1);
            continue;
          }

          if (Math.hypot(b.x - p.x, b.y - p.y) <= p.radius + b.radius) {
            damagePlayer(b.damage || 14);
            game.bullets.splice(i, 1);
            continue;
          }
        }
      }

      for (let pi = pickups.length - 1; pi >= 0; pi--) {
        const pk = pickups[pi];
        pk.bob += dt * 4.5;
        pk.life -= dt;
        if (pk.life <= 0) { pickups.splice(pi, 1); continue; }

        if (Math.hypot(p.x - pk.x, p.y - pk.y) <= p.radius + 8) {
          if (pk.kind === 'heal') {
            p.hp = Math.min(p.maxHp, p.hp + 28);
          } else if (pk.kind === 'ammo') {
            WEAPONS.forEach((w, wIdx) => { p.ammo[wIdx] = w.magSize; });
            p.reloading = false;
          } else if (pk.kind === 'overcharge') {
            p.overchargeTimer = Math.max(p.overchargeTimer, 8.0);
          } else if (pk.kind === 'speed') {
            p.speedBuffTimer = Math.max(p.speedBuffTimer, 8.0);
          } else if (pk.kind === 'rapid') {
            p.rapidBuffTimer = Math.max(p.rapidBuffTimer, 8.0);
          } else if (pk.kind === 'turret') {
            p.turretCharges = Math.min(p.maxTurretCharges, p.turretCharges + 1);
          }
          addScorePoints(75);
          addKillCash(10);
          spawnSparkBurst(pk.x, pk.y, 0, 10, 25, 95, ['#ffd400', '#ffffff'], 0.22);
          soundSys.playPickupEffect();
          pulseHudPlate(dom.hudVitalsPlate, 'px-snap-anim');
          pickups.splice(pi, 1);
          updateHud();
        }
      }

      for (let i = game.particles.length - 1; i >= 0; i--) {
        const pt = game.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) { game.particles.splice(i, 1); continue; }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= Math.pow(0.08, dt);
        pt.vy *= Math.pow(0.08, dt);
      }

      for (let i = game.casings.length - 1; i >= 0; i--) {
        const cs = game.casings[i];
        cs.life -= dt;
        if (cs.life <= 0) { game.casings.splice(i, 1); continue; }
        cs.x += cs.vx * dt;
        cs.y += cs.vy * dt;
        cs.rot += cs.vRot * dt;
        cs.vx *= Math.pow(0.05, dt);
        cs.vy *= Math.pow(0.05, dt);
      }

      const leadX = Math.cos(p.aimAngle) * 34 + p.vx * 0.14;
      const leadY = Math.sin(p.aimAngle) * 24 + p.vy * 0.14;
      const targetCamX = Math.max(0, Math.min(Math.max(0, worldW - INTERNAL_W), p.x + leadX - INTERNAL_W * 0.5));
      const targetCamY = Math.max(0, Math.min(Math.max(0, worldH - INTERNAL_H), p.y + leadY - INTERNAL_H * 0.5));
      const camLerp = 1 - Math.pow(0.00025, dt);
      game.camX += (targetCamX - game.camX) * camLerp;
      game.camY += (targetCamY - game.camY) * camLerp;
    }

    function updateBestScoreCountUp(dt) {
      if (!game.bestCountActive || !dom.statBest) return;
      game.bestCountElapsed += dt;
      game.bestCountTickAcc += dt;
      const t = Math.min(1, game.bestCountElapsed / game.bestCountDuration);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextVal = Math.round(game.bestCountStartVal + (game.bestCountTargetVal - game.bestCountStartVal) * eased);

      if (nextVal !== game.bestCountCurrentVal) {
        game.bestCountCurrentVal = nextVal;
        dom.statBest.textContent = String(nextVal).padStart(6, '0');
        dom.statBest.classList.remove('px-digit-jump-anim');
        void dom.statBest.offsetWidth;
        dom.statBest.classList.add('px-digit-jump-anim');
        if (game.bestCountTickAcc >= 0.065) {
          game.bestCountTickAcc = 0;
          soundSys.playCountTick(0.85 + eased * 0.45);
        }
      }

      if (t >= 1) {
        game.bestCountActive = false;
        game.bestCountCurrentVal = game.bestCountTargetVal;
        dom.statBest.textContent = String(game.bestCountTargetVal).padStart(6, '0');
        if (dom.statBestBox) {
          dom.statBestBox.classList.remove('px-best-anim');
          void dom.statBestBox.offsetWidth;
          dom.statBestBox.classList.add('px-best-anim');
        }
        soundSys.playCountTick(1.45);
      }
    }

    function drawHandmadeGround(camX, camY) {
      if (!Array.isArray(floorTiles) || floorTiles.length === 0) {
        generateHandmadeMapForLevel(Math.max(1, game.wave || 1));
      }
      const c0 = Math.max(0, Math.floor(camX / TILE_SIZE));
      const c1 = Math.min(gridCols - 1, Math.ceil((camX + INTERNAL_W) / TILE_SIZE));
      const r0 = Math.max(0, Math.floor(camY / TILE_SIZE));
      const r1 = Math.min(gridRows - 1, Math.ceil((camY + INTERNAL_H) / TILE_SIZE));
      const themeKey = (game.mods && game.mods.theme) || 'dirt';

      if (themeKey === 'rainbow') {
        const hueBase = (game.time * 65) % 360;
        for (let r = r0; r <= r1; r++) {
          const row = floorTiles[r];
          if (!row) continue;
          for (let c = c0; c <= c1; c++) {
            const td = row[c];
            if (!td) continue;
            const sx = Math.round(c * TILE_SIZE - camX);
            const sy = Math.round(r * TILE_SIZE - camY);
            const h = (hueBase + c * 14 + r * 11 + td.variant * 8) % 360;

            ctx.fillStyle = `hsl(${h}, 72%, 13%)`;
            ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);

            ctx.fillStyle = `hsl(${(h + 30) % 360}, 85%, 24%)`;
            ctx.fillRect(sx, sy, TILE_SIZE, 1);
            ctx.fillRect(sx, sy, 1, TILE_SIZE);

            ctx.fillStyle = `hsl(${(h + 60) % 360}, 90%, 32%)`;
            ctx.fillRect(sx + 3, sy + 5, 1, 1);
            ctx.fillRect(sx + 11, sy + 9, 1, 1);
            ctx.fillRect(sx + 6, sy + 13, 1, 1);

            if (td.pebble) {
              ctx.fillStyle = `hsl(${(h + 90) % 360}, 95%, 42%)`;
              ctx.fillRect(sx + 8, sy + 4, 2, 1);
              ctx.fillRect(sx + 4, sy + 11, 1, 2);
            }

            if (td.crack) {
              ctx.fillStyle = '#070707';
              ctx.fillRect(sx + 5, sy + 3, 1, 3);
              ctx.fillRect(sx + 6, sy + 5, 3, 1);
              ctx.fillRect(sx + 8, sy + 6, 1, 2);
            }
          }
        }
        return;
      }

      const themePalettes = {
        dirt: {
          shades: ['#0c0c0c', '#0e0e0e', '#0b0b0b', '#101010', '#0d0d0d'],
          grid: '#171717',
          speck: '#141414',
          pebble: '#1d1d1d',
          crack: '#060606'
        },
        bunker: {
          shades: ['#0d1117', '#10161e', '#0b0f14', '#131922', '#0e131a'],
          grid: '#1e2836',
          speck: '#17202c',
          pebble: '#263345',
          crack: '#07090d'
        },
        ash: {
          shades: ['#140e0e', '#181010', '#110c0c', '#1c1313', '#160f0f'],
          grid: '#2b1c1c',
          speck: '#221616',
          pebble: '#362323',
          crack: '#090606'
        },
        gold: {
          shades: ['#131008', '#171309', '#100d06', '#1a150a', '#151108'],
          grid: '#2d2410',
          speck: '#231c0c',
          pebble: '#3b2f14',
          crack: '#080603'
        }
      };
      const pal = themePalettes[themeKey] || themePalettes.dirt;

      for (let r = r0; r <= r1; r++) {
        const row = floorTiles[r];
        if (!row) continue;
        for (let c = c0; c <= c1; c++) {
          const td = row[c];
          if (!td) continue;
          const sx = Math.round(c * TILE_SIZE - camX);
          const sy = Math.round(r * TILE_SIZE - camY);

          ctx.fillStyle = pal.shades[td.variant];
          ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);

          ctx.fillStyle = pal.grid;
          ctx.fillRect(sx, sy, TILE_SIZE, 1);
          ctx.fillRect(sx, sy, 1, TILE_SIZE);

          ctx.fillStyle = pal.speck;
          ctx.fillRect(sx + 3, sy + 5, 1, 1);
          ctx.fillRect(sx + 11, sy + 9, 1, 1);
          ctx.fillRect(sx + 6, sy + 13, 1, 1);

          if (td.pebble) {
            ctx.fillStyle = pal.pebble;
            ctx.fillRect(sx + 8, sy + 4, 2, 1);
            ctx.fillRect(sx + 4, sy + 11, 1, 2);
          }

          if (td.crack) {
            ctx.fillStyle = pal.crack;
            ctx.fillRect(sx + 5, sy + 3, 1, 3);
            ctx.fillRect(sx + 6, sy + 5, 3, 1);
            ctx.fillRect(sx + 8, sy + 6, 1, 2);
          }
        }
      }
    }

    function drawWalls(camX, camY) {
      const themeKey = (game.mods && game.mods.theme) || 'dirt';
      if (themeKey === 'rainbow') {
        const hueBase = (game.time * 90) % 360;
        for (let i = 0; i < wallRects.length; i++) {
          const w = wallRects[i];
          const sx = Math.round(w.x - camX);
          const sy = Math.round(w.y - camY);
          if (sx + w.w < 0 || sx > INTERNAL_W || sy + w.h < 0 || sy > INTERNAL_H) continue;
          const h = (hueBase + i * 19) % 360;
          ctx.fillStyle = `hsl(${h}, 78%, 22%)`;
          ctx.fillRect(sx, sy, w.w, w.h);
          ctx.fillStyle = `hsl(${(h + 45) % 360}, 95%, 56%)`;
          ctx.fillRect(sx, sy, w.w, 2);
          ctx.fillRect(sx, sy, 2, w.h);
          ctx.fillStyle = `hsl(${(h + 180) % 360}, 80%, 10%)`;
          ctx.fillRect(sx, sy + w.h - 3, w.w, 3);
          ctx.fillRect(sx + w.w - 2, sy, 2, w.h);
          ctx.fillStyle = `hsl(${(h + 90) % 360}, 82%, 17%)`;
          ctx.fillRect(sx + 3, sy + 3, 5, 4);
          ctx.fillRect(sx + 9, sy + 3, 4, 4);
          ctx.fillRect(sx + 3, sy + 8, 9, 4);
        }
        return;
      }

      const wallColors = {
        dirt: { base: '#202020', hi: '#404040', sh: '#070707', panel: '#151515' },
        bunker: { base: '#1d2633', hi: '#3b4d66', sh: '#070a0f', panel: '#131a24' },
        ash: { base: '#291c1c', hi: '#523636', sh: '#0a0606', panel: '#1c1313' },
        gold: { base: '#262010', hi: '#6e5a24', sh: '#080603', panel: '#19150a' }
      }[themeKey] || { base: '#202020', hi: '#404040', sh: '#070707', panel: '#151515' };

      for (let i = 0; i < wallRects.length; i++) {
        const w = wallRects[i];
        const sx = Math.round(w.x - camX);
        const sy = Math.round(w.y - camY);
        if (sx + w.w < 0 || sx > INTERNAL_W || sy + w.h < 0 || sy > INTERNAL_H) continue;

        ctx.fillStyle = wallColors.base;
        ctx.fillRect(sx, sy, w.w, w.h);

        ctx.fillStyle = wallColors.hi;
        ctx.fillRect(sx, sy, w.w, 2);
        ctx.fillRect(sx, sy, 2, w.h);

        ctx.fillStyle = wallColors.sh;
        ctx.fillRect(sx, sy + w.h - 3, w.w, 3);
        ctx.fillRect(sx + w.w - 2, sy, 2, w.h);

        ctx.fillStyle = wallColors.panel;
        ctx.fillRect(sx + 3, sy + 3, 5, 4);
        ctx.fillRect(sx + 9, sy + 3, 4, 4);
        ctx.fillRect(sx + 3, sy + 8, 9, 4);
      }
    }

    function drawCrates(camX, camY) {
      for (const cr of crates) {
        const sx = Math.round(cr.x - cr.radius - camX);
        const sy = Math.round(cr.y - cr.radius - camY);
        const size = Math.round(cr.radius * 2);
        if (sx + size < 0 || sx > INTERNAL_W || sy + size < 0 || sy > INTERNAL_H) continue;

        const flash = cr.hitFlash > 0;
        ctx.fillStyle = flash ? '#ffffff' : (cr.iron ? '#2b2b2b' : '#242424');
        ctx.fillRect(sx, sy, size, size);

        ctx.strokeStyle = flash ? '#ffd400' : (cr.iron ? '#737373' : '#525252');
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, size - 1, size - 1);

        ctx.fillStyle = flash ? '#ffd400' : '#404040';
        ctx.fillRect(sx + 3, sy + 3, size - 6, 1);
        ctx.fillRect(sx + 3, sy + size - 4, size - 6, 1);
        if (cr.iron) {
          ctx.fillStyle = '#a3a3a3';
          ctx.fillRect(sx + 2, sy + 2, 1, 1);
          ctx.fillRect(sx + size - 3, sy + 2, 1, 1);
          ctx.fillRect(sx + 2, sy + size - 3, 1, 1);
          ctx.fillRect(sx + size - 3, sy + size - 3, 1, 1);
        }
      }
    }

    function drawPickups(camX, camY) {
      const meta = {
        heal: { label: 'HEAL', border: '#22c55e', fill: '#0b2614', fg: '#4ade80' },
        ammo: { label: 'AMMO', border: '#e5e5e5', fill: '#1c1c1c', fg: '#ffffff' },
        overcharge: { label: 'PWR', border: '#ffd400', fill: '#2b2204', fg: '#ffd400' },
        speed: { label: 'SPD', border: '#38bdf8', fill: '#081d2b', fg: '#7dd3fc' },
        rapid: { label: 'FIRE', border: '#fb923c', fill: '#291406', fg: '#fdba74' },
        turret: { label: 'BOT', border: '#f43f5e', fill: '#2b0711', fg: '#fda4af' }
      };

      for (const pk of pickups) {
        const bobY = Math.round(Math.sin(pk.bob) * 2);
        const sx = Math.round(pk.x - camX);
        const sy = Math.round(pk.y - camY + bobY);
        if (sx < -28 || sx > INTERNAL_W + 28 || sy < -28 || sy > INTERNAL_H + 28) continue;

        const info = meta[pk.kind] || meta.overcharge;
        const pulse = 0.24 + Math.sin(pk.bob * 1.4) * 0.1;

        // Soft glowing ground beacon under pickup
        const glowR = 13;
        const glowGrad = ctx.createRadialGradient(sx, sy, 1, sx, sy, glowR);
        glowGrad.addColorStop(0, info.border);
        glowGrad.addColorStop(0.55, `rgba(255, 255, 255, ${pulse.toFixed(2)})`);
        glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(sx, sy, glowR, 0, Math.PI * 2);
        ctx.fill();

        // Shadow & crisp 12x12 pixel crate/badge
        ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
        ctx.fillRect(sx - 6, sy + 5, 12, 3);

        ctx.fillStyle = info.fill;
        ctx.fillRect(sx - 6, sy - 6, 12, 12);
        ctx.strokeStyle = info.border;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx - 5.5, sy - 5.5, 11, 11);

        // Distinct pixel icon inside the 12x12 box
        if (pk.kind === 'heal') {
          ctx.fillStyle = '#4ade80';
          ctx.fillRect(sx - 1, sy - 4, 2, 8);
          ctx.fillRect(sx - 4, sy - 1, 8, 2);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx, sy - 3, 1, 6);
          ctx.fillRect(sx - 3, sy, 6, 1);
        } else if (pk.kind === 'ammo') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx - 3, sy - 3, 2, 6);
          ctx.fillRect(sx + 1, sy - 3, 2, 6);
          ctx.fillStyle = '#ffd400';
          ctx.fillRect(sx - 3, sy - 4, 2, 1);
          ctx.fillRect(sx + 1, sy - 4, 2, 1);
        } else if (pk.kind === 'overcharge') {
          ctx.fillStyle = '#ffd400';
          ctx.fillRect(sx - 2, sy - 2, 4, 4);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx - 1, sy - 1, 2, 2);
        } else if (pk.kind === 'speed') {
          ctx.fillStyle = '#7dd3fc';
          ctx.fillRect(sx - 3, sy - 3, 3, 2);
          ctx.fillRect(sx - 1, sy - 1, 4, 2);
          ctx.fillRect(sx - 2, sy + 1, 3, 2);
        } else if (pk.kind === 'rapid') {
          ctx.fillStyle = '#fdba74';
          ctx.fillRect(sx + 1, sy - 4, 2, 4);
          ctx.fillRect(sx - 1, sy - 1, 2, 4);
          ctx.fillRect(sx - 3, sy + 1, 2, 3);
        } else if (pk.kind === 'turret') {
          ctx.fillStyle = '#fda4af';
          ctx.fillRect(sx - 3, sy - 1, 6, 3);
          ctx.fillRect(sx - 1, sy - 3, 3, 2);
          ctx.fillRect(sx + 2, sy, 3, 1);
        }

        // High-contrast label plate above the pickup so its meaning is unmistakable
        ctx.font = 'bold 7px Silkscreen, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const labelText = info.label;
        const textW = Math.max(18, Math.ceil(ctx.measureText(labelText).width) + 6);
        const lx = sx - Math.round(textW * 0.5);
        const ly = sy - 16;

        ctx.fillStyle = 'rgba(5, 5, 5, 0.92)';
        ctx.fillRect(lx, ly, textW, 9);
        ctx.strokeStyle = info.border;
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 0.5, ly + 0.5, textW - 1, 8);

        ctx.fillStyle = info.fg;
        ctx.fillText(labelText, sx, ly + 8);
      }
    }

    function drawCyborgTurret(t, camX, camY) {
      const sx = Math.round(t.x - camX);
      const sy = Math.round(t.y - camY);
      if (sx < -32 || sx > INTERNAL_W + 32 || sy < -32 || sy > INTERNAL_H + 32) return;

      const flash = t.hitFlash > 0;
      const cDark = flash ? '#ffffff' : '#181818';
      const cMid = flash ? '#ffffff' : '#3a3a3a';
      const cLight = flash ? '#ffffff' : '#8c8c8c';
      const cTrim = flash ? '#ffd400' : '#d4d4d4';

      ctx.save();
      ctx.translate(sx, sy);

      // Ground shadow & tripod cyborg legs
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(-7, 5, 14, 4);

      const legKick = Math.round(Math.sin(t.animPhase) * 1);
      ctx.fillStyle = cLight;
      ctx.fillRect(-7, -6 + legKick, 3, 3);
      ctx.fillRect(4, -6 - legKick, 3, 3);
      ctx.fillRect(-7, 4 - legKick, 3, 3);
      ctx.fillRect(4, 4 + legKick, 3, 3);

      // Armored cyborg chassis base
      ctx.fillStyle = cDark;
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = cMid;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.fillStyle = '#ffd400';
      ctx.fillRect(-1, -1, 2, 2);

      ctx.restore();

      // Rotating cyborg head & twin gun barrel
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(t.headAngle);

      const rKick = Math.round(t.recoil);
      ctx.fillStyle = cDark;
      ctx.fillRect(-4 - rKick, -5, 8, 10);
      ctx.fillStyle = cLight;
      ctx.fillRect(-3 - rKick, -4, 7, 8);
      ctx.fillStyle = cTrim;
      ctx.fillRect(-2 - rKick, -5, 6, 1);
      ctx.fillRect(-2 - rKick, 4, 6, 1);

      // Cybernetic optic visor & ear sensor
      ctx.fillStyle = '#ff2a55';
      ctx.fillRect(2 - rKick, -2, 2, 4);
      ctx.fillStyle = '#ffd400';
      ctx.fillRect(3 - rKick, -1, 1, 2);

      // Twin barrel
      ctx.fillStyle = cMid;
      ctx.fillRect(3 - rKick, -3, 7, 2);
      ctx.fillRect(3 - rKick, 1, 7, 2);
      ctx.fillStyle = cTrim;
      ctx.fillRect(9 - rKick, -3, 2, 2);
      ctx.fillRect(9 - rKick, 1, 2, 2);

      if (t.muzzleFlash > 0) {
        ctx.fillStyle = '#ffd400';
        ctx.fillRect(11 - rKick, -3, 4, 2);
        ctx.fillRect(11 - rKick, 1, 4, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(12 - rKick, -1, 3, 2);
      }

      ctx.restore();

      // Drain bar above turret
      const barW = 16;
      const bx = sx - 8;
      const by = sy - 12;
      const drainPct = Math.max(0, Math.min(1, t.drain / t.maxDrain));
      ctx.fillStyle = '#080808';
      ctx.fillRect(bx - 1, by - 1, barW + 2, 4);
      ctx.fillStyle = drainPct > 0.25 ? '#ffd400' : '#ff2a55';
      ctx.fillRect(bx, by, Math.max(1, Math.round(barW * drainPct)), 2);
    }

    function drawEnemyModel(e, camX, camY) {
      const sx = Math.round(e.x - camX);
      const sy = Math.round(e.y - camY);
      if (sx < -40 || sx > INTERNAL_W + 40 || sy < -40 || sy > INTERNAL_H + 40) return;

      const flash = e.hitFlash > 0;
      const stride = Math.sin(e.animPhase * 2.1);
      const strideCos = Math.cos(e.animPhase * 2.1);
      const breathe = Math.sin(e.animPhase * 1.4);
      const isBoss = e.type === 'boss';
      const isFinalBoss = e.type === 'final_boss';
      const isDanger =
        e.lungeTimer > 0 ||
        e.telegraphTimer > 0 ||
        e.chargeTimer > 0 ||
        e.orbCharge > 0 ||
        e.bladeSpinTimer > 0 ||
        e.shellTimer > 0;

      const cOutline = flash ? '#ffffff' : '#060606';
      const cCarapaceDark = flash ? '#ffffff' : '#171717';
      const cCarapaceMid = flash ? '#ffffff' : '#323232';
      const cArmorLight = flash ? '#ffffff' : '#6e6e6e';
      const cHighlight = flash ? '#ffffff' : '#b8b8b8';
      const cAccent = flash ? '#ffd400' : (isFinalBoss ? '#ff1e42' : (isDanger ? '#ffd400' : '#ff2a55'));

      ctx.save();
      ctx.translate(sx, sy);

      // Animated pixel hazard / aggression aura when charging, telegraphing, or low HP
      if ((isDanger || e.hp <= e.maxHp * 0.4) && !flash) {
        const ringPad = Math.round(e.radius + 2.5 + Math.sin(game.time * 22) * 1.5);
        const auraCol = e.telegraphTimer > 0 || e.chargeTimer > 0 || e.shellTimer > 0 ? '#ffd400' : 'rgba(255, 42, 85, 0.78)';
        ctx.strokeStyle = auraCol;
        ctx.lineWidth = 1;
        ctx.strokeRect(-ringPad + 0.5, -ringPad + 0.5, ringPad * 2 - 1, ringPad * 2 - 1);
        // Corner ticks for crisp pixel telemetry
        ctx.fillStyle = auraCol;
        ctx.fillRect(-ringPad - 1, -ringPad - 1, 3, 1);
        ctx.fillRect(ringPad - 1, -ringPad - 1, 3, 1);
        ctx.fillRect(-ringPad - 1, ringPad, 3, 1);
        ctx.fillRect(ringPad - 1, ringPad, 3, 1);
      }

      // Grounded pixel drop shadow (shifts slightly with hop/stride)
      const shadowW = Math.round(e.radius * 1.75);
      const shadowH = isBoss || isFinalBoss ? 6 : 4;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      ctx.fillRect(-Math.round(shadowW * 0.5) + Math.round(stride * 1.2), Math.round(e.radius * 0.55), shadowW, shadowH);

      ctx.rotate(e.facing);

      if (e.type === 'stalker') {
        // Articulated 6-leg arthropod stride
        const fLeg = Math.round(stride * 3.2);
        const mLeg = Math.round(-stride * 2.8);
        const rLeg = Math.round(strideCos * 2.6);

        ctx.fillStyle = cCarapaceMid;
        // Front legs
        ctx.fillRect(2 + fLeg, -9, 2, 4);
        ctx.fillRect(2 - fLeg, 5, 2, 4);
        // Mid legs
        ctx.fillRect(-1 + mLeg, -9, 2, 4);
        ctx.fillRect(-1 - mLeg, 5, 2, 4);
        // Rear legs
        ctx.fillRect(-5 + rLeg, -8, 2, 3);
        ctx.fillRect(-5 - rLeg, 5, 2, 3);

        ctx.fillStyle = cHighlight;
        ctx.fillRect(3 + fLeg, -10, 1, 2);
        ctx.fillRect(3 - fLeg, 8, 1, 2);

        // Twin scissor mandibles / blades animated with attack lunge
        const snap = e.lungeTimer > 0 ? 0 : Math.round(Math.sin(e.animPhase * 2.5) * 1.8);
        ctx.fillStyle = cOutline;
        ctx.fillRect(4, -6 - snap, 7, 3);
        ctx.fillRect(4, 3 + snap, 7, 3);
        ctx.fillStyle = cHighlight;
        ctx.fillRect(5, -5 - snap, 5, 1);
        ctx.fillRect(5, 4 + snap, 5, 1);

        // Segmented thorax & abdomen
        ctx.fillStyle = cOutline;
        ctx.fillRect(-8, -5, 13, 10);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-7, -4, 11, 8);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-4, -3, 7, 6);
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-2, -2, 4, 4);

        // Glowing compound eyes & dorsal spine node
        ctx.fillStyle = cAccent;
        ctx.fillRect(3, -3, 2, 2);
        ctx.fillRect(3, 1, 2, 2);
        ctx.fillStyle = '#ffd400';
        ctx.fillRect(-5, -1, 2, 2);

      } else if (e.type === 'brute') {
        // Heavy juggernaut with piston limbs, shoulder pauldrons, and shockwave furnace
        const punchL = Math.round(stride * 3.5);
        const punchR = Math.round(-stride * 3.5);
        const windup = e.telegraphTimer > 0 ? -3 : 0;

        // Heavy stomping legs
        ctx.fillStyle = cOutline;
        ctx.fillRect(-5 + punchR, -9, 6, 4);
        ctx.fillRect(-5 + punchL, 5, 6, 4);
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-4 + punchR, -8, 4, 2);
        ctx.fillRect(-4 + punchL, 6, 4, 2);

        // Massive piston gauntlets
        ctx.fillStyle = cOutline;
        ctx.fillRect(1 + punchL + windup, -11, 8, 5);
        ctx.fillRect(1 + punchR + windup, 6, 8, 5);
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(2 + punchL + windup, -10, 6, 3);
        ctx.fillRect(2 + punchR + windup, 7, 6, 3);
        ctx.fillStyle = e.telegraphTimer > 0 ? '#ffd400' : cHighlight;
        ctx.fillRect(7 + punchL + windup, -10, 2, 3);
        ctx.fillRect(7 + punchR + windup, 7, 2, 3);

        // Main armored torso & layered shoulder plates
        ctx.fillStyle = cOutline;
        ctx.fillRect(-9, -8, 17, 16);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-8, -7, 15, 14);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-6, -5, 11, 10);
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-3, -9, 8, 3);
        ctx.fillRect(-3, 6, 8, 3);

        // Pulsing furnace core & visor slit
        const corePulse = Math.round(breathe * 1.2);
        ctx.fillStyle = e.telegraphTimer > 0 ? '#ffd400' : '#ff2a55';
        ctx.fillRect(-2 + corePulse, -2, 4, 4);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-1 + corePulse, -1, 2, 2);
        ctx.fillStyle = '#ffd400';
        ctx.fillRect(5, -3, 2, 6);

      } else if (e.type === 'spitter') {
        // Floating bio-organic / plasma caster with undulating tendrils and charging core
        const t1 = Math.round(Math.sin(e.animPhase * 1.8) * 2.5);
        const t2 = Math.round(Math.cos(e.animPhase * 1.8) * 2.5);
        const hoverY = Math.round(Math.sin(e.animPhase * 1.2) * 1.5);

        ctx.translate(0, hoverY);

        // Whipping rear tendrils
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-10, -6 + t1, 5, 2);
        ctx.fillRect(-10, 4 - t1, 5, 2);
        ctx.fillRect(-13, -2 + t2, 6, 2);
        ctx.fillRect(-13, 1 - t2, 6, 2);

        // Carapace cowl
        ctx.fillStyle = cOutline;
        ctx.fillRect(-7, -7, 13, 14);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-6, -6, 11, 12);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-4, -5, 8, 10);
        ctx.fillStyle = cHighlight;
        ctx.fillRect(-3, -6, 6, 2);
        ctx.fillRect(-3, 4, 6, 2);

        // Charged plasma/acid muzzle & glowing sac
        const orbSize = e.orbCharge > 0 ? 5 : 3;
        ctx.fillStyle = e.orbCharge > 0 ? '#ffd400' : '#ff2a55';
        ctx.fillRect(4, -Math.floor(orbSize / 2), orbSize, orbSize);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(5, -1, Math.max(1, orbSize - 2), 2);

      } else if (e.type === 'mortar') {
        // Heavy siege artillery walker with twin recoil stabilizers and elevated cannon barrel
        const recoilKick = e.shellTimer > 0 ? -3 : Math.round(breathe * 0.8);
        const legShift = Math.round(stride * 2.0);

        // Outrigger stabilizer struts
        ctx.fillStyle = cOutline;
        ctx.fillRect(-7 + legShift, -10, 5, 4);
        ctx.fillRect(-7 - legShift, 6, 5, 4);
        ctx.fillRect(2 - legShift, -10, 5, 4);
        ctx.fillRect(2 - legShift, 6, 5, 4);
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-6 + legShift, -9, 3, 2);
        ctx.fillRect(-6 - legShift, 7, 3, 2);

        // Armored chassis
        ctx.fillStyle = cOutline;
        ctx.fillRect(-9, -8, 17, 16);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-8, -7, 15, 14);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-6, -5, 11, 10);

        // Elevated mortar tube & charge indicator
        ctx.fillStyle = cOutline;
        ctx.fillRect(-2 + recoilKick, -4, 11, 8);
        ctx.fillStyle = cHighlight;
        ctx.fillRect(-1 + recoilKick, -3, 9, 6);
        ctx.fillStyle = e.shellTimer > 0 ? '#ffd400' : '#ff2a55';
        ctx.fillRect(6 + recoilKick, -2, 3, 4);
        ctx.fillStyle = '#090909';
        ctx.fillRect(8 + recoilKick, -2, 2, 4);

      } else if (e.type === 'phantom') {
        // Phase-shifting assassin wraith with swept wing-blades and spectral trail
        const phasing = e.phaseTimer > 0;
        const wingSweep = Math.round(Math.sin(e.animPhase * 2.4) * 2.5);
        ctx.globalAlpha = phasing ? 0.52 : 1.0;

        // Swept phase fins
        ctx.fillStyle = cOutline;
        ctx.fillRect(-8, -10 + wingSweep, 8, 4);
        ctx.fillRect(-8, 6 - wingSweep, 8, 4);
        ctx.fillStyle = phasing ? '#ffd400' : cHighlight;
        ctx.fillRect(-7, -9 + wingSweep, 6, 2);
        ctx.fillRect(-7, 7 - wingSweep, 6, 2);

        // Sleek wraith hull
        ctx.fillStyle = cOutline;
        ctx.fillRect(-8, -6, 15, 12);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-7, -5, 13, 10);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-4, -3, 9, 6);

        // Twin spectral eyes & energy core
        ctx.fillStyle = phasing ? '#ffd400' : '#ffffff';
        ctx.fillRect(3, -3, 3, 2);
        ctx.fillRect(3, 1, 3, 2);
        ctx.fillStyle = '#ff2a55';
        ctx.fillRect(-2, -1, 2, 2);
        ctx.globalAlpha = 1.0;

      } else if (e.type === 'warden') {
        // Heavy shield vanguard with reinforced front aegis barrier and burst rifle
        const step = Math.round(stride * 2.2);

        ctx.fillStyle = cOutline;
        ctx.fillRect(-6 + step, -9, 5, 4);
        ctx.fillRect(-6 - step, 5, 5, 4);
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-5 + step, -8, 3, 2);
        ctx.fillRect(-5 - step, 6, 3, 2);

        // Armored torso
        ctx.fillStyle = cOutline;
        ctx.fillRect(-8, -8, 14, 16);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-7, -7, 12, 14);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-5, -5, 9, 10);

        // Burst carbine barrel
        ctx.fillStyle = cHighlight;
        ctx.fillRect(2, -2, 7, 4);

        // Heavy front energy/steel shield plate
        const shieldGlow = e.burstRemaining > 0 ? '#ffffff' : '#ffd400';
        ctx.fillStyle = cOutline;
        ctx.fillRect(7, -10, 4, 20);
        ctx.fillStyle = shieldGlow;
        ctx.fillRect(8, -9, 2, 18);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(8, -2, 2, 4);

      } else if (e.type === 'boss') {
        // Wave 10 APEX BOSS: dual caterpillar treads, heavy turret hull, twin cannons, core reactor
        const treadA = Math.round(stride * 2);
        const treadB = Math.round(-stride * 2);
        const charging = e.chargeTimer > 0 || e.telegraphTimer > 0;

        // Dual armored treads
        ctx.fillStyle = '#070707';
        ctx.fillRect(-15, -18, 30, 6);
        ctx.fillRect(-15, 12, 30, 6);
        ctx.fillStyle = cArmorLight;
        for (let tx = -14; tx <= 11; tx += 4) {
          ctx.fillRect(tx + treadA, -18, 2, 6);
          ctx.fillRect(tx + treadB, 12, 2, 6);
        }

        // Twin heavy shoulder cannons
        ctx.fillStyle = cOutline;
        ctx.fillRect(-6, -16, 17, 5);
        ctx.fillRect(-6, 11, 17, 5);
        ctx.fillStyle = cHighlight;
        ctx.fillRect(-5, -15, 15, 3);
        ctx.fillRect(-5, 12, 15, 3);
        ctx.fillStyle = charging ? '#ffd400' : '#ff2a55';
        ctx.fillRect(9, -15, 3, 3);
        ctx.fillRect(9, 12, 3, 3);

        // Main armored hull & layered plating
        ctx.fillStyle = cOutline;
        ctx.fillRect(-14, -12, 28, 24);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-13, -11, 26, 22);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-10, -8, 19, 16);
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-6, -5, 12, 10);

        // Pulsing boss reactor core
        const pulseW = 4 + Math.round(Math.sin(game.time * 14) * 1.5);
        ctx.fillStyle = charging ? '#ffd400' : '#ff1e42';
        ctx.fillRect(-4, -Math.floor(pulseW / 2), pulseW, pulseW);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-3, -1, 2, 2);

        // Front breach sensor
        ctx.fillStyle = charging ? '#ffd400' : '#ff1e42';
        ctx.fillRect(10, -5, 4, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(11, -2, 2, 4);

      } else if (e.type === 'final_boss') {
        // Level 100 WHITE ORB OVERLORD: large luminous white orb with orbiting balls & destructive white beam
        const charging = e.chargeTimer > 0 || e.telegraphTimer > 0 || e.beamChargeTimer > 0;
        const firingBeam = e.beamTimer > 0;
        const orbR = Math.round(e.radius + Math.sin(game.time * 12) * 1.4);

        // Radiant aura around the white orb
        const auraR = orbR + 12;
        const auraGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, auraR);
        auraGrad.addColorStop(0, firingBeam || charging ? 'rgba(255, 212, 0, 0.9)' : 'rgba(255, 255, 255, 0.92)');
        auraGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.34)');
        auraGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = auraGrad;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Orbiting balls in two counter-rotating rings
        const innerCount = 6;
        const innerDist = orbR + 6.5;
        const innerRot = game.time * 4.6;
        for (let k = 0; k < innerCount; k++) {
          const a = innerRot + (k / innerCount) * Math.PI * 2;
          const bx = Math.round(Math.cos(a) * innerDist);
          const by = Math.round(Math.sin(a) * innerDist);
          ctx.fillStyle = '#080808';
          ctx.beginPath();
          ctx.arc(bx, by, 4.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = firingBeam ? '#ffd400' : '#ffffff';
          ctx.beginPath();
          ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }

        const outerCount = 8;
        const outerDist = orbR + 12.5;
        const outerRot = -game.time * 2.9;
        for (let k = 0; k < outerCount; k++) {
          const a = outerRot + (k / outerCount) * Math.PI * 2;
          const bx = Math.round(Math.cos(a) * outerDist);
          const by = Math.round(Math.sin(a) * outerDist);
          ctx.fillStyle = '#080808';
          ctx.beginPath();
          ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = charging ? '#ffd400' : '#e5e5e5';
          ctx.beginPath();
          ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }

        // Main big white orb core
        ctx.fillStyle = '#070707';
        ctx.beginPath();
        ctx.arc(0, 0, orbR + 1.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = firingBeam ? '#ffd400' : '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, orbR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#d4d4d4';
        ctx.beginPath();
        ctx.arc(2, 2, Math.max(4, Math.round(orbR * 0.65)), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-3, -3, Math.max(4, Math.round(orbR * 0.55)), 0, Math.PI * 2);
        ctx.fill();

        // Forward emitter lens pointing along facing angle
        ctx.fillStyle = firingBeam || charging ? '#ffd400' : '#141414';
        ctx.fillRect(orbR - 4, -4, 6, 8);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(orbR - 2, -2, 3, 4);

      } else {
        // STRIKER: razor-blade assault raider with animated twin buzz-blades and thruster scarf
        const legA = Math.round(stride * 3.2);
        const legB = Math.round(-stride * 3.2);
        const scarfWave = Math.round(Math.sin(e.animPhase * 2.6) * 2.5);
        const bladeSpin = e.bladeSpinTimer > 0;

        // Agile stride legs
        ctx.fillStyle = cArmorLight;
        ctx.fillRect(-3 + legA, -8, 3, 3);
        ctx.fillRect(-3 + legB, 5, 3, 3);

        // Flowing pixel scarf / fin
        ctx.fillStyle = bladeSpin ? '#ffd400' : cAccent;
        ctx.fillRect(-11, -2 + scarfWave, 6, 2);
        ctx.fillRect(-13, -1 - scarfWave, 4, 2);

        // Armored body
        ctx.fillStyle = cOutline;
        ctx.fillRect(-7, -6, 13, 12);
        ctx.fillStyle = cCarapaceDark;
        ctx.fillRect(-6, -5, 11, 10);
        ctx.fillStyle = cCarapaceMid;
        ctx.fillRect(-4, -3, 8, 6);

        // Twin side blades (expand & spin gold during blade surge)
        const bladeReach = bladeSpin ? 11 : 8;
        const bladeShift = bladeSpin ? Math.round(Math.sin(game.time * 40) * 2) : 0;
        ctx.fillStyle = cOutline;
        ctx.fillRect(1 + bladeShift, -9, bladeReach, 3);
        ctx.fillRect(1 - bladeShift, 6, bladeReach, 3);
        ctx.fillStyle = bladeSpin ? '#ffd400' : cHighlight;
        ctx.fillRect(2 + bladeShift, -8, bladeReach - 2, 1);
        ctx.fillRect(2 - bladeShift, 7, bladeReach - 2, 1);

        // Glowing optic slit
        ctx.fillStyle = bladeSpin ? '#ffd400' : '#ffffff';
        ctx.fillRect(3, -2, 3, 4);
      }

      ctx.restore();

      if (e.type === 'mortar' && e.shellTimer > 0) {
        const tsx = Math.round(e.shellTargetX - camX);
        const tsy = Math.round(e.shellTargetY - camY);
        const prog = Math.max(0, Math.min(1, 1 - e.shellTimer / 0.72));
        const rDraw = Math.max(4, Math.round(24 * (1 - prog * 0.55)));
        ctx.strokeStyle = prog > 0.65 ? '#ff2a55' : '#ffd400';
        ctx.lineWidth = 1;
        ctx.strokeRect(tsx - rDraw, tsy - rDraw, rDraw * 2, rDraw * 2);
        ctx.fillStyle = '#ffd400';
        ctx.fillRect(tsx - 1, tsy - 1, 3, 3);
      }

      if (e.type === 'brute' && e.telegraphTimer > 0) {
        const slamR = Math.round(28 + (1 - e.telegraphTimer / 0.34) * 18);
        ctx.strokeStyle = 'rgba(255, 212, 0, 0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, slamR, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (e.type === 'spitter' && e.orbCharge > 0) {
        const endX = Math.round(e.x + Math.cos(e.facing) * 200 - camX);
        const endY = Math.round(e.y + Math.sin(e.facing) * 200 - camY);
        ctx.strokeStyle = e.orbCharge < 0.16 ? 'rgba(255, 212, 0, 0.9)' : 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      }

      if (e.hp < e.maxHp) {
        const bw = (e.type === 'boss' || e.type === 'final_boss') ? 38 : 12;
        const bx = sx - Math.round(bw * 0.5);
        const by = sy - Math.round(e.radius) - 8;
        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(bx - 1, by - 1, bw + 2, (e.type === 'boss' || e.type === 'final_boss') ? 4 : 3);
        ctx.fillStyle = (e.type === 'boss' || e.type === 'final_boss') ? '#ff2a55' : '#ffffff';
        ctx.fillRect(bx, by, Math.max(1, Math.round(bw * (e.hp / e.maxHp))), (e.type === 'boss' || e.type === 'final_boss') ? 2 : 1);
      }
    }

    function drawPlayerSphereAndGun(camX, camY) {
      if (game.mode === 'dying' || game.mode === 'dead') return;
      const p = game.player;
      const sx = Math.round(p.x - camX);
      const sy = Math.round(p.y - camY);

      // Compute player visual upgrade tier from accumulated stats
      const playerUpgTier = Math.min(
        5,
        Math.floor(
          (p.maxHp - 100) / 35 +
          (p.damageMult - 1.0) / 0.22 +
          (p.moveSpeedBonus / 24) +
          (p.armorReduction / 0.16)
        )
      );

      for (const img of p.afterimages) {
        const ix = Math.round(img.x - camX);
        const iy = Math.round(img.y - camY);
        ctx.fillStyle = `rgba(255, 255, 255, ${(img.alpha * 0.42).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ix, iy, img.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      const breath = 1 + Math.sin(game.time * 12) * 0.09;
      const haloRadius = (p.radius + 7.5 + playerUpgTier * 1.4) * breath;
      const grad = ctx.createRadialGradient(sx, sy, 1.5, sx, sy, haloRadius);
      grad.addColorStop(0, p.overchargeTimer > 0 || playerUpgTier >= 4 ? 'rgba(255, 212, 0, 0.95)' : 'rgba(255, 255, 255, 0.98)');
      grad.addColorStop(0.55, playerUpgTier >= 3 ? 'rgba(255, 212, 0, 0.34)' : 'rgba(255, 255, 255, 0.36)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      const blinkSkip = p.invulnTimer > 0 && Math.floor(game.time * 28) % 2 === 0;
      if (!blinkSkip) {
        const coreColor = p.overchargeTimer > 0 ? '#ffd400' : (playerUpgTier >= 5 ? '#fef08a' : '#ffffff');

        // Ground contact shadow under the white core sphere
        ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
        ctx.fillRect(sx - 5, sy + 5, 10, 3);

        // Orbiting pixel trim nodes scale with player upgrade tier
        const ringCount = Math.min(8, 4 + playerUpgTier);
        const ringOrbit = game.time * (3.6 + playerUpgTier * 0.4);
        for (let k = 0; k < ringCount; k++) {
          const ang = ringOrbit + k * ((Math.PI * 2) / ringCount);
          const ox = sx + Math.round(Math.cos(ang) * (p.radius + 2.2 + (playerUpgTier >= 2 ? 1.2 : 0)));
          const oy = sy + Math.round(Math.sin(ang) * (p.radius + 2.2 + (playerUpgTier >= 2 ? 1.2 : 0)));
          ctx.fillStyle = p.overchargeTimer > 0 || playerUpgTier >= 3 ? '#ffd400' : '#e5e5e5';
          ctx.fillRect(ox, oy, playerUpgTier >= 4 ? 3 : 2, playerUpgTier >= 4 ? 3 : 2);
        }

        // Armor plating ring for upgraded player
        if (playerUpgTier >= 2) {
          ctx.strokeStyle = playerUpgTier >= 4 ? '#ffd400' : '#a3a3a3';
          ctx.lineWidth = playerUpgTier >= 4 ? 2 : 1;
          ctx.beginPath();
          ctx.arc(sx, sy, p.radius + 2.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Outer dark pixel outline + white core sphere + specular highlight
        ctx.fillStyle = '#080808';
        ctx.beginPath();
        ctx.arc(sx, sy, p.radius + 1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(sx, sy, p.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#141414';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
        ctx.fillStyle = coreColor;
        ctx.fillRect(sx - 1, sy - 1, 2, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx - 3, sy - 4, 2, 2);
      }

      const wep = WEAPONS[p.weaponIdx];
      const kick = Math.round(p.recoil);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.aimAngle);

      const gunMetalDark = '#181818';
      const gunMetalMid = playerUpgTier >= 3 ? '#737373' : '#525252';
      const gunMetalLight = playerUpgTier >= 4 ? '#ffd400' : '#a3a3a3';
      const gunAccent = p.overchargeTimer > 0 || playerUpgTier >= 2 ? '#ffd400' : '#ffffff';

      if (wep.id === 'rifle') {
        ctx.fillStyle = gunMetalDark;
        ctx.fillRect(3 - kick, -3, 10 + playerUpgTier, 6);
        ctx.fillStyle = gunMetalMid;
        ctx.fillRect(4 - kick, -2, 8 + playerUpgTier, 4);
        ctx.fillStyle = gunMetalLight;
        ctx.fillRect(5 - kick, -2, 7 + playerUpgTier, 1);
        ctx.fillRect(11 - kick + playerUpgTier, -1, 4, 2);
        ctx.fillStyle = gunAccent;
        ctx.fillRect(7 - kick, -3, 2, 1);
        ctx.fillRect(6 - kick, 2, 2, 2);
      } else if (wep.id === 'scatter') {
        ctx.fillStyle = gunMetalDark;
        ctx.fillRect(3 - kick, -4, 9 + playerUpgTier, 8);
        ctx.fillStyle = gunMetalMid;
        ctx.fillRect(4 - kick, -3, 8 + playerUpgTier, 6);
        ctx.fillStyle = gunMetalLight;
        ctx.fillRect(10 - kick + playerUpgTier, -3, 4, 2);
        ctx.fillRect(10 - kick + playerUpgTier, 1, 4, 2);
        ctx.fillStyle = '#ffd400';
        ctx.fillRect(6 - kick, -1, 3, 2);
      } else {
        ctx.fillStyle = gunMetalDark;
        ctx.fillRect(2 - kick, -4, 13 + playerUpgTier, 8);
        ctx.fillStyle = gunMetalMid;
        ctx.fillRect(3 - kick, -3, 11 + playerUpgTier, 6);
        ctx.fillStyle = gunMetalLight;
        ctx.fillRect(12 - kick + playerUpgTier, -2, 4, 4);
        ctx.fillStyle = gunAccent;
        ctx.fillRect(5 - kick, -2, 5, 4);
      }

      if (p.muzzleFlash > 0) {
        ctx.fillStyle = p.overchargeTimer > 0 || playerUpgTier >= 3 ? '#ffd400' : '#ffffff';
        ctx.fillRect(14 - kick + playerUpgTier, -3, 5, 6);
        ctx.fillRect(18 - kick + playerUpgTier, -1, 3, 2);
      }
      ctx.restore();
    }

    function renderFrame() {
      const shakeX = Math.round(game.shakeOffsetX);
      const shakeY = Math.round(game.shakeOffsetY);
      const camX = game.camX + shakeX;
      const camY = game.camY + shakeY;

      ctx.fillStyle = '#050505';
      ctx.fillRect(0, 0, INTERNAL_W, INTERNAL_H);

      drawHandmadeGround(camX, camY);

      for (const d of game.decals) {
        const dx = Math.round(d.x - camX);
        const dy = Math.round(d.y - camY);
        if (dx >= 0 && dx < INTERNAL_W && dy >= 0 && dy < INTERNAL_H) {
          ctx.fillStyle = d.color;
          ctx.fillRect(dx, dy, 2, 2);
        }
      }

      drawWalls(camX, camY);
      drawCrates(camX, camY);
      drawPickups(camX, camY);

      if (netStream.hqGroundCache.size > 0 && (game.mods && game.mods.theme) === 'rainbow') {
        const keys = Array.from(netStream.hqGroundCache.keys());
        const activeImg = netStream.hqGroundCache.get(keys[Math.floor(game.time * 0.5) % keys.length]);
        if (activeImg && activeImg.complete && activeImg.naturalWidth > 0) {
          ctx.save();
          ctx.globalAlpha = 0.14;
          ctx.drawImage(activeImg, -Math.round((camX * 0.35) % 256), -Math.round((camY * 0.35) % 256), INTERNAL_W + 256, INTERNAL_H + 256);
          ctx.restore();
        }
      }

      if (outOfMapCube) {
        const bob = Math.round(Math.sin(game.time * 3.2 + outOfMapCube.phase) * 2.5);
        const cx = Math.round(outOfMapCube.x - camX);
        const cy = Math.round(outOfMapCube.y - camY + bob);
        const half = Math.round(outOfMapCube.size * 0.5);
        const hue = (outOfMapCube.hue + game.time * 45) % 360;

        if (cx > -48 && cx < INTERNAL_W + 48 && cy > -48 && cy < INTERNAL_H + 48) {
          const glowR = half + 9 + Math.round(Math.sin(game.time * 6 + outOfMapCube.phase) * 2);
          const glowGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, glowR);
          glowGrad.addColorStop(0, `hsla(${hue}, 100%, 72%, 0.92)`);
          glowGrad.addColorStop(0.55, `hsla(${hue}, 95%, 55%, 0.36)`);
          glowGrad.addColorStop(1, `hsla(${hue}, 95%, 50%, 0)`);
          ctx.fillStyle = glowGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#080808';
          ctx.fillRect(cx - half - 1, cy - half - 1, outOfMapCube.size + 2, outOfMapCube.size + 2);
          ctx.fillStyle = `hsl(${hue}, 95%, 58%)`;
          ctx.fillRect(cx - half, cy - half, outOfMapCube.size, outOfMapCube.size);
          ctx.fillStyle = `hsl(${(hue + 40) % 360}, 100%, 82%)`;
          ctx.fillRect(cx - half + 1, cy - half + 1, outOfMapCube.size - 3, 2);
          ctx.fillRect(cx - half + 1, cy - half + 1, 2, outOfMapCube.size - 3);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(cx - 1, cy - 1, 3, 3);
        }
      }

      for (const cs of game.casings) {
        const cx = Math.round(cs.x - camX);
        const cy = Math.round(cs.y - camY);
        if (cx >= 0 && cx < INTERNAL_W && cy >= 0 && cy < INTERNAL_H) {
          ctx.fillStyle = '#d4d4d4';
          ctx.fillRect(cx, cy, 2, 1);
        }
      }

      for (const t of game.turrets) {
        drawCyborgTurret(t, camX, camY);
      }

      for (const a of game.allies) {
        const asx = Math.round(a.x - camX);
        const asy = Math.round(a.y - camY);
        if (asx < -28 || asx > INTERNAL_W + 28 || asy < -28 || asy > INTERNAL_H + 28) continue;

        const lvl = Math.max(1, a.upgradeLevel || 1);
        const tier = Math.min(5, lvl - 1);

        // Glowing aura grows with ally upgrade level
        if (tier >= 1) {
          const aHaloR = a.radius + 5 + tier * 1.6;
          const aGrad = ctx.createRadialGradient(asx, asy, 1, asx, asy, aHaloR);
          aGrad.addColorStop(0, tier >= 4 ? 'rgba(255, 212, 0, 0.55)' : 'rgba(56, 189, 248, 0.45)');
          aGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = aGrad;
          ctx.beginPath();
          ctx.arc(asx, asy, aHaloR, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(asx - 5, asy + 5, 10, 3);

        // Orbiting upgrade nodes for teammates at LVL 2+
        if (tier >= 1) {
          const nodeCount = Math.min(6, tier + 1);
          const nodeOrbit = game.time * (3.2 + tier * 0.45);
          for (let k = 0; k < nodeCount; k++) {
            const ang = nodeOrbit + k * ((Math.PI * 2) / nodeCount);
            const nx = asx + Math.round(Math.cos(ang) * (a.radius + 2.6));
            const ny = asy + Math.round(Math.sin(ang) * (a.radius + 2.6));
            ctx.fillStyle = tier >= 3 ? '#ffd400' : '#bae6fd';
            ctx.fillRect(nx, ny, tier >= 4 ? 2 : 1.5, tier >= 4 ? 2 : 1.5);
          }
        }

        ctx.save();
        ctx.translate(asx, asy);
        ctx.rotate(a.facing);

        // Armored outer ring scales with upgrade level
        if (tier >= 2) {
          ctx.strokeStyle = tier >= 4 ? '#ffd400' : '#38bdf8';
          ctx.lineWidth = tier >= 4 ? 2 : 1;
          ctx.beginPath();
          ctx.arc(0, 0, a.radius + 2.2, 0, Math.PI * 2);
          ctx.stroke();
        }

        const bodyFill = a.hitFlash > 0
          ? '#ffffff'
          : (a.dashTimer > 0
            ? '#ffd400'
            : (tier >= 4 ? '#facc15' : (tier >= 2 ? '#0ea5e9' : '#38bdf8')));

        ctx.fillStyle = '#080808';
        ctx.beginPath();
        ctx.arc(0, 0, a.radius + 1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = bodyFill;
        ctx.beginPath();
        ctx.arc(0, 0, a.radius, 0, Math.PI * 2);
        ctx.fill();

        const kick = Math.round(a.recoil);
        const gunLen = 9 + Math.min(4, tier);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(3 - kick, -2, gunLen, 4);
        ctx.fillStyle = tier >= 3 ? '#ffd400' : '#e2e8f0';
        ctx.fillRect(3 - kick + gunLen - 3, -1, 4, 2);

        if (a.muzzleFlash > 0) {
          ctx.fillStyle = tier >= 3 ? '#ffd400' : '#38bdf8';
          ctx.fillRect(3 - kick + gunLen, -2, 4, 4);
        }
        ctx.restore();

        // Compact level badge above ally health bar
        ctx.font = 'bold 6px Silkscreen, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = tier >= 3 ? '#ffd400' : '#bae6fd';
        ctx.fillText(`L${lvl}`, asx, asy - 14);

        const bw = 14;
        const bx = asx - 7;
        const by = asy - 12;
        ctx.fillStyle = '#080808';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 3);
        ctx.fillStyle = tier >= 4 ? '#ffd400' : '#38bdf8';
        ctx.fillRect(bx, by, Math.max(1, Math.round(bw * Math.max(0, a.hp / a.maxHp))), 1);
      }

      for (const e of game.enemies) {
        drawEnemyModel(e, camX, camY);
      }

      drawPlayerSphereAndGun(camX, camY);
      drawRemotePlayers(camX, camY);

      for (const b of game.bullets) {
        const bx = Math.round(b.x - camX);
        const by = Math.round(b.y - camY);
        if (bx < -16 || bx > INTERNAL_W + 16 || by < -16 || by > INTERNAL_H + 16) continue;

        if (typeof b.prevX === 'number' && typeof b.prevY === 'number') {
          const pbx = Math.round(b.prevX - camX);
          const pby = Math.round(b.prevY - camY);
          ctx.save();
          ctx.strokeStyle = b.fromPlayer ? 'rgba(255, 245, 190, 0.52)' : b.color;
          ctx.globalAlpha = b.fromPlayer ? 1 : 0.45;
          ctx.lineWidth = b.radius > 2.2 ? 2.2 : 1.4;
          ctx.beginPath();
          ctx.moveTo(pbx, pby);
          ctx.lineTo(bx, by);
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = b.color;
        const sz = b.radius > 2.2 ? 3 : 2;
        ctx.fillRect(bx - 1, by - 1, sz, sz);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx, by, 1, 1);
      }

      for (const pt of game.particles) {
        const px = Math.round(pt.x - camX);
        const py = Math.round(pt.y - camY);
        if (px < 0 || px >= INTERNAL_W || py < 0 || py >= INTERNAL_H) continue;
        ctx.fillStyle = pt.color;
        ctx.fillRect(px, py, pt.size, pt.size);
      }

      // Wave-based darkness overlay that grows darker each wave without reaching pitch black
      const waveDarkness = Math.min(0.62, Math.max(0, (game.wave - 1) * 0.075));
      if (waveDarkness > 0.001) {
        const psx = Math.round(game.player.x - camX);
        const psy = Math.round(game.player.y - camY);
        const lightRad = Math.max(105, 185 - (game.wave - 1) * 8);
        const darkGrad = ctx.createRadialGradient(psx, psy, 28, psx, psy, lightRad);
        darkGrad.addColorStop(0, `rgba(0, 0, 0, ${(waveDarkness * 0.16).toFixed(3)})`);
        darkGrad.addColorStop(0.55, `rgba(0, 0, 0, ${(waveDarkness * 0.58).toFixed(3)})`);
        darkGrad.addColorStop(1, `rgba(0, 0, 0, ${waveDarkness.toFixed(3)})`);
        ctx.fillStyle = darkGrad;
        ctx.fillRect(0, 0, INTERNAL_W, INTERNAL_H);
      }

      if (game.glitchTimer > 0 && game.glitchIntensity > 0) {
        glitchCtx.clearRect(0, 0, INTERNAL_W, INTERNAL_H);
        glitchCtx.drawImage(canvas, 0, 0);

        const slices = 7 + Math.floor(game.glitchIntensity * 6);
        for (let s = 0; s < slices; s++) {
          const sy = Math.floor(Math.random() * INTERNAL_H);
          const sh = 2 + Math.floor(Math.random() * 14);
          const shift = Math.round((Math.random() - 0.5) * 28 * game.glitchIntensity);
          ctx.drawImage(glitchCanvas, 0, sy, INTERNAL_W, sh, shift, sy, INTERNAL_W, sh);
        }

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.32, 0.16 * game.glitchIntensity);
        const rgbShift = Math.round(4 * game.glitchIntensity);
        ctx.drawImage(glitchCanvas, rgbShift, 0);
        ctx.drawImage(glitchCanvas, -rgbShift, 0);
        ctx.restore();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
        for (let b = 0; b < 4; b++) {
          const by = Math.floor(Math.random() * INTERNAL_H);
          ctx.fillRect(0, by, INTERNAL_W, 1 + (b % 2));
        }
      }

      if (game.deathFlashTimer > 0) {
        ctx.fillStyle = game.cursedMode
          ? `rgba(140, 0, 18, ${Math.min(0.85, game.deathFlashTimer * 3.0).toFixed(2)})`
          : `rgba(255, 255, 255, ${Math.min(0.65, game.deathFlashTimer * 2.2).toFixed(2)})`;
        ctx.fillRect(0, 0, INTERNAL_W, INTERNAL_H);
      }

      if (game.cursedMode) {
        const pulse = 0.24 + Math.sin(game.time * 5.5) * 0.08;
        const vig = ctx.createRadialGradient(
          INTERNAL_W * 0.5,
          INTERNAL_H * 0.5,
          65,
          INTERNAL_W * 0.5,
          INTERNAL_H * 0.5,
          INTERNAL_W * 0.58
        );
        vig.addColorStop(0, 'rgba(35, 0, 4, 0.08)');
        vig.addColorStop(0.65, `rgba(90, 0, 12, ${(pulse * 0.65).toFixed(2)})`);
        vig.addColorStop(1, `rgba(10, 0, 2, ${Math.min(0.82, pulse + 0.35).toFixed(2)})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, INTERNAL_W, INTERNAL_H);

        ctx.fillStyle = 'rgba(255, 18, 48, 0.08)';
        for (let y = Math.floor((game.time * 24) % 4); y < INTERNAL_H; y += 4) {
          ctx.fillRect(0, y, INTERNAL_W, 1);
        }
      }
    }

    function updateMouseFromClient(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      game.mouseScreenX = Math.max(0, Math.min(INTERNAL_W, ((clientX - rect.left) / rect.width) * INTERNAL_W));
      game.mouseScreenY = Math.max(0, Math.min(INTERNAL_H, ((clientY - rect.top) / rect.height) * INTERNAL_H));
      if (dom.pixelReticle) {
        dom.pixelReticle.style.transform = `translate(${Math.round(clientX - 14)}px, ${Math.round(clientY - 14)}px)`;
      }
    }

    window.addEventListener('mousemove', (e) => {
      updateMouseFromClient(e.clientX, e.clientY);
    });

    canvas.addEventListener('mousedown', (e) => {
      soundSys.startBackgroundMusic();
      updateMouseFromClient(e.clientX, e.clientY);
      if (game.mode !== 'playing') return;
      if (e.button === 0) {
        game.mouseDown = true;
        trySingleFire(true);
      } else if (e.button === 2) {
        triggerDash();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        game.mouseDown = false;
      }
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      soundSys.startBackgroundMusic();
      if (e.touches.length > 0) {
        updateMouseFromClient(e.touches[0].clientX, e.touches[0].clientY);
      }
      if (game.mode === 'playing') {
        game.mouseDown = true;
        trySingleFire(true);
      }
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length > 0) {
        updateMouseFromClient(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });

    canvas.addEventListener('touchend', () => {
      game.mouseDown = false;
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code || e.key;

      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      game.keys[code] = true;

      if (code === 'Escape') {
        if (game.mode === 'playing') pauseGame();
        else if (game.mode === 'paused') resumeGame();
        else if (game.mode === 'upgrades') closeUpgradeMenu();
        else if (game.mode === 'modding') closeModPanel();
      } else if (code === 'KeyM') {
        if (game.mode === 'playing') openUpgradeMenu();
        else if (game.mode === 'upgrades') closeUpgradeMenu();
      } else if (code === 'KeyU') {
        if (game.mode === 'playing') openTeammateMenu();
        else if (game.mode === 'teammates') closeTeammateMenu();
      } else if (code === 'KeyN') {
        if (!isCurrentUserOwner()) return;
        if (game.mode === 'playing') openModPanel();
        else if (game.mode === 'modding') closeModPanel();
      } else if (game.mode === 'playing') {
        if (code === 'KeyF') {
          if (!game.fireKeyHeld) {
            game.fireKeyHeld = true;
            trySingleFire(true);
          }
        } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
          triggerDash();
        } else if (code === 'KeyR') {
          startReload();
        } else if (code === 'KeyT') {
          deployCyborgTurret();
        } else if (code === 'Digit1' || e.key === '1') {
          switchWeapon(0);
        } else if (code === 'Digit2' || e.key === '2') {
          switchWeapon(1);
        } else if (code === 'Digit3' || e.key === '3') {
          switchWeapon(2);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code || e.key;
      game.keys[code] = false;
      if (code === 'KeyF') {
        game.fireKeyHeld = false;
      }
    });

    window.addEventListener('blur', () => {
      clearInputFlags();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearInputFlags();
        if (!backgroundTickTimer) {
          backgroundTickTimer = setInterval(() => {
            if (document.hidden && (game.mode === 'playing' || game.mode === 'dying')) {
              const bgDt = 0.05;
              game.time += bgDt;
              try {
                mpSyncFrame(bgDt);
                updateSimulation(bgDt);
              } catch (_) {}
            }
          }, 50);
        }
      } else if (backgroundTickTimer) {
        clearInterval(backgroundTickTimer);
        backgroundTickTimer = null;
        lastFrameTime = performance.now();
      }
    });

    dom.btnUpgrades.addEventListener('click', () => {
      if (game.mode === 'playing') openUpgradeMenu();
      else if (game.mode === 'upgrades') closeUpgradeMenu();
    });

    const btnCloseUpgrades = document.getElementById('btn-close-upgrades');
    if (btnCloseUpgrades) {
      btnCloseUpgrades.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeUpgradeMenu();
      });
    }

    if (dom.btnRerollUpgrades) {
      dom.btnRerollUpgrades.addEventListener('click', () => {
        if (game.cash < game.rerollCost) return;
        game.cash -= game.rerollCost;
        game.rerollCost += 15;
        rollRngUpgrades();
        if (dom.upgradeStatus) {
          dom.upgradeStatus.textContent = 'ROLLED NEW RANDOM UPGRADES';
        }
        soundSys.playPickupEffect();
        pulseHudPlate(dom.hudCashPlate, 'px-snap-anim');
        updateHud();
        renderUpgradeChoices();
      });
    }

    if (dom.btnBuyTeammate) {
      dom.btnBuyTeammate.addEventListener('click', () => {
        purchaseTeammate();
      });
    }

    if (dom.btnTeammateBuyMore) {
      dom.btnTeammateBuyMore.addEventListener('click', () => {
        purchaseTeammate();
      });
    }

    if (dom.btnTeammateClose) {
      dom.btnTeammateClose.addEventListener('click', () => {
        closeTeammateMenu();
      });
    }

    if (dom.btnTeammateSpawn) {
      dom.btnTeammateSpawn.addEventListener('click', () => {
        spawnSelectedTeammates();
      });
    }

    if (dom.btnModPanel) {
      dom.btnModPanel.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (game.mode === 'modding') closeModPanel();
        else openModPanel();
      });
    }

    if (dom.btnPause) {
      dom.btnPause.addEventListener('click', () => {
        if (game.mode === 'playing') pauseGame();
        else if (game.mode === 'paused') resumeGame();
      });
    }

    if (dom.btnPrimary) {
      dom.btnPrimary.addEventListener('click', () => {
        if (game.mode === 'paused' && dom.modalTitle && dom.modalTitle.textContent.trim() === 'PAUSED') {
          resumeGame();
        } else if (game.mode === 'dead' && mpState.lobbyId) {
          mpRestartOrLobby();
        } else {
          startNewRun();
        }
      });
    }

    if (dom.btnSecondary) {
      dom.btnSecondary.addEventListener('click', () => {
        mpShowDown(false);
        startNewRun();
      });
    }

    const googleSignInBtn = document.getElementById('btn-google-signin');
    const googleLogOutBtn = document.getElementById('btn-google-logout');
    const googleSignOutBtn = document.getElementById('btn-google-signout');
    const cancelTurnstileBtn = document.getElementById('btn-cancel-turnstile');

    function syncPlayButtonGate(isSignedIn) {
      if (!dom.btnPrimary) return;
      if (game.mode === 'paused') {
        dom.btnPrimary.disabled = false;
        dom.btnPrimary.classList.remove('opacity-40', 'cursor-not-allowed');
        dom.btnPrimary.classList.add('cursor-pointer');
        return;
      }
      const allowed = !!isSignedIn;
      dom.btnPrimary.disabled = !allowed;
      dom.btnPrimary.classList.toggle('opacity-40', !allowed);
      dom.btnPrimary.classList.toggle('cursor-not-allowed', !allowed);
      dom.btnPrimary.classList.toggle('cursor-pointer', allowed);
    }
    window.deadGroundSyncPlayGate = syncPlayButtonGate;
    syncPlayButtonGate(false);

    if (googleSignInBtn) {
      googleSignInBtn.addEventListener('click', async () => {
        try {
          if (dom.modalDesc) dom.modalDesc.textContent = 'Opening Google Sign-In...';
          if (typeof window.deadGroundSignInWithGoogle === 'function') {
            await window.deadGroundSignInWithGoogle();
          }
          if (dom.modalDesc && window.deadGroundPrivateProfile && window.deadGroundPrivateProfile.uid) {
            dom.modalDesc.textContent = `Signed in privately as ${window.deadGroundPrivateProfile.username}. Press PLAY to enter Dead Ground.`;
          }
        } catch (err) {
          const rawMsg = (err && err.message) || '';
          const isAdBlockOrPopupErr =
            /popup|blocked|ad\s*block|turnstile|bot check|network-request-failed/i.test(rawMsg) ||
            /popup/i.test(String((err && err.code) || ''));
          const displayMsg = isAdBlockOrPopupErr
            ? 'Please dont use any ad blockers so we can verify your human'
            : (rawMsg || 'Please dont use any ad blockers so we can verify your human');
          if (dom.modalDesc) {
            dom.modalDesc.textContent = displayMsg;
          }
        }
      });
    }

    if (cancelTurnstileBtn) {
      cancelTurnstileBtn.addEventListener('click', () => {
        closeTurnstileGate(null);
      });
    }

    if (googleSignOutBtn) {
      googleSignOutBtn.addEventListener('click', async () => {
        try {
          if (typeof window.deadGroundSignOutGoogle === 'function') {
            await window.deadGroundSignOutGoogle();
          }
          if (game.mode === 'playing' || game.mode === 'paused' || game.mode === 'upgrades' || game.mode === 'modding') {
            game.mode = 'start';
            syncReticleVisibility();
            clearInputFlags();
            if (dom.upgradeOverlay) dom.upgradeOverlay.classList.add('hidden');
            if (dom.modOverlay) dom.modOverlay.classList.add('hidden');
            if (dom.modalKicker) dom.modalKicker.textContent = 'DIRT YARD • EXPANDING MAP';
            if (dom.modalTitle) dom.modalTitle.innerHTML = 'DEAD GROUND <span class="px-blink-block text-[#ffd400]">_</span>';
            if (dom.modalDesc) dom.modalDesc.textContent = 'Account and all Firebase data deleted. You can create a new account now.';
            if (dom.btnPrimary) dom.btnPrimary.textContent = 'PLAY';
            if (dom.btnSecondary) dom.btnSecondary.classList.add('hidden');
            if (dom.modalOverlay) dom.modalOverlay.classList.remove('hidden');
          }
        } catch (_) {}
      });
    }

    if (googleLogOutBtn) {
      googleLogOutBtn.addEventListener('click', async () => {
        try {
          if (typeof window.deadGroundLogOutGoogle === 'function') {
            await window.deadGroundLogOutGoogle();
          }
          if (game.mode === 'playing' || game.mode === 'paused' || game.mode === 'upgrades' || game.mode === 'modding') {
            game.mode = 'start';
            syncReticleVisibility();
            clearInputFlags();
            if (dom.upgradeOverlay) dom.upgradeOverlay.classList.add('hidden');
            if (dom.modOverlay) dom.modOverlay.classList.add('hidden');
            if (dom.modalKicker) dom.modalKicker.textContent = 'DIRT YARD • EXPANDING MAP';
            if (dom.modalTitle) dom.modalTitle.innerHTML = 'DEAD GROUND <span class="px-blink-block text-[#ffd400]">_</span>';
            if (dom.modalDesc) dom.modalDesc.textContent = 'Logged out. Your account is safe—sign back in with Google anytime.';
            if (dom.btnPrimary) dom.btnPrimary.textContent = 'PLAY';
            if (dom.btnSecondary) dom.btnSecondary.classList.add('hidden');
            if (dom.modalOverlay) dom.modalOverlay.classList.remove('hidden');
          }
        } catch (_) {}
      });
    }

    if (dom.btnCloseMod) {
      dom.btnCloseMod.addEventListener('click', () => {
        closeModPanel();
      });
    }

    if (dom.btnModPrevLvl) {
      dom.btnModPrevLvl.addEventListener('click', () => {
        applyModLevelChange(game.wave - 1, `RETURNED TO LEVEL ${String(Math.max(1, game.wave - 1)).padStart(2, '0')}`);
      });
    }

    if (dom.btnModSkipLvl) {
      dom.btnModSkipLvl.addEventListener('click', () => {
        applyModLevelChange(game.wave + 1, `SKIPPED TO LEVEL ${String(Math.min(100, game.wave + 1)).padStart(2, '0')}`);
      });
    }

    if (dom.btnModSetLvl) {
      dom.btnModSetLvl.addEventListener('click', () => {
        const val = parseInt(dom.modLvlInput ? dom.modLvlInput.value : '1', 10);
        if (!Number.isNaN(val)) {
          applyModLevelChange(val, `SET LEVEL TO ${String(Math.max(1, Math.min(100, val))).padStart(2, '0')}`);
        }
      });
    }

    document.querySelectorAll('[data-mod-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const theme = btn.getAttribute('data-mod-theme') || 'dirt';
        game.mods.theme = theme;
        if (dom.modStatus) dom.modStatus.textContent = `MAP THEME: ${theme.toUpperCase()}`;
        syncModPanelUi();
      });
    });

    document.querySelectorAll('[data-mod-aggro]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-mod-aggro');
        const map = { calm: 0.5, normal: 1.0, frenzy: 1.8 };
        game.mods.aggression = map[key] || 1.0;
        if (dom.modStatus) dom.modStatus.textContent = `MONSTER AGGRESSION: ${game.mods.aggression.toFixed(1)}x`;
        syncModPanelUi();
      });
    });

    if (dom.btnModSpeed) {
      dom.btnModSpeed.addEventListener('click', () => {
        game.mods.speedBoost = !game.mods.speedBoost;
        if (dom.modStatus) dom.modStatus.textContent = `SPEED BOOST: ${game.mods.speedBoost ? 'ENABLED' : 'DISABLED'}`;
        syncModPanelUi();
      });
    }

    if (dom.btnModNoclip) {
      dom.btnModNoclip.addEventListener('click', () => {
        game.mods.noclip = !game.mods.noclip;
        if (dom.modStatus) dom.modStatus.textContent = `NOCLIP: ${game.mods.noclip ? 'ENABLED' : 'DISABLED'}`;
        syncModPanelUi();
      });
    }

    if (dom.btnModNoreload) {
      dom.btnModNoreload.addEventListener('click', () => {
        game.mods.noReload = !game.mods.noReload;
        if (game.mods.noReload) {
          game.player.reloading = false;
          WEAPONS.forEach((w, idx) => { game.player.ammo[idx] = w.magSize; });
          updateHud();
        }
        if (dom.modStatus) dom.modStatus.textContent = `NO GUN RELOAD: ${game.mods.noReload ? 'ENABLED' : 'DISABLED'}`;
        syncModPanelUi();
      });
    }

    if (dom.btnModNostun) {
      dom.btnModNostun.addEventListener('click', () => {
        game.mods.noCooldownStun = !game.mods.noCooldownStun;
        if (game.mods.noCooldownStun) {
          game.player.fireTimer = 0;
          game.player.recoil = 0;
        }
        if (dom.modStatus) dom.modStatus.textContent = `NO GUN COOLDOWN STUN: ${game.mods.noCooldownStun ? 'ENABLED' : 'DISABLED'}`;
        syncModPanelUi();
      });
    }

    if (dom.btnModGodmode) {
      dom.btnModGodmode.addEventListener('click', () => {
        game.mods.godmode = !game.mods.godmode;
        if (game.mods.godmode) {
          game.player.hp = game.player.maxHp;
          updateHud();
        }
        if (dom.modStatus) dom.modStatus.textContent = `GODMODE: ${game.mods.godmode ? 'ENABLED' : 'DISABLED'}`;
        syncModPanelUi();
      });
    }

    if (dom.btnModMaxUpgrades) {
      dom.btnModMaxUpgrades.addEventListener('click', () => {
        applyMaxAllUpgrades();
        if (dom.modStatus) {
          dom.modStatus.textContent = `ALL UPGRADES MAXED (HP ${game.player.maxHp} | ARMOR ${Math.round(game.player.armorReduction * 100)}% | DMG ${game.player.damageMult.toFixed(2)}x)`;
        }
        syncModPanelUi();
      });
    }

    if (dom.btnModKillAll) {
      dom.btnModKillAll.addEventListener('click', () => {
        const count = game.enemies.length;
        for (let i = game.enemies.length - 1; i >= 0; i--) {
          const e = game.enemies[i];
          addScorePoints(e.scoreVal || 150);
          addKillCash((e.type === 'boss' || e.type === 'final_boss') ? 160 : (e.type === 'brute' ? 35 : 18));
          spawnSparkBurst(e.x, e.y, 0, (e.type === 'boss' || e.type === 'final_boss') ? 36 : 16, 40, 175, ['#ffffff', '#ffd400', '#ff2a55'], 0.35);
          addFloorDecal(e.x, e.y, '#26090e');
        }
        game.enemies.length = 0;
        if (count > 0) {
          soundSys.playHitEffect(true);
          game.shakeMag = Math.max(game.shakeMag, 5.0);
        }
        updateHud();
        if (dom.modStatus) {
          dom.modStatus.textContent = count > 0 ? `KILLED ${count} ENEMIES` : 'NO ACTIVE ENEMIES ON MAP';
        }
        syncModPanelUi();
      });
    }

    if (dom.btnModGiveCash) {
      dom.btnModGiveCash.addEventListener('click', () => {
        const raw = dom.modCashInput ? parseInt(dom.modCashInput.value, 10) : 0;
        const amount = Number.isFinite(raw) ? Math.max(0, raw) : 0;
        if (amount <= 0) {
          if (dom.modStatus) dom.modStatus.textContent = 'ENTER A VALID CASH AMOUNT > 0';
          return;
        }
        game.cash += amount;
        soundSys.playPickupEffect();
        pulseHudPlate(dom.hudCashPlate, 'px-snap-anim');
        updateHud();
        if (dom.modStatus) {
          dom.modStatus.textContent = `ADDED $${amount} (TOTAL: $${game.cash})`;
        }
        syncModPanelUi();
      });
    }

    let lastFrameTime = performance.now();
    let rafId = null;
    let backgroundTickTimer = null;
    let bracketAnimTick = 0;

    function stepFrame(now) {
      try {
        const rawDt = (now - lastFrameTime) / 1000;
        lastFrameTime = now;
        const dt = Math.max(0.001, Math.min(0.05, Number.isFinite(rawDt) ? rawDt : 0.016));
        bracketAnimTick += dt;

        if (dom.teammateOverlay && !dom.teammateOverlay.classList.contains('hidden')) {
          drawSteppedBracketsOnCanvas(dom.teammateBrackets, '#ffd400', Math.floor(bracketAnimTick * 8));
        }
        if (!dom.modalOverlay.classList.contains('hidden')) {
          drawSteppedBracketsOnCanvas(
            dom.modalBrackets,
            game.mode === 'dead' && game.isNewBest ? '#ffd400' : '#ffffff',
            Math.floor(bracketAnimTick * 6)
          );
        }

        if (game.mode === 'playing' || game.mode === 'dying') {
          mpSyncFrame(dt);
          updateSimulation(dt);
        } else if (game.mode === 'dead') {
          mpSyncFrame(dt);
          updateBestScoreCountUp(dt);
        }

        renderFrame();
      } catch (err) {
        console.error('[DEAD GROUND] Frame error recovered:', err);
        game.deathFlashTimer = 0;
        if (game.mode === 'dying') {
          game.mode = 'dead';
          dom.modalOverlay.classList.remove('hidden');
        }
      }
    }

    function mainLoop(now) {
      stepFrame(now);
      rafId = requestAnimationFrame(mainLoop);
    }

    // Smoothly update UI parallax even while paused or on menus
    setInterval(() => {
      if (game.mode !== 'playing' && game.mode !== 'dying') {
        const normMouseX = Math.max(-1, Math.min(1, (game.mouseScreenX / INTERNAL_W) * 2 - 1));
        const normMouseY = Math.max(-1, Math.min(1, (game.mouseScreenY / INTERNAL_H) * 2 - 1));
        const targetParallaxX = -normMouseX * 8;
        const targetParallaxY = -normMouseY * 6;
        game.uiParallaxX += (targetParallaxX - game.uiParallaxX) * 0.22;
        game.uiParallaxY += (targetParallaxY - game.uiParallaxY) * 0.22;
        if (dom.hudTop) {
          dom.hudTop.style.transform = `translate3d(${game.uiParallaxX.toFixed(2)}px, ${game.uiParallaxY.toFixed(2)}px, 0)`;
        }
        if (dom.hudBottom) {
          dom.hudBottom.style.transform = `translate3d(${(-game.uiParallaxX * 0.85).toFixed(2)}px, ${(-game.uiParallaxY * 0.85).toFixed(2)}px, 0)`;
        }
      }
    }, 16);

    // Keep animation loop alive if a frame is ever skipped
    setInterval(() => {
      if (!document.hidden && (performance.now() - lastFrameTime) > 120) {
        lastFrameTime = performance.now() - 16;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        rafId = requestAnimationFrame(mainLoop);
      }
    }, 250);

    updateHud();
    if (window.deadGroundOnlineSync) {
      window.deadGroundOnlineSync.then((online) => {
        if (!online) return;
        online.watchLeaderboard((topList) => {
          const topEntry = topList && topList[0];
          if (topEntry && typeof topEntry.score === 'number' && topEntry.score > game.highScore) {
            game.highScore = topEntry.score;
            try { localStorage.setItem(HIGH_SCORE_KEY, String(game.highScore)); } catch (_) {}
            updateHud();
          }
        });
      }).catch(() => {});
    }
    requestAnimationFrame(() => {
      drawSteppedBracketsOnCanvas(dom.modalBrackets, '#ffffff', 0);
    });
    startHighQualityNetworkStream();
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(mainLoop);
  
