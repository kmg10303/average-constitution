document.getElementById('f').addEventListener('submit',async e=>{
  e.preventDefault();const m=document.getElementById('m');m.textContent='Checking…';
  try{
    const r=await fetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:document.getElementById('key').value})});
    if(r.ok)location.href='/';else m.textContent=(await r.json()).error;
  }catch{m.textContent='Could not reach the server.'}
});
