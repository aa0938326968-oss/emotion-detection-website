const video = document.getElementById("video");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const placeholder = document.getElementById("placeholder");
const videoWrap = document.getElementById("videoWrap");
const statusEl = document.getElementById("systemStatus");

const names = {happy:"開心", sad:"難過", angry:"生氣", tired:"疲憊"};
const keys = ["happy","sad","angry","tired"];
let stream = null, running = false, timer = null, startedAt = 0, elapsedTimer = null;
let counts = {happy:0,sad:0,angry:0,tired:0}, samples = 0;
let sessionId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now());
let chart;

const chartCtx = document.getElementById("emotionChart").getContext("2d");
chart = new Chart(chartCtx, {
  type:"doughnut",
  data:{labels:["開心","難過","生氣","疲憊"],datasets:[{data:[1,0,0,0],backgroundColor:["#ffd36b","#75b8ff","#ff7c83","#c39aff"],borderColor:"#111a2b",borderWidth:4,hoverOffset:5}]},
  options:{responsive:true,maintainAspectRatio:false,cutout:"70%",plugins:{legend:{position:"right",labels:{color:"#9eacc4",usePointStyle:true,pointStyle:"circle",padding:15,font:{family:"Inter",size:10}}},tooltip:{enabled:true}}}
});

function resizeCanvas(){
  const rect = video.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width * devicePixelRatio));
  canvas.height = Math.max(1, Math.round(rect.height * devicePixelRatio));
}
window.addEventListener("resize", resizeCanvas);

function setStatus(text){statusEl.textContent=text;}
function updateElapsed(){
  const seconds = Math.floor((Date.now()-startedAt)/1000);
  document.getElementById("elapsed").textContent =
    `${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;
}
function drawOverlay(data){
  resizeCanvas();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if(!data.face_detected) return;
  // A subtle centered targeting frame; exact face coordinates are not returned by server.
  const w=canvas.width*.48,h=canvas.height*.62,x=(canvas.width-w)/2,y=(canvas.height-h)/2;
  ctx.strokeStyle="#55d9ff";ctx.lineWidth=2*devicePixelRatio;
  ctx.shadowColor="#55d9ff";ctx.shadowBlur=12*devicePixelRatio;
  ctx.strokeRect(x,y,w,h);ctx.shadowBlur=0;
}
function updateUI(data){
  document.getElementById("currentEmotion").textContent = data.face_detected ? data.label : "未偵測到人臉";
  document.getElementById("confidence").textContent = data.face_detected ? `${data.confidence}%` : "—";
  keys.forEach(k=>{
    const value = data.scores[k] ?? 0;
    document.getElementById(k+"Score").textContent = `${value.toFixed(1)}%`;
    document.getElementById(k+"Bar").style.width = `${Math.min(100,Math.max(0,value))}%`;
  });
  if(data.face_detected){
    counts[data.emotion]++; samples++;
    document.getElementById("totalSamples").textContent=samples;
    const dominant=keys.reduce((a,b)=>counts[a]>=counts[b]?a:b);
    document.getElementById("dominantEmotion").textContent=names[dominant];
    chart.data.datasets[0].data=keys.map(k=>counts[k]);
    chart.update();
  }
  drawOverlay(data);
}
async function analyzeFrame(){
  if(!running || video.readyState < 2) return;
  const temp=document.createElement("canvas");
  const scale=Math.min(1,640/video.videoWidth);
  temp.width=Math.round(video.videoWidth*scale);temp.height=Math.round(video.videoHeight*scale);
  temp.getContext("2d").drawImage(video,0,0,temp.width,temp.height);
  try{
    const response=await fetch("/api/analyze",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({session_id:sessionId,image:temp.toDataURL("image/jpeg",.78)})
    });
    const data=await response.json();
    if(!response.ok || !data.ok) throw new Error(data.error || "分析失敗");
    updateUI(data);
  }catch(err){setStatus("ANALYSIS ERROR");console.error(err);}
}
async function start(){
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:640},height:{ideal:480}},audio:false});
    video.srcObject=stream;await video.play();
    running=true;placeholder.style.display="none";videoWrap.classList.add("running");
    startBtn.disabled=true;stopBtn.disabled=false;setStatus("AI ANALYSIS RUNNING");
    startedAt=Date.now();elapsedTimer=setInterval(updateElapsed,1000);
    await analyzeFrame();timer=setInterval(analyzeFrame,1800);
  }catch(err){
    alert("無法啟動攝影機。請確認已允許瀏覽器使用攝影機，且網站使用 HTTPS 或 localhost。");
    setStatus("CAMERA ACCESS DENIED");console.error(err);
  }
}
function stop(){
  running=false;clearInterval(timer);clearInterval(elapsedTimer);
  if(stream) stream.getTracks().forEach(track=>track.stop());
  stream=null;video.srcObject=null;ctx.clearRect(0,0,canvas.width,canvas.height);
  placeholder.style.display="flex";videoWrap.classList.remove("running");
  startBtn.disabled=false;stopBtn.disabled=true;setStatus("SYSTEM READY");
}
function reset(){
  counts={happy:0,sad:0,angry:0,tired:0};samples=0;
  document.getElementById("totalSamples").textContent="0";
  document.getElementById("dominantEmotion").textContent="—";
  keys.forEach(k=>{document.getElementById(k+"Score").textContent="0%";document.getElementById(k+"Bar").style.width="0%";});
  chart.data.datasets[0].data=[1,0,0,0];chart.update();
}
startBtn.addEventListener("click",start);
stopBtn.addEventListener("click",stop);
document.getElementById("resetBtn").addEventListener("click",reset);
window.addEventListener("beforeunload",stop);
