fetch('/api/billing').then(r=>r.ok?r.json():null).then(b=>{
 if(b?.available)document.querySelector('#price').textContent=b.priceLabel+'. '
}).catch(()=>{})
