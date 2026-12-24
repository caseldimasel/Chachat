// Se ejecuta antes de pintar: si el logo ya se ha visto en esta sesión, no se vuelve a escribir.
try { if (sessionStorage.getItem('ch.intro')) document.documentElement.classList.add('intro-vista'); } catch { /* sin almacenamiento, se ve otra vez */ }
