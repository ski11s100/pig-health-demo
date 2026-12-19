for (const form of document.querySelectorAll('.alert-form')) {
  const key='pig-demo:'+form.dataset.key
  const status=form.elements.status,comment=form.elements.comment
  const badge=form.closest('tr').querySelector('.badge.new,.badge.in_review,.badge.closed')
  function refresh(){if(badge){badge.textContent=status.selectedOptions[0].textContent;badge.className='badge '+status.value}}
  const button=form.querySelector('button')
  try {
    const saved=JSON.parse(localStorage.getItem(key))
    if(saved){status.value=saved.status;comment.value=saved.comment;refresh()}
  } catch {}
  form.oninput=()=>button.textContent='Сохранить'
  form.onsubmit=e=>{
    e.preventDefault()
    try {
      localStorage.setItem(key,JSON.stringify({status:status.value,comment:comment.value}))
      refresh();button.textContent='Сохранено'
    } catch {button.textContent='Нет доступа к памяти'}
  }
}

if(document.querySelector('#analyze')){
  const get=id=>document.getElementById(id)
  const status=get('status'),mic=get('mic'),file=get('wav'),run=get('run'),live=get('live')
  let ctx,stream,collector,worker,player,serial=0,count=0,pending=0,total=0
  let exampleMode=false
  const deck=document.querySelector('.deck')
  const meter=document.createElement('div')
  meter.className='level'
  meter.innerHTML='<span class="record-dot"></span><canvas aria-hidden="true"></canvas><span class="elapsed"></span>'
  get('studio-actions').before(meter)
  let frame
  function showInput(source){
    const analyser=ctx.createAnalyser()
    analyser.fftSize=2048
    source.connect(analyser)
    const input=new Float32Array(analyser.fftSize)
    const canvas=meter.querySelector('canvas'), timer=meter.querySelector('.elapsed')
    const g=canvas.getContext('2d')
    const levels=new Float32Array(95)
    deck.classList.add('recording')
    const initial=ctx.currentTime
    let last=-1
    function tick(){
      const elapsed=ctx.currentTime-initial
      if(elapsed-last>=.05){
        last=elapsed
        analyser.getFloatTimeDomainData(input)
        let power=0
        for(const v of input)power+=v*v
        levels.copyWithin(0,1)
        levels[levels.length-1]=Math.min(1,Math.sqrt(power/input.length)*9)
        const w=canvas.clientWidth,h=canvas.clientHeight
        canvas.width=2*w;canvas.height=2*h
        g.scale(2,2)
        g.lineWidth=Math.max(1.3,w/145)
        g.lineCap='round'
        g.strokeStyle='#e6c6ff'
        levels.forEach((v,i)=>{
          const x=(i+.5)*w/levels.length,y=Math.max(1,v*h*.45)
          g.beginPath();g.moveTo(x,h/2-y);g.lineTo(x,h/2+y);g.stroke()
        })
        timer.textContent=Math.floor(elapsed/60)+':'+String(Math.floor(elapsed%60)).padStart(2,'0')
      }
      frame=requestAnimationFrame(tick)
    }
    tick()
  }
  const threshold=()=>Number(document.querySelectorAll('[data-cut]')[+get('sens').checked].dataset.cut)
  function decisions(){
    for(const row of live.rows){
      if(!row.dataset.value)continue
      const positive=Number(row.dataset.value)>=threshold()
      row.cells[2].textContent=positive?'Есть сигнал':'Нет сигнала'
      row.cells[2].className=positive?'trend-up':''
    }
  }
  const cuts=[...document.querySelectorAll('[data-cut]')]
  get('sens').onchange=()=>{cuts[+get('sens').checked].click();decisions()}
  cuts.forEach((a,i)=>a.addEventListener('click',()=>{get('sens').checked=!!i;decisions()}))
  function stop(){
    serial++
    cancelAnimationFrame(frame)
    deck.classList.remove('recording')
    stream?.getTracks().forEach(t=>t.stop())
    stream=null
    get("player").closest(".sound-strip").inert=false
    collector?.disconnect()
    collector=null
    ctx?.close().catch(()=>{})
    ctx=null
    worker?.terminate()
    worker=null
    mic.classList.remove('active')
    run.disabled=file.disabled=mic.disabled=false
    mic.querySelector('span').textContent='Включить микрофон'
  }
  function failed(e){
    stop()
    get('example').hidden=false;get('results').hidden=true
    status.textContent=e.name==='NotAllowedError'?'Нет доступа к микрофону. Разрешите его в браузере или выберите WAV.':
      e.name==='NotFoundError'?'Микрофон не найден. Выберите WAV.':e.message||'Ошибка обработки звука. Выберите другой WAV.'
  }
  function start(){
    stop()
    const token=serial
    player?.stop()
    get('player').pause()
    get('player').closest('.sound-strip').inert=false
    live.replaceChildren()
    get('results').hidden=true
    count=pending=total=0
    run.disabled=file.disabled=mic.disabled=true
    get('example').hidden=!exampleMode
    status.textContent='Подготовка звука…'
    worker=new Worker('./model.js')
    worker.onerror=()=>failed(Error('Не удалось запустить модель. Обновите страницу.'))
    worker.onmessage=({data})=>{
      if(serial!==token)return
      if(data.error)return failed(Error(data.error))
      pending--
      const row=document.getElementById('win-'+data.id)
      row.dataset.value=data.score
      row.cells[1].textContent=data.score.toFixed(5).replace('.',',')
      decisions()
      status.textContent=stream?'Микрофон включён. Проверено '+(5*count)+' с. Следующий результат через 5 секунд.':
        'Обработано '+(total-pending)+' из '+total+' полных интервалов по 5 секунд.'
      if(!pending&&!stream){
        if(exampleMode){
          const reference=document.querySelectorAll('#example tr[data-score]')
          for(const [i,row] of [...live.rows].entries()){
            reference[i].dataset.score=row.dataset.value
            reference[i].querySelector('.probability').lastChild.textContent=Number(row.dataset.value).toFixed(3).replace('.',',')
          }
          cuts[+get('sens').checked].click()
          status.textContent='Пример проверен. Результаты для четырёх интервалов показаны ниже.'
        }
        stop()
      }
    }
    return token
  }
  async function resample(samples,sr){
    if(sr===16000)return samples
    const render=new OfflineAudioContext(1,Math.round(samples.length*16000/sr),16000)
    const source=render.createBufferSource()
    source.buffer=render.createBuffer(1,samples.length,sr)
    source.buffer.copyToChannel(samples,0)
    source.connect(render.destination)
    source.start()
    return (await render.startRendering()).getChannelData(0)
  }
  function analyze(samples){
    const id=count++
    const row=live.insertRow(stream?0:-1)
    row.id='win-'+id
    const listen=document.createElement('button')
    listen.type='button'
    listen.className='listen'
    listen.textContent='▶ '+5*id+'–'+5*(id+1)+' с'
    listen.onclick=async()=>{
      if(stream)return
      const audio=new AudioContext()
      player?.stop()
      get('player').pause()
      player=audio.createBufferSource()
      player.buffer=audio.createBuffer(1,80000,16000)
      player.buffer.copyToChannel(samples,0)
      player.connect(audio.destination)
      player.onended=()=>audio.close()
      player.start()
    }
    if(stream)listen.disabled=true
    row.insertCell().append(listen)
    row.insertCell().textContent='…'
    row.insertCell().textContent='Расчёт'
    if(live.rows.length>12)live.deleteRow(-1)
    pending++
    worker.postMessage({id,samples})
    get('results').hidden=exampleMode
    get('example').hidden=!exampleMode
  }
  async function check(f){
    try{
      exampleMode=!f
      get('live-title').textContent=f?.name || 'Результаты проверки'
      const token=start()
      if(f&&f.size>48*1024*1024)throw Error('Размер файла превышает 48 МБ.')
      const bytes=await (f||await fetch('./sample.wav')).arrayBuffer()
      const tag=(i)=>String.fromCharCode(...new Uint8Array(bytes,i,4))
      if(bytes.byteLength<44||tag(0)!=='RIFF'||tag(8)!=='WAVE'||tag(12)!=='fmt ')throw Error('Выберите запись в формате WAV PCM.')
      const view=new DataView(bytes),sr=view.getUint32(24,true)
      if(sr<8000||sr>96000||![1,2].includes(view.getUint16(22,true)))throw Error('Нужен WAV с одним или двумя каналами, 8–96 кГц.')
      const input=await new OfflineAudioContext(1,1,sr).decodeAudioData(bytes)
      if(input.duration<5||input.duration>60)throw Error('Длительность записи должна быть от 5 до 60 секунд.')
      const mono=input.getChannelData(0)
      if(input.numberOfChannels===2){
        const right=input.getChannelData(1)
        for(let i=0;i<mono.length;i++)mono[i]=(mono[i]+right[i])/2
      }
      const y=await resample(mono,sr)
      if(serial!==token)return
      total=Math.floor(y.length/80000)
      for(let i=0;i<total;i++)analyze(y.slice(i*80000,(i+1)*80000))
    }catch(e){failed(e)}
  }
  file.onchange=()=>{const f=file.files[0];file.value='';if(f)check(f)}
  run.onclick=()=>check()
  function endMic(){
    stop()
    for(const button of live.querySelectorAll('button'))button.disabled=false
    for(const row of [...live.rows])if(!row.dataset.value)row.remove()
    if(!live.rows.length){get('example').hidden=false;get('results').hidden=true}
    status.textContent='Микрофон выключен. '+(live.rows.length?'Можно прослушать последние интервалы.':'Для первого результата нужно 5 секунд.')
  }
  mic.onclick=async()=>{
    if(stream)return endMic()
    try{
      exampleMode=false
      get('live-title').textContent='Запись с микрофона'
      const token=start()
      if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)throw Error('Микрофон недоступен. Откройте ссылку в браузере по HTTPS или выберите WAV.')
      status.textContent='Ожидаем разрешения на доступ к микрофону…'
      ctx=new AudioContext()
      await ctx.resume()
      await ctx.audioWorklet.addModule('./capture.js')
      const audio=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
      if(serial!==token){audio.getTracks().forEach(t=>t.stop());return}
      stream=audio
      get("player").closest(".sound-strip").inert=true
      get("player").pause()
      get("example").hidden=true
      stream.getAudioTracks()[0].onended=endMic
      const rate=ctx.sampleRate
      collector=new AudioWorkletNode(ctx,'collector',{numberOfOutputs:0})
      collector.port.onmessage=async({data})=>{
        try{
          const y=await resample(data,rate)
          if(serial===token)analyze(y)
        }catch(e){failed(e)}
      }
      const source=ctx.createMediaStreamSource(stream)
      source.connect(collector)
      showInput(source)
      mic.classList.add('active')
      mic.disabled=false
      mic.querySelector('span').textContent='Остановить микрофон'
      status.textContent='Микрофон включён. Первый результат через 5 секунд. Для прослушивания доступна последняя минута.'
    }catch(e){failed(e)}
  }
  window.addEventListener('pagehide',()=>{if(stream||ctx)endMic()})
}
