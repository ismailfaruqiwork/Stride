const tabButtons = document.querySelectorAll(".tab-btn");
const tabPanels = document.querySelectorAll(".tab-panel");
const playBtn = document.getElementById("playBtn");

tabButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const target = button.dataset.tab;

    tabButtons.forEach((btn) => btn.classList.remove("active"));
    tabPanels.forEach((panel) => panel.classList.remove("active"));

    button.classList.add("active");
    document.getElementById(target).classList.add("active");
  });
});

let isPlaying = false;

playBtn.addEventListener("click", () => {
  isPlaying = !isPlaying;
  playBtn.textContent = isPlaying ? "❚❚" : "▶";
});

// Long Window Analytics fullscreen toggle
const analyticsPanel = document.querySelector('.detector-stack');
const analyticsToggle = document.querySelector('.btn-maximize');

if (analyticsToggle && analyticsPanel) {
  analyticsToggle.addEventListener('click', () => {
    const isFull = analyticsPanel.classList.toggle('fullscreen');
    analyticsToggle.textContent = isFull ? '✕' : '⤢';
    analyticsToggle.setAttribute('aria-pressed', isFull);
    document.body.style.overflow = isFull ? 'hidden' : '';
  });

  // Close on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && analyticsPanel.classList.contains('fullscreen')) {
      analyticsPanel.classList.remove('fullscreen');
      analyticsToggle.textContent = '⤢';
      analyticsToggle.setAttribute('aria-pressed', 'false');
      document.body.style.overflow = '';
    }
  });
}