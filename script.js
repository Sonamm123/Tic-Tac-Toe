(function(){
  const app = document.getElementById('app');
  const boardEl = document.getElementById('board');
  const modeSel = document.getElementById('mode');
  const firstSel = document.getElementById('first');
  const themeSel = document.getElementById('theme');
  const soundToggle = document.getElementById('soundToggle');
  const xWinsEl = document.getElementById('xWins');
  const oWinsEl = document.getElementById('oWins');
  const drawsEl = document.getElementById('draws');
  const turnLabel = document.getElementById('turnLabel');
  const modeLabel = document.getElementById('modeLabel');
  const btnNew = document.getElementById('btnNew');
  const btnReset = document.getElementById('btnReset');
  const btnUndo = document.getElementById('btnUndo');
  const btnUndoTurn = document.getElementById('btnUndoTurn');

  let cells = Array(9).fill(null); // 'X' | 'O' | null
  let turn = 'X';
  let mode = 'pvp'; // 'pvp' | 'cpu'
  let first = 'human'; // 'human' | 'cpu'
  let history = []; // stack of indexes moved (chronological)
  let finished = false;

  const store = {
    read(key, fallback){ try{ return JSON.parse(localStorage.getItem(key)) ?? fallback }catch{ return fallback } },
    write(key, val){ try{ localStorage.setItem(key, JSON.stringify(val)) }catch{} }
  }
  const statsKey = 'ttt-stats-v2';
  const settingsKey = 'ttt-settings-v2';
  let stats = store.read(statsKey, { x:0, o:0, d:0 });
  let settings = store.read(settingsKey, { theme:'theme-dark', mode:'pvp', first:'human', sound:true });

  // Apply settings
  document.body.classList.remove('theme-dark','theme-light','theme-neon');
  document.body.classList.add(settings.theme);
  themeSel.value = settings.theme;
  soundToggle.checked = !!settings.sound;
  modeSel.value = settings.mode; mode = settings.mode;
  firstSel.value = settings.first; first = settings.first;

  updateStatsUI();
  updateModeUI();

  const cellButtons=[];
  for(let i=0;i<9;i++){
    const btn=document.createElement('button');
    btn.className='cell';
    btn.setAttribute('role','gridcell');
    btn.setAttribute('aria-label',`Cell ${i+1}`);
    btn.dataset.index=i;
    btn.addEventListener('click', ()=> handleMove(i));
    btn.addEventListener('keydown', (e)=>{
      if(/[1-9]/.test(e.key)){
        const idx = parseInt(e.key,10)-1; handleMove(idx);
      } else if(e.key==='Enter' || e.key===' '){ handleMove(i); }
    });
    boardEl.appendChild(btn);
    cellButtons.push(btn);
  }

  function updateBoardUI(){
    boardEl.querySelectorAll('.line-win').forEach(el=>el.remove());
    cellButtons.forEach((btn,i)=>{
      btn.classList.remove('win-highlight');
      btn.innerHTML = '';
      if(cells[i]){
        const span=document.createElement('span');
        span.className = `mark ${cells[i].toLowerCase()}`;
        span.textContent=cells[i];
        btn.appendChild(span);
      }
      btn.disabled = finished || !!cells[i];
    });
    turnLabel.textContent = turn;
  }

  function updateStatsUI(){
    xWinsEl.textContent = stats.x;
    oWinsEl.textContent = stats.o;
    drawsEl.textContent = stats.d;
  }

  function updateModeUI(){
    modeLabel.textContent = mode==='cpu'? 'Single Player' : 'Two Players';
    firstSel.parentElement.style.display = mode==='cpu'? 'flex':'none';
  }

  function saveSettings(){
    settings = { theme: themeSel.value, mode, first, sound: soundToggle.checked };
    store.write(settingsKey, settings);
  }

  // Web Audio tiny beeps
  const audio = {
    ctx: null,
    init(){ if(!this.ctx){ this.ctx = new (window.AudioContext||window.webkitAudioContext)() } },
    beep(freq=440, dur=0.06, type='sine', gain=0.05){
      if(!soundToggle.checked) return;
      this.init();
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(gain, t);
      o.connect(g).connect(this.ctx.destination);
      o.start(); o.stop(t+dur);
    },
    click(){ this.beep(520, .045, 'triangle', .06) },
    win(){ this.beep(660, .08, 'square', .07); setTimeout(()=>this.beep(880,.12,'square',.06),90) },
    lose(){ this.beep(180, .12, 'sine', .07) },
    draw(){ this.beep(300, .06); setTimeout(()=>this.beep(360,.06),70); }
  }

  function handleMove(i){
    if(finished || cells[i]) return;

    // If CPU starts and it's CPU's turn, block human clicks
    if(mode==='cpu' && ((first==='cpu' && turn==='X') || (first==='human' && turn==='O'))){ return; }

    place(i, turn);
    audio.click();
    if(checkGameOver()) return;

    // CPU reply
    if(mode==='cpu'){
      disableBoard(true);
      setTimeout(()=>{
        const move = bestMove(turn);
        if(move!=null){ place(move, turn); }
        if(!checkGameOver()){ /* continue */ }
        disableBoard(false);
      }, 180);
    }
  }

  function place(i, mark){
    cells[i]=mark; history.push(i);
    turn = (turn==='X')? 'O' : 'X';
    updateBoardUI();
  }

  function disableBoard(state){
    cellButtons.forEach(b=> b.disabled = state || finished || !!cells[b.dataset.index]);
  }

  function checkGameOver(){
    const wins = [
      [0,1,2],[3,4,5],[6,7,8],
      [0,3,6],[1,4,7],[2,5,8],
      [0,4,8],[2,4,6]
    ];
    for(const line of wins){
      const [a,b,c] = line;
      if(cells[a] && cells[a]===cells[b] && cells[a]===cells[c]){
        finished = true;
        drawWinLine(a,b,c);
        [a,b,c].forEach(idx=> cellButtons[idx].classList.add('win-highlight'));
        const winner = cells[a];
        if(winner==='X'){ stats.x++; audio.win(); } else { stats.o++; audio.win(); }
        store.write(statsKey, stats);
        updateStatsUI();
        flashStatus(`${winner} wins!`);
        return true;
      }
    }
    if (cells.every(Boolean)) {
  finished = true;
  stats.d++;
  store.write(statsKey, stats);
  updateStatsUI();
  audio.draw();
  flashStatus(`It's a draw.`);

  // Shake effect
  boardEl.classList.add('draw');
  setTimeout(()=> boardEl.classList.remove('draw'), 500);

  // Confetti burst
  for(let i=0;i<20;i++){
    const piece = document.createElement('div');
    piece.className = 'confetti';
    piece.style.left = `${Math.random()*100}%`;
    piece.style.background = ['#facc15','#38bdf8','#ef4444','#22c55e'][Math.floor(Math.random()*4)];
    piece.style.animationDuration = `${0.6+Math.random()*0.8}s`;
    boardEl.appendChild(piece);
    setTimeout(()=> piece.remove(), 1500);
  }
  return true;
}

  return false;
  }

  function flashStatus(msg){
    const pill = document.querySelector('.turn');
    pill.textContent = msg;
    pill.parentElement.classList.add('flash');
    setTimeout(()=>{ pill.parentElement.classList.remove('flash'); turnLabel.textContent = turn; }, 1200);
  }

  // ✅ Corrected Win Line Drawing
  function drawWinLine(a,b,c){
    const overlay = document.createElement('div');
    overlay.className = 'line-win';
    overlay.style.position = 'absolute';
    overlay.style.top = 0;
    overlay.style.left = 0;

    // Cell & board rects
    const rectA = cellButtons[a].getBoundingClientRect();
    const rectC = cellButtons[c].getBoundingClientRect();
    const boardRect = boardEl.getBoundingClientRect();

    // Centers relative to board
    const x1 = (rectA.left + rectA.width/2) - boardRect.left;
    const y1 = (rectA.top + rectA.height/2) - boardRect.top;
    const x2 = (rectC.left + rectC.width/2) - boardRect.left;
    const y2 = (rectC.top + rectC.height/2) - boardRect.top;

    // Geometry
    const dx = x2-x1, dy = y2-y1;
    const len = Math.hypot(dx,dy);
    const angle = Math.atan2(dy,dx)*180/Math.PI;

    // Line
    const line = document.createElement('div');
    line.className='line';
    line.style.left = `${x1}px`;
    line.style.top = `${y1}px`;
    line.style.width = `${len}px`;
    line.style.transform = `rotate(${angle}deg) translateY(-50%)`;

    overlay.appendChild(line);
    boardEl.appendChild(overlay);
  }
  

  function emptyIndices(board){
    const res=[]; for(let i=0;i<9;i++) if(!board[i]) res.push(i); return res;
  }

  // Simple but strong CPU
  function bestMove(player){
    // Try immediate win
    for(const i of emptyIndices(cells)){
      cells[i]=player; if(isWin(cells, player)){ cells[i]=null; return i } cells[i]=null;
    }
    // Block opponent immediate win
    const opp = player==='X' ? 'O':'X';
    for(const i of emptyIndices(cells)){
      cells[i]=opp; if(isWin(cells, opp)){ cells[i]=null; return i } cells[i]=null;
    }
    // Center
    if(!cells[4]) return 4;
    // Corners preference
    const corners = [0,2,6,8].filter(i=>!cells[i]);
    if(corners.length) return corners[Math.floor(Math.random()*corners.length)];
    // Otherwise any
    const empties = emptyIndices(cells);
    return empties.length ? empties[Math.floor(Math.random()*empties.length)] : null;
  }

  function isWin(b, p){
    return (
      (b[0]===p && b[1]===p && b[2]===p) ||
      (b[3]===p && b[4]===p && b[5]===p) ||
      (b[6]===p && b[7]===p && b[8]===p) ||
      (b[0]===p && b[3]===p && b[6]===p) ||
      (b[1]===p && b[4]===p && b[7]===p) ||
      (b[2]===p && b[5]===p && b[8]===p) ||
      (b[0]===p && b[4]===p && b[8]===p) ||
      (b[2]===p && b[4]===p && b[6]===p)
    );
  }

  function newGame(){
    cells = Array(9).fill(null);
    history = [];
    finished = false;
    turn = 'X';
    updateBoardUI();
    if(mode==='cpu' && first==='cpu'){
      setTimeout(()=>{ const mv = bestMove('X'); place(mv,'X'); }, 180);
    }
  }

  function resetStats(){
    stats = {x:0,o:0,d:0};
    store.write(statsKey, stats);
    updateStatsUI();
    flashStatus('Stats reset');
  }

  function undo(steps=1){
    while(steps-- > 0){
      const idx = history.pop();
      if(idx==null) break;
      // Determine who placed last mark by inverting the upcoming turn
      turn = (turn==='X')? 'O' : 'X';
      cells[idx] = null;
    }
    finished=false; updateBoardUI();
  }

  // Events
  btnNew.addEventListener('click', newGame);
  btnReset.addEventListener('click', resetStats);
  btnUndo.addEventListener('click', ()=> undo(1));
  btnUndoTurn.addEventListener('click', ()=>{ undo( history.length>=2 ? 2 : 1 ); });
  modeSel.addEventListener('change', (e)=>{ mode = e.target.value; updateModeUI(); saveSettings(); newGame(); });
  firstSel.addEventListener('change', (e)=>{ first = e.target.value; saveSettings(); newGame(); });
  themeSel.addEventListener('change', (e)=>{ document.body.classList.remove('theme-dark','theme-light','theme-neon'); document.body.classList.add(e.target.value); saveSettings(); });
  soundToggle.addEventListener('change', saveSettings);

  // Kick off
  updateBoardUI();
  newGame();
})();
