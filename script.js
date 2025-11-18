// --- CONFIG FIREBASE ---
const firebaseConfig = {
  apiKey: "AIzaSyAE8WJTc4TFtBPAI1rke8X1c0wwq9UoxCY",
  authDomain: "anigoon-d4ac9.firebaseapp.com",
  projectId: "anigoon-d4ac9",
  storageBucket: "anigoon-d4ac9.firebasestorage.app",
  messagingSenderId: "130794770496",
  appId: "1:130794770496:web:8924e75715d1362a560fa5",
  measurementId: "G-QCGXVN7ZGQ"
};

// --- INIT FIREBASE ---
let db, leaderboardCol, user;
if (typeof firebase !== 'undefined') {
    try {
        firebase.initializeApp(firebaseConfig);
        db = firebase.firestore();
        const auth = firebase.auth();
        // IMPORTANT : On utilise une collection 'leaderboard_v2' pour repartir à zéro
        leaderboardCol = db.collection('leaderboard_v2');
        auth.signInAnonymously().then((u) => {
            user = u.user;
            console.log("✅ Connected UID:", user.uid);
        });
    } catch (e) { console.warn("Offline Mode"); }
}

// --- DOM ---
const player = document.getElementById('player');
const gameContainer = document.getElementById('game-container');
const bgLayer = document.getElementById('background-layer');
const infoScreen = document.getElementById('info-screen');
const characterMenu = document.getElementById('character-menu');
const scoreElement = document.getElementById('score');
const ground = document.getElementById('ground');
const invincibleTimerText = document.getElementById('invincible-timer');
const usernameInput = document.getElementById('username-input');
const pfpInput = document.getElementById('pfp-input');
const pfpPreview = document.getElementById('pfp-preview');
const leaderboardModal = document.getElementById('leaderboard-modal');
const leaderboardList = document.getElementById('leaderboard-list');
const finalScoreText = document.getElementById('final-score');

// AUDIO
const sfxJump = document.getElementById('sfx-jump');
const sfxCollect = document.getElementById('sfx-collect');
const sfxDie = document.getElementById('sfx-die');

// CONSTANTES PHYSIQUE (DINO STYLE)
const GRAVITY = 0.6;
const JUMP_FORCE = 12; // Force initiale du saut
const BASE_SPEED = 5;  // Vitesse de départ
const BRAINROT_WORDS = ["Skibidi", "Gyatt", "Rizz", "Sigma", "Ohio", "Bussin", "Cooked", "Fanum Tax", "Grimace", "Edging", "Gooning", "Mewing", "Alpha", "Griddy", "Diddy", "Baby Gronk", "Livvy", "Sus", "Imposter", "Among Us", "Ratio", "L Bozo", "Bing Chilling", "Mogging", "Yapping", "Glizzy", "Cap", "Only in Ohio"];

// VARIABLES
let isGameOver = false, isGameStarted = false, isCharacterSelected = false, isGameFrozen = false;
let score = 0, gameSpeed = BASE_SPEED;
let obstacles = [], clouds = [], powerups = [];
let gameLoopId, spawnTimerId, cloudTimerId, powerupSpawnTimerId, invincibleIntervalId;
let playerY = 0, velocityY = 0, isGrounded = true, isInvincible = false;
let userPfpData = null;

// --- PROFIL ---
pfpInput.addEventListener('change', function(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(event) {
        const img = new Image();
        img.src = event.target.result;
        img.onload = function() {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            canvas.width = 64; canvas.height = 64;
            ctx.drawImage(img, 0, 0, 64, 64);
            userPfpData = canvas.toDataURL('image/jpeg', 0.7);
            pfpPreview.src = userPfpData;
            localStorage.setItem('brainrot_pfp', userPfpData);
        }
    }
    reader.readAsDataURL(file);
});

if(localStorage.getItem('brainrot_username')) usernameInput.value = localStorage.getItem('brainrot_username');
if(localStorage.getItem('brainrot_pfp')) {
    userPfpData = localStorage.getItem('brainrot_pfp');
    pfpPreview.src = userPfpData;
}

// --- GLOBAL FUNCTIONS ---
function selectCharacter(event, imageSrc) {
    if(event) { event.stopPropagation(); event.preventDefault(); }
    let name = usernameInput.value.trim();
    if (!name) { name = "Sigma" + Math.floor(Math.random() * 1000); usernameInput.value = name; }
    localStorage.setItem('brainrot_username', name);
    player.src = imageSrc;
    characterMenu.style.display = 'none';
    infoScreen.style.display = 'flex';
    infoScreen.innerHTML = "READY?<br>TAP TO MOG";
    isCharacterSelected = true;
}

function showLeaderboard() {
    leaderboardModal.style.display = 'flex';
    leaderboardList.innerHTML = "<li>Loading Rizz...</li>";
    
    if (db && leaderboardCol) {
        leaderboardCol.orderBy("score", "desc").limit(20).get().then((snap) => {
            leaderboardList.innerHTML = "";
            if (snap.empty) { leaderboardList.innerHTML = "<li>No online scores.</li>"; } 
            else {
                let i = 1;
                snap.forEach((doc) => {
                    const data = doc.data();
                    const pfp = data.pfp || "https://api.dicebear.com/7.x/pixel-art/svg?seed=" + data.username;
                    const li = document.createElement('li');
                    li.innerHTML = `<div class="rank-info"><span style="width:20px;">${i}.</span><img src="${pfp}" class="rank-pfp"><span>${data.username}</span></div><span>${data.score}</span>`;
                    leaderboardList.appendChild(li);
                    i++;
                });
            }
        }).catch(() => leaderboardList.innerHTML = "<li>Offline Mode</li>");
    } else {
        leaderboardList.innerHTML = "<li>Offline Mode</li>";
    }
}

async function saveScore() {
    const name = usernameInput.value;
    const finalScore = Math.floor(score);
    const pfp = userPfpData;
    
    if (db && user && leaderboardCol) {
        const userDoc = leaderboardCol.doc(user.uid);
        userDoc.get().then((doc) => {
            if (doc.exists) {
                if (finalScore > doc.data().score) {
                    userDoc.update({ username: name, score: finalScore, pfp: pfp, timestamp: firebase.firestore.FieldValue.serverTimestamp() });
                } else {
                    userDoc.update({ username: name, pfp: pfp });
                }
            } else {
                userDoc.set({ username: name, score: finalScore, pfp: pfp, uid: user.uid, timestamp: firebase.firestore.FieldValue.serverTimestamp() });
            }
        });
    }
}

function playSound(sound) { try { sound.currentTime = 0; sound.play(); } catch (e) {} }

// --- GAME LOGIC ---

function getSpawnX() { return gameContainer.offsetWidth; }

function spawnCloud() {
    if (isGameOver || isGameFrozen) { if(isGameFrozen) setTimeout(spawnCloud, 100); return; }
    const c = document.createElement('div');
    c.classList.add('cloud');
    c.innerText = BRAINROT_WORDS[Math.floor(Math.random() * BRAINROT_WORDS.length)];
    c.style.fontSize = (Math.random()*10+12) + 'px';
    c.style.top = (Math.random()*40) + '%'; c.style.left = getSpawnX() + 'px';
    bgLayer.appendChild(c);
    clouds.push({ el: c, spd: Math.random()*1.5+0.5 });
    setTimeout(spawnCloud, Math.random()*1500+500);
}

function spawnObstacle() {
    if (isGameOver || isGameFrozen) { if(isGameFrozen) setTimeout(spawnObstacle, 100); return; }
    const o = document.createElement('div');
    o.classList.add('obstacle');
    // Hauteur Max 80px (toujours sautable)
    if(Math.random() < 0.5) o.style.height = '80px'; else o.style.height = '50px';
    
    o.style.left = getSpawnX() + 'px';
    gameContainer.appendChild(o);
    obstacles.push(o);
    
    // Distance minimum entre obstacles basée sur la vitesse
    const min = 1600/(gameSpeed/5); 
    const max = 3000/(gameSpeed/5);
    setTimeout(spawnObstacle, Math.random()*(max-min)+min);
}

function spawnPowerup() {
    if (isGameOver || isGameFrozen) { if(isGameFrozen) setTimeout(spawnPowerup, 100); return; }
    const p = document.createElement('div');
    p.classList.add('powerup');
    p.style.bottom = (Math.random()*150 + 80) + 'px'; p.style.left = getSpawnX() + 'px';
    gameContainer.appendChild(p);
    powerups.push(p);
    setTimeout(spawnPowerup, Math.random()*15000+15000);
}

function activateInvincibility() {
    isInvincible = true; player.classList.add('invisible'); playSound(sfxCollect);
    document.body.classList.add('shake'); setTimeout(()=>document.body.classList.remove('shake'), 500);
    isGameFrozen = true; ground.style.animationPlayState = 'paused';
    setTimeout(() => { isGameFrozen = false; if(!isGameOver) ground.style.animationPlayState = 'running'; }, 200);
    let t = 5; invincibleTimerText.innerText = "ANIMAL GOON: " + t; invincibleTimerText.style.display = 'block';
    clearInterval(invincibleIntervalId);
    invincibleIntervalId = setInterval(() => {
        if(isGameFrozen) return; t--; invincibleTimerText.innerText = "ANIMAL GOON: " + t;
        if(t<=0) { isInvincible = false; player.classList.remove('invisible'); invincibleTimerText.style.display = 'none'; clearInterval(invincibleIntervalId); }
    }, 1000);
}

function applyGravity() {
    if(!isGrounded) { 
        playerY += velocityY; 
        velocityY -= GRAVITY; 
    } else { 
        playerY = 0; velocityY = 0; 
    }
    
    if(playerY < 0) { 
        playerY = 0; 
        isGrounded = true; 
        velocityY = 0; 
    }
    player.style.bottom = `calc(10vh + ${playerY}px)`;
}

function jump() {
    if(isGrounded) { isGrounded = false; velocityY = JUMP_FORCE; playSound(sfxJump); }
}

function gameLoop() {
    if (isGameOver) return;
    if (isGameFrozen) { gameLoopId = requestAnimationFrame(gameLoop); return; }

    applyGravity();
    score += 0.1; 
    scoreElement.innerText = `SCORE: ${Math.floor(score)}`;
    if (score >= 300) document.body.classList.add('pro-mode');
    else document.body.classList.remove('pro-mode');
    
    // Accélération très lente (Dino style)
    gameSpeed += 0.001;

    // OBSTACLES
    for (let i=obstacles.length-1; i>=0; i--) {
        const o = obstacles[i];
        let left = parseFloat(o.style.left);
        left -= gameSpeed; 
        o.style.left = left + 'px';
        
        if(left < -100) { o.remove(); obstacles.splice(i,1); }

        // Hitbox avec marge (15px)
        const pRect = player.getBoundingClientRect();
        const oRect = o.getBoundingClientRect();
        const pad = 15; 
        if(!(pRect.right-pad < oRect.left || pRect.left+pad > oRect.right || pRect.bottom-pad < oRect.top || pRect.top+pad > oRect.bottom)) {
            if(!isInvincible) { playSound(sfxDie); endGame(); }
        }
    }
    
    // POWERUPS
    for (let i=powerups.length-1; i>=0; i--) {
        const p = powerups[i];
        let left = parseFloat(p.style.left);
        left -= gameSpeed; p.style.left = left + 'px';
        if(left < -100) { p.remove(); powerups.splice(i,1); }
        const pRect = player.getBoundingClientRect(); const oRect = p.getBoundingClientRect();
        if(!(pRect.right < oRect.left || pRect.left > oRect.right || pRect.bottom < oRect.top || pRect.top > oRect.bottom)) {
            p.remove(); powerups.splice(i,1); activateInvincibility();
        }
    }

    // CLOUDS
    for (let i=clouds.length-1; i>=0; i--) {
        const c = clouds[i].el;
        let left = parseFloat(c.style.left);
        left -= clouds[i].spd; c.style.left = left + 'px';
        if(left < -300) { c.remove(); clouds.splice(i,1); }
    }

    gameLoopId = requestAnimationFrame(gameLoop);
}

function startGame() {
    isGameStarted = true; isGameOver = false; isInvincible = false; isGameFrozen = false;
    score = 0; gameSpeed = BASE_SPEED; obstacles = []; clouds = []; powerups = [];
    playerY = 0; velocityY = 0; isGrounded = true;
    player.style.bottom = '10vh'; player.classList.remove('invisible');
    document.body.classList.remove('pro-mode'); scoreElement.innerText = 'SCORE: 0';
    infoScreen.style.display = 'none'; ground.style.animationPlayState = 'running';
    document.querySelectorAll('.obstacle, .cloud, .powerup').forEach(e=>e.remove());
    gameLoopId = requestAnimationFrame(gameLoop);
    spawnObstacle(); spawnCloud(); spawnPowerup();
}

function endGame() {
    isGameOver = true; cancelAnimationFrame(gameLoopId);
    infoScreen.style.display = 'flex';
    if(finalScoreText) finalScoreText.innerText = Math.floor(score);
    ground.style.animationPlayState = 'paused';
    saveScore();
}

function handleInput(e) {
    if(isGameFrozen) return;
    if(e.target.closest('#character-menu') || e.target.closest('#leaderboard-modal') || e.target.tagName==='INPUT' || e.target.tagName==='BUTTON' || e.target.closest('.profile-section')) return;
    if(e.type === 'keydown' && e.code !== 'Space') return;
    if(e.type === 'touchstart') e.preventDefault(); 
    if(!isCharacterSelected) return;
    if(!isGameStarted) startGame(); else if(isGameOver) location.reload(); else jump();
}

window.addEventListener('keydown', handleInput);
window.addEventListener('touchstart', handleInput, {passive: false});
window.addEventListener('mousedown', handleInput);