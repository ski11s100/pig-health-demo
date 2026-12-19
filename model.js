// Двоичная модель aSwine. Один вызов обрабатывает 5 секунд моно, 16 кГц.
// Параметры и матрица мел-фильтров экспортируются скриптом export_model.py.
let offset=0
const weights=fetch('./cnn.bin').then(async response=>{
  const data = await response.arrayBuffer()
  if(!response.ok || data.byteLength!==455432) throw Error('Ошибка загрузки модели')
  const take=n=>{const x=new Float32Array(data,offset,n); offset+=n*4;return x}
  const mel=take(64*257)
  const filters=Array.from({length:64},(_,i)=>{
    const row=mel.subarray(i*257,i*257+257)
    const a=row.findIndex(v=>v>0), b=row.findLastIndex(v=>v>0)
    return {start:a, values:row.slice(a,b+1)}
  })
  let input=1
  const layers=[16,32,64,128].map(output=>{
    const layer={input,output,w:take(9*input*output),b:take(output)}
    input=output
    return layer
  })
  return {filters,layers,head:take(256),bias:take(2)}
})

const windowFn=Float64Array.from({length:400},(_,i)=>0.5-0.5*Math.cos(2*Math.PI*i/400))
const cos=Float64Array.from({length:256},(_,i)=>Math.cos(Math.PI*i/256))
const sin=Float64Array.from({length:256},(_,i)=>-Math.sin(Math.PI*i/256))
const reversed=Array.from({length:512},(_,n)=>parseInt(n.toString(2).padStart(9,'0').split('').reverse().join(''),2))
function spectrum(samples,filters){
  const re=new Float64Array(512), im=new Float64Array(512), power=new Float64Array(257)
  const spec=new Float32Array(64*251)
  let peak=-100
  for(let t=0;t<251;t++){
    re.fill(0); im.fill(0)
    for(let i=0;i<400;i++)re[reversed[i+56]]=(samples[t*320+i-200]||0)*windowFn[i]
    for(let width=2;width<=512;width*=2){
      const half=width/2
      for(let base=0;base<512;base+=width){
        for(let j=0;j<half;j++){
          const a=base+j,b=a+half,k=j*512/width
          const x=cos[k]*re[b]-sin[k]*im[b],y=cos[k]*im[b]+sin[k]*re[b]
          re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y
        }
      }
    }
    for(let i=0;i<257;i++) power[i]=re[i]*re[i]+im[i]*im[i]
    for(let band=0;band<64;band++){
      const {start,values}=filters[band]
      let sum=0
      for(let i=0;i<values.length;i++) sum+=values[i]*power[start+i]
      const db=10*Math.log10(Math.max(1e-10,sum))
      peak=Math.max(peak,db)
      spec[band*251+t]=db
    }
  }
  let mean=0,variance=0
  for(let i=0;i<spec.length;i++)mean+=(spec[i]=Math.max(-80,spec[i]-peak))
  mean/=spec.length
  for(const x of spec) variance+=(x-mean)**2
  const std=Math.sqrt(variance/spec.length)+1e-6
  for(let i=0;i<spec.length;i++) spec[i]=(spec[i]-mean)/std
  return spec
}

// Свёртка 3 × 3, ReLU и максимум по квадрату 2 × 2. Нормализация включена в веса.
function block(src,h,w,{input,output,w:weights,b}){
  const H=h>>1,W=w>>1,step=w+2,area=step*(h+2)
  const padded=new Float32Array(input*area)
  for(let c=0;c<input;c++) for(let y=0;y<h;y++){
    let p=(c*h+y)*w
    padded.set(src.subarray(p,p+w),c*area+(y+1)*step+1)
  }
  const out=new Float32Array(output*H*W), sums=new Float32Array(h*w)
  for(let channel=0;channel<output;channel++){
    sums.fill(b[channel])
    for(let c=0;c<input;c++){
      const start=(channel*input+c)*9
      for(let k=0;k<3;k++){
        let m=start+3*k
        const a=weights[m],d=weights[m+1],e=weights[m+2]
        for(let y=0;y<H*2;y++){
          let j=c*area+(y+k)*step,p=y*w
          for(let x=0;x<W*2;x++,j++,p++) sums[p]+=a*padded[j]+d*padded[j+1]+e*padded[j+2]
        }
      }
    }
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){
      const p=2*(y*w+x)
      out[(channel*H+y)*W+x]=Math.max(0,sums[p],sums[p+1],sums[p+w],sums[p+w+1])
    }
  }
  return out
}
self.onmessage=async({data:{samples,id}})=>{
  try{
    if(samples.length!==80000)throw Error('Нужно ровно пять секунд звука')
    const {filters,layers,head,bias}=await weights
    let x=spectrum(samples,filters),h=64,w=251
    for(const layer of layers){x=block(x,h,w,layer);h>>=1;w>>=1}
    let logit=bias[1]-bias[0]
    for(let c=0;c<128;c++){
      let total=0
      for(let i=0;i<h*w;i++) total+=x[c*h*w+i]
      logit+=(head[c+128]-head[c])*total/(h*w)
    }
    self.postMessage({id,score:1/(1+Math.exp(-logit))})
  }catch(e){self.postMessage({id,error:e.message})}
}
