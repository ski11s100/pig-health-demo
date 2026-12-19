// Общие элементы навигации и проигрыватель. При ошибке декодирования остаётся штатный плеер.
for (const opener of document.querySelectorAll('[data-open]')) {
  const panel = document.getElementById(opener.dataset.open)
  opener.onclick = () => panel.showModal()
  panel.querySelector('.close').onclick = () => panel.close()
  panel.addEventListener('click', event => {
    if (event.target !== panel) return
    const box=panel.getBoundingClientRect()
    if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)panel.close()
  })
}
for (const field of document.querySelectorAll('.sample-controls input[type=file]')) {
  field.onchange = () => {
    document.getElementById('audio-hint').textContent = field.files[0]?.name || 'Выберите WAV от 5 до 60 секунд'
  }
}
for (const table of document.querySelectorAll('.alerts-table,.windows,.sounds table,.ranking-table,#results table')) {
  const headings = [...table.querySelectorAll('thead th')].map(th => th.textContent)
  for(const row of table.tBodies[0].rows) {
    for(const cell of row.cells) cell.dataset.label = headings[cell.cellIndex]
  }
}

function paintWave(canvas, signal, fraction, small) {
  const w = canvas.clientWidth, h = canvas.clientHeight
  if(!w || !h) return
  const scale = Math.min(2,window.devicePixelRatio || 1)
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx=canvas.getContext('2d')
  ctx.scale(scale,scale)
  const step = small ? 3 : w<400 ? 3.5 : 4.5
  const count = Math.floor(w/step)
  const peaks=[]
  let max=0.001
  for(let i=0;i<count;i++){
    let peak=0
    const end=Math.floor(signal.length*(i+1)/count)
    for(let j=Math.floor(signal.length*i/count);j<end;j++)peak=Math.max(peak,Math.abs(signal[j]))
    peaks.push(peak)
    max=Math.max(max,peak)
  }
  const gradient=ctx.createLinearGradient(0,0,w,0)
  gradient.addColorStop(0,'#a698ff')
  gradient.addColorStop(.55,'#d2afff')
  gradient.addColorStop(1,'#ffb3cf')
  ctx.lineWidth=step*.61
  ctx.lineCap='round'
  for(let i=0;i<count;i++){
    const x=(i+.5)*w/count, a=Math.max(1,(h*.48-2)*Math.pow(peaks[i]/max,.55))
    ctx.strokeStyle=x/w<fraction ? (small?'#44239d':'#fff') : small?'#9b8bea':gradient
    ctx.beginPath()
    ctx.moveTo(x,h/2-a)
    ctx.lineTo(x,h/2+a)
    ctx.stroke()
  }
}
function clock(value){
  const n=Math.floor(value || 0)
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
}
async function upgradePlayer(audio) {
  const wrap=audio.closest('.sound-strip')
  const compact=wrap.classList.contains('short')
  const bytes=await (await fetch(audio.src)).arrayBuffer()
  const ctx=new OfflineAudioContext(1,1,16000)
  const decoded=await ctx.decodeAudioData(bytes)
  const signal=decoded.getChannelData(0)
  const duration=decoded.duration
  const button=document.createElement('button')
  button.type='button'
  button.className='play'
  const wave=document.createElement('div')
  wave.className='wave'
  const canvas=document.createElement('canvas')
  const range=document.createElement('input')
  range.type='range'
  range.min=0
  range.max=duration
  range.step=compact ? .01:.1
  range.value=0
  range.setAttribute('aria-label','Перемотка записи')
  wave.append(canvas,range)
  wrap.prepend(button,wave)
  audio.hidden=true
  wrap.classList.add('enhanced')
  const time=wrap.querySelector('.timecode')
  const label=audio.getAttribute('aria-label')||'запись'
  const parts=[...document.querySelectorAll('.listen[data-start] canvas')]
  const update=()=>{
    const now=audio.currentTime
    range.value=now
    range.setAttribute('aria-valuetext',clock(now)+' из '+clock(duration))
    if(time)time.textContent=clock(now)+' / '+clock(duration)
    paintWave(canvas,signal,now/duration,compact)
    if(!compact)for(const part of parts){
      const offset=Number(part.parentNode.dataset.start)
      paintWave(part,signal.subarray(offset*16000,(offset+5)*16000),Math.max(0,Math.min(1,(now-offset)/5)),true)
    }
  }
  const state=()=>{
    button.setAttribute('aria-label',(audio.paused?'Слушать ':'Приостановить ')+label)
    button.classList.toggle('paused',audio.paused)
  }
  const resize=new ResizeObserver(update)
  resize.observe(canvas)
  if(!compact)parts.forEach(c=>resize.observe(c))
  button.onclick=()=>{
    if(!audio.paused)audio.pause()
    else audio.play().catch(()=>{audio.hidden=false;button.hidden=wave.hidden=true})
  }
  range.oninput=()=>{audio.dispatchEvent(new Event('scrub'));audio.currentTime=+range.value;update()}
  audio.addEventListener('play',()=>{
    for(const other of document.querySelectorAll('audio'))if(other!==audio)other.pause()
    state()
  })
  audio.addEventListener('pause',state)
  audio.addEventListener('timeupdate',update)
  update()
  state()
}
document.querySelectorAll('.sound-strip audio').forEach(audio=>{
  upgradePlayer(audio).catch(()=>{audio.hidden=false})
})
