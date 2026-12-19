const player = document.querySelector("#player");
const rows = document.querySelectorAll("tr[data-score]");
let stopAt = null;
player.addEventListener("scrub",()=>{stopAt=null});
for(const row of rows) {
  const decision=row.querySelector(".decision");
  decision.classList.toggle("detected",decision.textContent==="Есть сигнал");
}
for (const button of document.querySelectorAll(".listen")) {
  button.onclick = () => {
    if(!player.paused && stopAt===Number(button.dataset.start)+5){player.pause();return;}
    player.currentTime = Number(button.dataset.start);
    stopAt = player.currentTime + 5;
    player.play();
  };
}
player.ontimeupdate = () => {
  if (stopAt !== null && player.currentTime >= stopAt) player.pause();
  rows.forEach((row, i) => row.classList.toggle("playing",
    !player.paused && Math.floor(player.currentTime / 5) === i));
};
player.onpause = () => {
  stopAt = null;
  rows.forEach(row => row.classList.remove("playing"));
};
for (const link of document.querySelectorAll("[data-cut]")) {
  link.onclick = event => {
    event.preventDefault();
    document.querySelectorAll("[data-cut]").forEach(a => a.removeAttribute("aria-current"));
    link.setAttribute("aria-current", "page");
    const cut = Number(link.dataset.cut);
    document.querySelector("#threshold").textContent = cut.toFixed(4).replace(".", ",");
    rows.forEach(row => {
      const positive = row.dataset.positive === "1";
      const pred = Number(row.dataset.score) >= cut;
      row.querySelector(".decision").textContent = pred ? "Есть сигнал" : "Нет сигнала";
      row.querySelector(".decision").classList.toggle("detected",pred);
      const check = row.querySelector(".outcome");
      if (check) {
        check.textContent = pred === positive ? "Совпадение" : pred ? "Ложный сигнал" : "Пропуск";
        check.className = "outcome " + (pred === positive ? "muted" : "trend-up");
      }
    });
  };
}
