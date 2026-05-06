const CLOCK_TICK_MS = 1000;
const DEFAULT_SIGNIN_LABEL = 'เข้าสู่ระบบด้วย Google';
const LOADING_SIGNIN_LABEL = 'กำลังเข้าสู่ระบบ...';

let clockTimer = null;

export function initLoginScreen({ onSignIn } = {}) {
  renderLoginDateLabels();
  startLoginClock();
  bindSignInButton(onSignIn);
}

export function setLoginBusy(isBusy) {
  const button = document.getElementById('signin-btn');
  if (!button) return;

  button.dataset.loading = isBusy ? '1' : '0';
  button.disabled = isBusy;
  button.setAttribute('aria-busy', String(isBusy));

  const label = button.querySelector('.g-label');
  if (label) {
    label.textContent = isBusy ? LOADING_SIGNIN_LABEL : DEFAULT_SIGNIN_LABEL;
  }
}

function bindSignInButton(onSignIn) {
  const button = document.getElementById('signin-btn');
  if (!button || typeof onSignIn !== 'function') return;

  button.addEventListener('click', event => {
    event.preventDefault();
    if (button.dataset.loading === '1') return;
    onSignIn(event);
  });
}

function startLoginClock() {
  const clock = document.getElementById('login-clock');
  if (!clock) return;

  const render = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    clock.textContent = `${hh}:${mm}`;
  };

  render();
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(render, CLOCK_TICK_MS);
}

function renderLoginDateLabels() {
  const now = new Date();
  const year = now.getFullYear();
  const quarter = Math.floor(now.getMonth() / 3) + 1;
  setText('loginQuarterLabel', `Private promotion workspace - Q${quarter}/${year}`);
  setText('loginScheduleDate', 'ข้อมูลจริงจะแสดงหลังยืนยันสิทธิ์');
  setText('copyrightYear', String(year));
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}
