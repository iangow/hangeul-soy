export function supported() {
  return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
}

export async function capture(onTake, onFailure) {
  const stream = await navigator.mediaDevices.getUserMedia({audio:true,video:false});
  const release = () => stream.getTracks().forEach(track => track.stop());
  try {
    const type = ['audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus'].find(m => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(stream,type ? {mimeType:type} : undefined);
    const chunks = [];
    const start = performance.now();
    let failed = false;
    function stop() {
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    }
    const timer = setTimeout(stop,5000);
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { failed = true; stop(); };
    recorder.onstop = async () => {
      clearTimeout(timer);
      release();
      const duration = Math.round(performance.now() - start);
      if (failed || duration < 350 || !chunks.length) return onFailure();
      const mime = chunks[0].type || recorder.mimeType;
      const bytes = await new Blob(chunks,{type:mime}).arrayBuffer();
      onTake({mime,bytes,duration,time:new Date().toISOString()});
    };
    recorder.start();
    return stop;
  } catch (error) {
    release();
    throw error;
  }
}
